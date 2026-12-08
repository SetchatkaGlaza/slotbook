"""Бот: кнопки в сообщениях, напоминания, отзывы, уведомления администратору и работа с Bot API."""
from __future__ import annotations

import asyncio
import json
import time
from datetime import timedelta

from app import timeutil
from app.db import Session
from app.services import conf as confmod
from app.services import tgauth
from app.services.bot import bot

from .conftest import SERVICE_MANICURE, AppUser, admin_messages, drain


async def book(u, day: str, master_id: int | None = None) -> dict:
    slot = (await u.slots(SERVICE_MANICURE, day, master_id))[0]
    r = await u.book(SERVICE_MANICURE, day, slot["time"], master_id=master_id or slot["masters"][0])
    assert r.status_code == 200, r.text
    return r.json()


def last(msgs: list[dict], kind: str) -> dict:
    return [m for m in msgs if m["kind"] == kind][-1]


def callbacks(m: dict) -> list[str]:
    return [b.get("callback_data", "") for row in m["buttons"] for b in row]


async def test_start_greets_and_offers_mini_app(new_user, client):
    u = await new_user("Ольга")
    r = await client.post("/api/demo/chat/send", json={"chat": u.chat, "user_id": u.id, "first_name": "Ольга",
                                                       "text": "/start"})
    assert r.status_code == 200
    msgs = await u.chat_messages()
    assert msgs[0]["direction"] == "in" and msgs[0]["text"] == "/start"
    hello = msgs[1]
    assert "Здравствуйте, Ольга" in hello["text"]
    urls = [b["web_app"]["url"] for row in hello["buttons"] for b in row if "web_app" in b]
    assert urls and all(x.startswith("https://salon.test/app") for x in urls)


async def test_demo_chat_is_private(new_user, client):
    a, b = await new_user(), await new_user()
    r = await client.get("/api/demo/chat", params={"chat": a.chat, "user_id": b.id})
    assert r.status_code == 403


async def test_cancel_from_bot_with_confirmation(new_user, client):
    u = await new_user()
    b = await book(u, "2026-12-16")
    created = last(await u.chat_messages(), "created")
    assert f"can:{b['id']}" in callbacks(created)

    await u.press(created["id"], f"can:{b['id']}")
    ask = last(await u.chat_messages(), "ask_cancel")
    assert callbacks(ask) == [f"cy:{b['id']}", f"cn:{b['id']}"]

    assert await u.press(ask["id"], f"cn:{b['id']}") == "Запись в силе"
    assert (await u.get(f"/bookings/{b['id']}")).json()["status"] == "confirmed"

    await u.press(created["id"], f"can:{b['id']}")
    ask = last(await u.chat_messages(), "ask_cancel")
    assert await u.press(ask["id"], f"cy:{b['id']}") == "Запись отменена"
    assert (await u.get(f"/bookings/{b['id']}")).json()["status"] == "cancelled"

    msgs = [m for m in await u.chat_messages() if m["booking_id"] == b["id"]]
    assert msgs[-1]["kind"] == "cancelled"
    assert all(not m["buttons"] for m in msgs if m["kind"] in ("created", "ask_cancel"))
    assert any(m["kind"] == "admin_cancelled" for m in await admin_messages(client) if m["booking_id"] == b["id"])


async def test_buttons_of_someone_else_do_nothing(new_user):
    owner, stranger = await new_user(), await new_user()
    b = await book(owner, "2026-12-17")
    created = last(await owner.chat_messages(), "created")
    toast = await stranger.press(created["id"], f"can:{b['id']}")
    assert toast == "Это не ваша запись"
    assert (await owner.get(f"/bookings/{b['id']}")).json()["status"] == "confirmed"


