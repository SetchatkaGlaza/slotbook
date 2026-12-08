"""Настройки салона и правила записи. Хранятся в таблице settings, правятся в админке."""
from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..models import Setting

DEFAULTS: dict[str, Any] = {
    "salon_name": "Студия красоты «Мята»",
    "salon_address": "Вологда, ул. Мира, 12",
    "salon_phone": "+7 900 123-45-67",
    "salon_about": "Маникюр, брови, ресницы, стрижки и окрашивание. Работаем каждый день с 9 до 21.",
    "slot_step": 15,             # шаг сетки времени, мин
    "min_lead_min": 60,          # не раньше чем через N минут от текущего момента
    "horizon_days": 30,          # на сколько дней вперёд открыта запись
    "buffer_min": 0,             # пауза мастера между клиентами
    "cancel_deadline_h": 3,      # клиент может сам отменить/перенести не позже чем за N часов
    "auto_confirm": True,        # False - запись ждёт подтверждения администратора
    "require_phone": True,
    "remind_24": True,
    "remind_2": True,
    "ask_review": True,          # через 2 часа после визита попросить оценку
    "tg_bot_token": "",          # если задан в админке, важнее .env
    "tg_admin_chat_ids": "",
    "mini_app_url": "",          # по умолчанию PUBLIC_URL + /app
}

_cache: dict[str, Any] | None = None


async def load(s: AsyncSession) -> dict[str, Any]:
    global _cache
    if _cache is None:
        rows = (await s.execute(select(Setting))).scalars().all()
        data = dict(DEFAULTS)
        data.update({r.key: r.value for r in rows if r.key in DEFAULTS})
        _cache = data
    return dict(_cache)


async def save(s: AsyncSession, updates: dict[str, Any]) -> dict[str, Any]:
    global _cache
    for k, v in updates.items():
        if k not in DEFAULTS:
            continue
        default = DEFAULTS[k]
        if isinstance(default, bool):
            v = bool(v)
        elif isinstance(default, int):
            v = int(v)
        else:
            v = str(v or "").strip()
        row = await s.get(Setting, k)
        if row is None:
            s.add(Setting(key=k, value=v))
        else:
            row.value = v
    await s.commit()
    _cache = None
    return await load(s)


def invalidate() -> None:
    global _cache
    _cache = None


def bot_token(c: dict[str, Any]) -> str:
    return (c.get("tg_bot_token") or settings.tg_bot_token or "").strip()


def admin_chats(c: dict[str, Any]) -> list[str]:
    raw = c.get("tg_admin_chat_ids") or settings.tg_admin_chat_ids or ""
    return [x.strip() for x in str(raw).replace(";", ",").split(",") if x.strip()]


def app_url(c: dict[str, Any]) -> str:
    url = (c.get("mini_app_url") or "").strip()
    return url or settings.public_url.rstrip("/") + "/app"


def admin_url() -> str:
    return settings.public_url.rstrip("/") + "/admin"


def is_https(url: str) -> bool:
    return url.startswith("https://")
