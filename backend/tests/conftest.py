"""Общие фикстуры: временная база с демо-салоном, остановленные часы, клиент API, подставной Telegram."""
from __future__ import annotations

import asyncio
import os
import shutil
import tempfile
from datetime import datetime

_TMP = tempfile.mkdtemp(prefix="slotbook-test-")
os.environ["DATA_DIR"] = _TMP
# Тесты никогда не берут базу из .env разработчика. Для прогона на PostgreSQL:
#   TEST_DATABASE_URL=postgresql+asyncpg://postgres:postgres@localhost:5432/slotbook_test pytest
# Таблицы этой базы пересоздаются в начале прогона.
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL", "")
os.environ["SEED_DEMO"] = "1"
os.environ["SCHEDULER"] = "0"
os.environ["TG_POLLING"] = "0"
os.environ["TG_BOT_TOKEN"] = ""
os.environ["TG_ADMIN_CHAT_IDS"] = ""
os.environ["DEMO_MODE"] = "1"
os.environ["JWT_SECRET"] = "test-secret-test-secret-test-secret"
os.environ["PUBLIC_URL"] = "https://salon.test"

import httpx  # noqa: E402
import pytest  # noqa: E402

from app import timeutil  # noqa: E402

# Вторник, 8 декабря 2026, 10:00 по времени салона. Демо-данные строятся от этого момента,
# поэтому расписание, свободные окна и статистика в тестах всегда одинаковые.
NOW = datetime(2026, 12, 8, 10, 0)
timeutil.freeze(NOW)

from app.main import app  # noqa: E402
from app.services import conf as confmod  # noqa: E402
from app.services.bot import bot  # noqa: E402
from app.services.telegram import Telegram  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
async def application():
    if os.environ["DATABASE_URL"]:
        from app.db import Base, engine
        from app import models  # noqa: F401
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
    async with app.router.lifespan_context(app):
        yield app
    shutil.rmtree(_TMP, ignore_errors=True)


@pytest.fixture(autouse=True)
def clock():
    """Каждый тест начинается в одном и том же моменте; тест может сдвинуть часы через timeutil.shift."""
    timeutil.freeze(NOW)
    yield
    timeutil.freeze(NOW)


@pytest.fixture
async def client():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        yield c


@pytest.fixture
async def admin(client):
    r = await client.post("/api/admin/login", json={"login": "admin", "password": "admin123"})
    assert r.status_code == 200, r.text
    client.headers["Authorization"] = f"Bearer {r.json()['token']}"
    return client


class AppUser:
    """Тестовый клиент Mini App: initData подписан сервером, как в демо в браузере."""

    def __init__(self, client: httpx.AsyncClient, user: dict, init_data: str):
        self.c, self.user, self.h = client, user, {"X-Telegram-Init-Data": init_data}
        self.id = user["id"]
        self.chat = f"demo:{self.id}"

    async def get(self, path: str, **kw):
        return await self.c.get("/api/app" + path, headers=self.h, **kw)

    async def post(self, path: str, json: dict | None = None):
        return await self.c.post("/api/app" + path, headers=self.h, json=json or {})

    async def slots(self, service_id: int, day: str, master_id: int | None = None, exclude: int | None = None):
        params = {"service_id": service_id, "date": day}
        if master_id:
            params["master_id"] = master_id
        if exclude:
            params["exclude"] = exclude
        r = await self.get("/slots", params=params)
        assert r.status_code == 200, r.text
        return r.json()["slots"]

    async def book(self, service_id: int, day: str, time: str, master_id: int | None = None,
                   phone: str = "+7 911 222-33-44", name: str = "Тест"):
        return await self.post("/bookings", {"service_id": service_id, "master_id": master_id,
                                             "start": f"{day}T{time}", "phone": phone, "name": name})

    async def chat_messages(self) -> list[dict]:
        r = await self.c.get("/api/demo/chat", params={"chat": self.chat, "user_id": self.id})
        assert r.status_code == 200, r.text
        return r.json()

    async def press(self, message_id: int, data: str) -> str:
        r = await self.c.post("/api/demo/chat/press", json={"chat": self.chat, "user_id": self.id,
                                                             "message_id": message_id, "data": data})
        assert r.status_code == 200, r.text
        return r.json()["toast"]


@pytest.fixture
async def new_user(client):
    async def make(first_name: str = "Гость") -> AppUser:
        r = await client.post("/api/demo/init", json={"first_name": first_name})
        assert r.status_code == 200
        d = r.json()
        return AppUser(client, d["user"], d["init_data"])
    return make


async def admin_messages(client) -> list[dict]:
    r = await client.get("/api/demo/chat", params={"chat": "demo:admin"})
    return r.json()


class FakeTelegram:
    """Подменяет Telegram.call: запоминает вызовы Bot API и отвечает как настоящий сервер."""

    def __init__(self):
        self.calls: list[tuple[str, dict]] = []
        self.fail: dict[str, Exception] = {}
        self._mid = 500

    async def __call__(self, tg: Telegram, method: str, payload: dict | None = None, timeout: float = 15):
        self.calls.append((method, payload or {}))
        if method in self.fail:
            raise self.fail[method]
        if method == "getMe":
            return {"id": 1, "is_bot": True, "username": "salon_test_bot"}
        if method == "sendMessage":
            self._mid += 1
            return {"message_id": self._mid}
        if method == "getUpdates":
            await asyncio.sleep(0.01)
            return []
        return True

    def methods(self) -> list[str]:
        return [m for m, _ in self.calls]

    def payloads(self, method: str) -> list[dict]:
        return [p for m, p in self.calls if m == method]


@pytest.fixture
async def telegram(monkeypatch):
    """Подключённый бот с подставным Bot API. После теста бот отключается."""
    fake = FakeTelegram()
    async def call(self, method, payload=None, timeout=15):  # noqa: ANN001
        return await fake(self, method, payload, timeout)
    monkeypatch.setattr(Telegram, "call", call)
    from app.db import Session
    async with Session() as s:
        await confmod.save(s, {"tg_bot_token": "123:TEST", "tg_admin_chat_ids": "777"})
    await bot.restart()
    yield fake
    await drain()
    async with Session() as s:
        await confmod.save(s, {"tg_bot_token": "", "tg_admin_chat_ids": ""})
    await bot.restart()


async def drain() -> None:
    """Дождаться фоновой доставки сообщений в Telegram."""
    for _ in range(5):
        pending = [t for t in list(bot._bg) if not t.done()]
        if not pending:
            return
        await asyncio.gather(*pending, return_exceptions=True)


SERVICE_MANICURE = 1      # «Маникюр без покрытия», 1 ч, делают Анна и Екатерина
