"""Настройки из переменных окружения и .env.

Всё, что касается салона и правил записи (шаг сетки, за сколько можно отменить, напоминания),
меняется в админке и хранится в базе. Из .env берутся только адреса, секреты и токен бота.
"""
from __future__ import annotations

import secrets
from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent
APP_DIR = BACKEND_DIR / "app"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(ROOT_DIR / ".env", BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Публичный HTTPS-адрес (туннель или домен): из него собирается ссылка на Mini App
    public_url: str = "http://localhost:8060"

    # Админка
    admin_login: str = "admin"
    admin_password: str = "admin123"
    jwt_secret: str = ""
    jwt_ttl_hours: int = 72

    # База
    database_url: str = ""
    data_dir: Path = BACKEND_DIR / "data"

    # Telegram
    tg_bot_token: str = ""
    tg_admin_chat_ids: str = ""            # куда слать уведомления администратору, через запятую
    tg_api_url: str = "https://api.telegram.org"
    tg_polling: bool = True                # getUpdates: боту не нужен публичный адрес

    # Демо-режим: в браузере можно войти тестовым клиентом без Telegram,
    # initData для него подписывает сам сервер. В рабочем режиме выключить.
    demo_mode: bool = True
    seed_demo: bool = True                 # наполнить пустую базу демо-салоном

    timezone: str = "Europe/Moscow"
    scheduler: bool = True                 # фоновые напоминания и закрытие прошедших визитов

    @property
    def db_url(self) -> str:
        url = self.database_url.strip()
        if url:
            # postgresql://user:pass@host/db (как дают хостинги) -> асинхронный драйвер asyncpg
            for prefix in ("postgresql://", "postgres://"):
                if url.startswith(prefix):
                    return "postgresql+asyncpg://" + url[len(prefix):]
            return url
        self.data_dir.mkdir(parents=True, exist_ok=True)
        return f"sqlite+aiosqlite:///{self.data_dir / 'slotbook.db'}"

    @property
    def secret(self) -> str:
        if self.jwt_secret:
            return self.jwt_secret
        self.data_dir.mkdir(parents=True, exist_ok=True)
        f = self.data_dir / ".secret"
        if not f.exists():
            f.write_text(secrets.token_hex(32), encoding="utf-8")
        return f.read_text(encoding="utf-8").strip()


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
