from __future__ import annotations

import time
from datetime import date, datetime

import jwt
from fastapi import Depends, Header, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..db import get_session
from ..models import Client
from ..services import booking as bk
from ..services import conf as confmod
from ..services.tgauth import AuthError, validate


async def current_client(x_telegram_init_data: str = Header(default=""),
                         s: AsyncSession = Depends(get_session)) -> Client:
    conf = await confmod.load(s)
    try:
        user, is_demo = validate(x_telegram_init_data, confmod.bot_token(conf))
    except AuthError as exc:
        raise HTTPException(401, str(exc)) from None
    return await bk.get_or_create_client(s, user, is_demo)


def make_token(login: str) -> str:
    return jwt.encode({"sub": login, "exp": int(time.time()) + settings.jwt_ttl_hours * 3600},
                      settings.secret, algorithm="HS256")


async def admin_required(authorization: str = Header(default="")) -> str:
    token = authorization.removeprefix("Bearer ").strip()
    try:
        data = jwt.decode(token, settings.secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Нужно войти в админку") from None
    return str(data.get("sub"))


def parse_day(v: str) -> date:
    try:
        return date.fromisoformat(v)
    except ValueError:
        raise HTTPException(422, "Дата в формате ГГГГ-ММ-ДД") from None


def parse_dt(v: str) -> datetime:
    try:
        return datetime.fromisoformat(v).replace(second=0, microsecond=0, tzinfo=None)
    except ValueError:
        raise HTTPException(422, "Время в формате ГГГГ-ММ-ДДTЧЧ:ММ") from None
