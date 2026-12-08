"""Проверка подписи initData из Telegram Mini App."""
from __future__ import annotations

import json
import time

import pytest

from app.services import tgauth

TOKEN = "123456:ABC-test-token"
USER = {"id": 42, "first_name": "Анна", "username": "anna"}


def init_data(token: str = TOKEN, user: dict | None = None, auth_date: int | None = None) -> str:
    fields = {"auth_date": str(auth_date or int(time.time())), "query_id": "AAE",
              "user": json.dumps(user or USER, ensure_ascii=False, separators=(",", ":"))}
    return tgauth.sign(fields, token)


def test_valid_signature_returns_user():
    user, is_demo = tgauth.validate(init_data(), TOKEN)
    assert user["id"] == 42 and user["first_name"] == "Анна"
    assert is_demo is False


def test_other_bot_token_is_rejected():
    with pytest.raises(tgauth.AuthError):
        tgauth.validate(init_data(token="999:other"), TOKEN)


def test_tampered_user_is_rejected():
    data = init_data().replace("%D0%90%D0%BD%D0%BD%D0%B0", "%D0%98%D0%B2%D0%B0%D0%BD")   # Анна -> Иван
    with pytest.raises(tgauth.AuthError):
        tgauth.validate(data, TOKEN)


def test_expired_init_data_is_rejected():
    with pytest.raises(tgauth.AuthError):
        tgauth.validate(init_data(auth_date=int(time.time()) - 2 * 24 * 3600), TOKEN)


def test_empty_and_garbage():
    for bad in ("", "hash=", "user=%7B%7D&hash=abc", "not a query string"):
        with pytest.raises(tgauth.AuthError):
            tgauth.validate(bad, TOKEN)


def test_demo_init_data_is_marked_as_demo():
    user, is_demo = tgauth.validate(tgauth.make_demo_init_data({"id": 9_000_000_000_001, "first_name": "Гость"}), TOKEN)
    assert is_demo is True and user["id"] == 9_000_000_000_001


def test_demo_init_data_rejected_when_demo_off(monkeypatch):
    monkeypatch.setattr(tgauth.settings, "demo_mode", False)
    with pytest.raises(tgauth.AuthError):
        tgauth.validate(tgauth.make_demo_init_data({"id": 9_000_000_000_001}), TOKEN)