async def test_reminders_attendance_and_review(new_user, client):
    u = await new_user()
    b = await book(u, "2026-12-18")
    start = timeutil.at(timeutil.today() + timedelta(days=10), b["start"][11:])

    # за 23 часа - напоминание за сутки с кнопкой «Приду»
    timeutil.freeze(start - timedelta(hours=23))
    assert (await bot.tick())["remind24"] >= 1
    r24 = last(await u.chat_messages(), "reminder24")
    assert "Напоминаем" in r24["text"] and f"att:{b['id']}" in callbacks(r24)
    assert (await bot.tick())["remind24"] == 0 or all(
        m["booking_id"] != b["id"] for m in await u.chat_messages() if m["kind"] == "reminder24" and m["id"] != r24["id"])

    assert await u.press(r24["id"], f"att:{b['id']}") == "Спасибо, ждём вас!"
    assert (await u.get(f"/bookings/{b['id']}")).json()["client_confirmed"] is True
    assert any(m["kind"] == "admin_attend" for m in await admin_messages(client) if m["booking_id"] == b["id"])

    # за 2 часа - короткое напоминание; визит уже подтверждён, кнопок нет
    timeutil.freeze(start - timedelta(hours=1, minutes=50))
    await bot.tick()
    r2 = last(await u.chat_messages(), "reminder2")
    assert r2["booking_id"] == b["id"] and not r2["buttons"]

    # визит прошёл: статус «состоялся», через 2 часа - просьба оценить
    timeutil.freeze(start + timedelta(hours=3, minutes=5))
    res = await bot.tick()
    assert res["done"] >= 1 and res["review"] >= 1
    assert (await u.get(f"/bookings/{b['id']}")).json()["status"] == "done"
    review = last(await u.chat_messages(), "review")
    assert f"rate:{b['id']}:5" in callbacks(review)

    # низкая оценка - сигнал администратору
    await u.press(review["id"], f"rate:{b['id']}:2")
    assert (await u.get(f"/bookings/{b['id']}")).json()["review"]["rating"] == 2
    assert any(m["kind"] == "admin_rating" for m in await admin_messages(client) if m["booking_id"] == b["id"])


async def test_no_day_reminder_for_last_minute_booking(new_user):
    """Запись сделана за 5 часов: напоминание «за сутки» не нужно, придёт только за 2 часа."""
    u = await new_user()
    b = await book(u, "2026-12-08")
    start = timeutil.at(timeutil.today(), b["start"][11:])
    timeutil.freeze(start - timedelta(hours=3))
    await bot.tick()
    kinds = [m["kind"] for m in await u.chat_messages() if m["booking_id"] == b["id"]]
    assert "reminder24" not in kinds


async def test_admin_confirms_pending_booking(new_user, client):
    async with Session() as s:
        await confmod.save(s, {"auto_confirm": False})
    try:
        u = await new_user()
        b = await book(u, "2026-12-19")
        assert b["status"] == "pending"
        note = [m for m in await admin_messages(client) if m["booking_id"] == b["id"]][-1]
        assert [c for c in callbacks(note) if c] == [f"acf:{b['id']}", f"aca:{b['id']}"]   # + ссылка в админку

        # клиент не может нажать кнопку администратора
        assert await u.press(note["id"], f"acf:{b['id']}") == "Нет доступа"

        r = await client.post("/api/demo/chat/press", json={"chat": "demo:admin", "message_id": note["id"],
                                                            "data": f"acf:{b['id']}"})
        assert r.json()["toast"] == "Запись подтверждена"
        assert (await u.get(f"/bookings/{b['id']}")).json()["status"] == "confirmed"
        assert any(m["kind"] == "confirmed" for m in await u.chat_messages())
    finally:
        async with Session() as s:
            await confmod.save(s, {"auto_confirm": True})


# ---------- настоящий Telegram (Bot API подменён) ----------

def real_user(client, uid: int, token: str = "123:TEST") -> AppUser:
    user = {"id": uid, "first_name": "Пётр", "username": "petr"}
    data = tgauth.sign({"auth_date": str(int(time.time())), "query_id": "AA",
                        "user": json.dumps(user, ensure_ascii=False, separators=(",", ":"))}, token)
    return AppUser(client, user, data)


