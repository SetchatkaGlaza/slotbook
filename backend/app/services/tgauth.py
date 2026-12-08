"""Проверка подписи initData из Telegram Mini App.

Telegram передаёт в Mini App строку initData, подписанную токеном бота:
secret = HMAC_SHA256(key="WebAppData", msg=bot_token), hash = HMAC_SHA256(key=secret, msg=data_check_string).
Сервер проверяет подпись и верит только полю user из подписанной строки.

В демо-режиме браузер получает такую же строку, подписанную секретом сервера вместо токена бота.
Проверка идёт тем же кодом, а клиент помечается как тестовый.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import time
from urllib.parse import parse_qsl, urlencode

from ..config import settings

MAX_AGE = 24 * 3600


class AuthError(Exception):
    pass


def _secret(token: str) -> bytes:
    return hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()


def demo_token() -> str:
    return "demo:" + settings.secret


def sign(fields: dict[str, str], token: str) -> str:
    dcs = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
    h = hmac.new(_secret(token), dcs.encode(), hashlib.sha256).hexdigest()
    return urlencode({**fields, "hash": h})


def make_demo_init_data(user: dict) -> str:
    fields = {"auth_date": str(int(time.time())), "query_id": "demo",
              "user": json.dumps(user, ensure_ascii=False, separators=(",", ":"))}
    return sign(fields, demo_token())


def _check(init_data: str, token: str) -> dict | None:
    pairs = dict(parse_qsl(init_data, keep_blank_values=True))
    got = pairs.pop("hash", "")
    # поле signature (Ed25519) входит в строку проверки, его не удаляем
    if not got:
        return None
    dcs = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    exp = hmac.new(_secret(token), dcs.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(exp, got):
        return None
    return pairs


def validate(init_data: str, bot_token: str, max_age: int = MAX_AGE) -> tuple[dict, bool]:
    """Вернёт (user, is_demo) или бросит AuthError."""
    if not init_data:
        raise AuthError("Откройте приложение из Telegram")
    pairs, is_demo = None, False
    if bot_token:
        pairs = _check(init_data, bot_token)
    if pairs is None and settings.demo_mode:
        pairs, is_demo = _check(init_data, demo_token()), True
    if pairs is None:
        raise AuthError("Подпись Telegram не прошла проверку")
    try:
        age = time.time() - int(pairs.get("auth_date", "0"))
    except ValueError:
        raise AuthError("Некорректные данные запуска") from None
    if age > max_age:
        raise AuthError("Сессия устарела, откройте приложение заново")
    try:
        user = json.loads(pairs.get("user", "{}"))
    except ValueError:
        raise AuthError("Некорректные данные пользователя") from None
    if not user.get("id"):
        raise AuthError("Нет данных пользователя")
    return user, is_demo
