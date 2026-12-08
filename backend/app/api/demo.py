"""Эмулятор Telegram для работы в браузере без бота: тестовый вход в Mini App и чаты.

Работает только при DEMO_MODE=true. Сообщения в эмуляторе обрабатывает тот же код, что и настоящий бот."""
from __future__ import annotations

import random

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..db import get_session
from ..models import Booking, BotMessage
from ..services.bot import DEMO_ADMIN, bot
from ..services.tgauth import make_demo_init_data

router = APIRouter(prefix="/api/demo", tags=["demo"])

DEMO_ID_BASE = 9_000_000_000_000


def _guard() -> None:
    if not settings.demo_mode:
        raise HTTPException(404, "Демо-режим выключен")


def _chat_ok(chat: str, user_id: int | None) -> None:
    if chat == DEMO_ADMIN:
        return
    if not chat.startswith("demo:") or str(user_id) != chat[5:]:
        raise HTTPException(403, "Чужой чат")


class InitIn(BaseModel):
    user_id: int | None = None
    first_name: str = Field(default="Гость", max_length=40)


@router.post("/init")
async def init(body: InitIn):
    _guard()
    uid = body.user_id if body.user_id and body.user_id >= DEMO_ID_BASE else DEMO_ID_BASE + random.randint(1, 10**9)
    user = {"id": uid, "first_name": body.first_name or "Гость", "last_name": "", "username": "",
            "language_code": "ru", "allows_write_to_pm": True}
    return {"init_data": make_demo_init_data(user), "user": user}


@router.get("/chat")
async def chat(chat: str, user_id: int | None = None, after: int = 0, s: AsyncSession = Depends(get_session)):
    _guard()
    _chat_ok(chat, user_id)
    rows = (await s.execute(select(BotMessage).where(BotMessage.chat == chat, BotMessage.id > after)
                            .order_by(BotMessage.id.desc()).limit(60))).scalars().all()
    return [{"id": m.id, "direction": m.direction, "text": m.text, "buttons": m.buttons, "kind": m.kind,
             "booking_id": m.booking_id, "created_at": m.created_at.isoformat(timespec="seconds")}
            for m in reversed(rows)]


class SendIn(BaseModel):
    chat: str
    user_id: int | None = None
    first_name: str = "Гость"
    text: str = Field(min_length=1, max_length=1000)


@router.post("/chat/send")
async def send(body: SendIn):
    _guard()
    _chat_ok(body.chat, body.user_id)
    await bot.log_in(body.chat, body.text)
    user = {"id": body.user_id, "first_name": body.first_name} if body.chat != DEMO_ADMIN else {}
    await bot.handle_message(body.chat, user, body.text)
    return {"ok": True}


class PressIn(BaseModel):
    chat: str
    user_id: int | None = None
    message_id: int
    data: str = Field(max_length=64)


@router.post("/chat/press")
async def press(body: PressIn):
    _guard()
    _chat_ok(body.chat, body.user_id)
    user = {"id": body.user_id} if body.chat != DEMO_ADMIN else {}
    toast = await bot.handle_callback(body.chat, user, body.data, msg_id=body.message_id)
    return {"toast": toast}


class SimIn(BaseModel):
    booking_id: int
    user_id: int
    kind: str = Field(pattern="^(remind24|remind2|review)$")


@router.post("/simulate")
async def simulate(body: SimIn, s: AsyncSession = Depends(get_session)):
    """Промотать время для тестовой записи: прислать напоминание или запрос отзыва прямо сейчас."""
    _guard()
    b = await s.get(Booking, body.booking_id)
    if b is None or not b.client.is_demo or b.client.tg_id != body.user_id:
        raise HTTPException(404, "Запись не найдена")
    if body.kind == "review":
        if b.status in ("pending", "confirmed"):
            b.status = "done"
        b.review_asked = True
        await s.commit()
        await bot.ask_review(b.id)
    else:
        hours = 24 if body.kind == "remind24" else 2
        b.reminded = sorted(set((b.reminded or []) + [hours]))
        await s.commit()
        await bot.remind(b.id, hours)
    return {"ok": True}


@router.get("/latest")
async def latest(user_id: int, s: AsyncSession = Depends(get_session)):
    """Последняя запись тестового клиента - для кнопок «промотать время»."""
    _guard()
    from ..models import Client
    b = (await s.execute(select(Booking).join(Client).where(Client.tg_id == user_id, Client.is_demo.is_(True))
                         .order_by(Booking.id.desc()).limit(1))).scalar_one_or_none()
    if b is None:
        return None
    return {"id": b.id, "status": b.status, "start": b.start.isoformat(timespec="minutes"),
            "service": b.service.name, "master": b.master.name}