async def test_bot_setup_sets_commands_and_menu_button(telegram):
    m = telegram.methods()
    assert {"getMe", "deleteWebhook", "setMyCommands", "setChatMenuButton"} <= set(m)
    menu = telegram.payloads("setChatMenuButton")[-1]["menu_button"]
    assert menu["type"] == "web_app" and menu["web_app"]["url"] == "https://salon.test/app"
    assert bot.status["enabled"] and bot.status["username"] == "salon_test_bot" and bot.status["menu_button"]


async def test_real_client_booking_sends_telegram_messages(telegram, client):
    u = real_user(client, 555001)
    r = await u.get("/bootstrap")
    assert r.status_code == 200 and r.json()["demo"] is False
    b = await book(u, "2026-12-20")
    await drain()
    sent = telegram.payloads("sendMessage")
    to_client = [p for p in sent if str(p["chat_id"]) == "555001"]
    to_admin = [p for p in sent if str(p["chat_id"]) == "777"]
    assert to_client and "Вы записаны" in to_client[-1]["text"] and to_client[-1]["parse_mode"] == "HTML"
    assert to_admin and f"#{b['id']}" in to_admin[-1]["text"]


async def test_updates_from_telegram(telegram, client):
    await bot.process_update({"update_id": 1, "message": {"message_id": 10, "chat": {"id": 555002},
                                                          "from": {"id": 555002, "first_name": "Ника"},
                                                          "text": "/start"}})
    await drain()
    assert any(str(p["chat_id"]) == "555002" and "Ника" in p["text"] for p in telegram.payloads("sendMessage"))
    # кнопка «Записаться» ставится и лично в этот чат
    assert any(p.get("chat_id") == 555002 for p in telegram.payloads("setChatMenuButton"))

    # нажатие inline-кнопки: ответ на callback и правка сообщения
    u = real_user(client, 555002)
    b = await book(u, "2026-12-21")
    await drain()
    await bot.process_update({"update_id": 2, "callback_query": {
        "id": "cb1", "from": {"id": 555002}, "data": f"can:{b['id']}",
        "message": {"message_id": 501, "chat": {"id": 555002}}}})
    await drain()
    assert telegram.payloads("answerCallbackQuery")[-1]["callback_query_id"] == "cb1"


async def test_contact_saves_phone(telegram, client):
    await bot.process_update({"update_id": 3, "message": {
        "message_id": 11, "chat": {"id": 555003}, "from": {"id": 555003, "first_name": "Ян"},
        "contact": {"user_id": 555003, "phone_number": "79215550011"}}})
    await drain()
    u = real_user(client, 555003)
    assert (await u.get("/me")).json()["phone"] == "+7 921 555-00-11"


async def test_polling_survives_network_errors(telegram):
    telegram.fail["getUpdates"] = ConnectionResetError("обрыв")
    task = asyncio.create_task(bot._poll())
    try:
        await asyncio.sleep(0.1)
        assert not task.done(), "опрос не должен падать от сетевой ошибки"
        assert bot.status["error"].startswith("Сеть")
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


async def test_telegram_messages_are_marked_undelivered_without_token(new_user, admin):
    """Чаты администраторов заданы, а бота нет: сообщение сохраняется с понятной ошибкой."""
    r = await admin.patch("/api/admin/settings", json={"tg_admin_chat_ids": "888"})
    assert r.status_code == 200
    try:
        u = await new_user()
        b = await book(u, "2026-12-22")
        r = await admin.get("/api/admin/bot/messages", params={"chat": "tg:888"})
        items = r.json()["items"] if isinstance(r.json(), dict) else r.json()
        mine = [m for m in items if m.get("booking_id") == b["id"]]
        assert mine and mine[0]["delivered"] is False and "токен" in mine[0]["error"]
    finally:
        await admin.patch("/api/admin/settings", json={"tg_admin_chat_ids": ""})
