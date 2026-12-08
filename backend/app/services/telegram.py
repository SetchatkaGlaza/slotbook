"""Тонкий клиент Telegram Bot API на httpx."""
from __future__ import annotations

import httpx

from ..config import settings


class TelegramError(Exception):
    def __init__(self, text: str, code: int = 0):
        super().__init__(text)
        self.code = code


class Telegram:
    def __init__(self, token: str):
        self.token = (token or "").strip()

    async def call(self, method: str, payload: dict | None = None, timeout: float = 15) -> dict | list | bool:
        url = f"{settings.tg_api_url.rstrip('/')}/bot{self.token}/{method}"
        try:
            async with httpx.AsyncClient(timeout=timeout) as c:
                r = await c.post(url, json=payload or {})
        except httpx.HTTPError as exc:
            raise TelegramError(f"Telegram недоступен: {exc.__class__.__name__}") from exc
        try:
            data = r.json()
        except ValueError:
            raise TelegramError(f"Telegram: HTTP {r.status_code}", r.status_code) from None
        if not data.get("ok"):
            raise TelegramError(f"Telegram: {data.get('description', 'ошибка')}",
                                int(data.get("error_code") or r.status_code))
        return data["result"]

    @staticmethod
    def markup(buttons: list[list[dict]] | None) -> dict:
        return {"inline_keyboard": buttons or []}

    async def send(self, chat_id: str, text: str, buttons: list[list[dict]] | None = None) -> int:
        payload: dict = {"chat_id": chat_id, "text": text, "parse_mode": "HTML",
                         "link_preview_options": {"is_disabled": True}}
        if buttons:
            payload["reply_markup"] = self.markup(buttons)
        res = await self.call("sendMessage", payload)
        return int(res["message_id"])  # type: ignore[index]

    async def edit(self, chat_id: str, message_id: int, text: str, buttons: list[list[dict]] | None) -> None:
        await self.call("editMessageText", {"chat_id": chat_id, "message_id": message_id, "text": text,
                                            "parse_mode": "HTML", "reply_markup": self.markup(buttons),
                                            "link_preview_options": {"is_disabled": True}})

    async def answer_callback(self, callback_id: str, text: str = "") -> None:
        try:
            await self.call("answerCallbackQuery", {"callback_query_id": callback_id, "text": text[:190]})
        except TelegramError:
            pass

    async def updates(self, offset: int, timeout: int = 25) -> list[dict]:
        return await self.call("getUpdates", {"offset": offset, "timeout": timeout,
                                              "allowed_updates": ["message", "callback_query"]},
                               timeout=timeout + 10)  # type: ignore[return-value]
