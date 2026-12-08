"""Бот салона: уведомления, напоминания, отзывы и ответы на кнопки.

Каждое сообщение сначала записывается в bot_messages (из них эмулятор Telegram строит чат),
а если подключён настоящий бот и адресат - настоящий пользователь Telegram, оно ещё и уходит в Telegram.
Входящие из Telegram (getUpdates) и из эмулятора обрабатываются одним и тем же кодом.

Адреса чатов: demo:<tg_id> - тестовый клиент из браузера, demo:admin - телефон администратора в демо,
tg:<chat_id> - настоящий чат Telegram.
"""
from __future__ import annotations

import asyncio
import contextlib
import logging
from datetime import datetime, timedelta

from sqlalchemy import select

from ..config import settings
from ..db import Session
from ..models import Booking, BotMessage, Client
from ..timeutil import now
from . import booking as bk
from . import conf as confmod
from . import texts
from .slots import ACTIVE
from .telegram import Telegram, TelegramError

log = logging.getLogger("slotbook.bot")
DEMO_ADMIN = "demo:admin"


def client_chat(c: Client) -> str | None:
    if c.tg_id is None:
        return None
    return f"demo:{c.tg_id}" if c.is_demo else f"tg:{c.tg_id}"


class Bot:
    def __init__(self) -> None:
        self.status: dict = {"enabled": False, "username": "", "error": "", "polling": False, "menu_button": False}
        self._poll_task: asyncio.Task | None = None
        self._sched_task: asyncio.Task | None = None
        self._bg: set[asyncio.Task] = set()
        self._token = ""

    # ---------- отправка ----------

    def tg(self) -> Telegram | None:
        return Telegram(self._token) if self._token else None

    async def send(self, chat: str, text: str, buttons: texts.Buttons | None = None,
                   booking_id: int | None = None, kind: str = "") -> BotMessage:
        async with Session() as s:
            m = BotMessage(chat=chat, direction="out", text=text, buttons=buttons or [], booking_id=booking_id,
                           kind=kind, delivered=chat.startswith("demo:"))
            s.add(m)
            await s.commit()
            await s.refresh(m)
        if chat.startswith("tg:"):
            if self.tg():
                self._spawn(self._deliver(m.id, chat[3:], text, buttons))
            else:
                await self._mark(m.id, error="Бот не подключён: нет токена")
        return m

    def _spawn(self, coro) -> None:  # noqa: ANN001
        t = asyncio.create_task(coro)
        self._bg.add(t)
        t.add_done_callback(self._bg.discard)

    async def _deliver(self, mid: int, chat_id: str, text: str, buttons: texts.Buttons | None) -> None:
        tg = self.tg()
        if tg is None:
            return
        try:
            tg_mid = await tg.send(chat_id, text, buttons)
            await self._mark(mid, tg_message_id=tg_mid)
        except TelegramError as exc:
            log.warning("Не доставлено в %s: %s", chat_id, exc)
            await self._mark(mid, error=str(exc)[:300])

    async def _mark(self, mid: int, tg_message_id: int | None = None, error: str = "") -> None:
        async with Session() as s:
            m = await s.get(BotMessage, mid)
            if m:
                m.delivered = not error
                m.error = error
                if tg_message_id:
                    m.tg_message_id = tg_message_id
                await s.commit()

    async def edit(self, chat: str, msg_id: int | None, tg_mid: int | None, text: str,
                   buttons: texts.Buttons | None = None) -> None:
        async with Session() as s:
            m = await s.get(BotMessage, msg_id) if msg_id else None
            if m is None and tg_mid:
                m = (await s.execute(select(BotMessage).where(BotMessage.chat == chat,
                                                              BotMessage.tg_message_id == tg_mid))).scalar_one_or_none()
            if m is not None:
                m.text, m.buttons = text, buttons or []
                tg_mid = tg_mid or m.tg_message_id
                await s.commit()
        if chat.startswith("tg:") and tg_mid and self.tg():
            try:
                await self.tg().edit(chat[3:], tg_mid, text, buttons)  # type: ignore[union-attr]
            except TelegramError as exc:
                log.info("Не удалось изменить сообщение: %s", exc)

    async def log_in(self, chat: str, text: str) -> None:
        async with Session() as s:
            s.add(BotMessage(chat=chat, direction="in", text=text[:1000]))
            await s.commit()

    def admin_chats(self, conf: dict) -> list[str]:
        chats = [DEMO_ADMIN] if settings.demo_mode else []
        chats += [f"tg:{x}" for x in confmod.admin_chats(conf)]
        return chats

    # ---------- события записи ----------

    async def on_event(self, event: str, booking_id: int, **extra) -> None:
        try:
            await self._on_event(event, booking_id, **extra)
        except Exception:  # noqa: BLE001 - уведомление не должно ломать запись
            log.exception("Ошибка уведомления %s #%s", event, booking_id)

    async def _on_event(self, event: str, booking_id: int, **extra) -> None:
        async with Session() as s:
            b = await s.get(Booking, booking_id)
            if b is None:
                return
            conf = await confmod.load(s)
        cchat = client_chat(b.client)
        mchat = f"tg:{b.master.tg_chat_id}" if b.master.tg_chat_id else None
        if event in ("moved", "cancelled"):
            await self._retire(b.id)
        if event == "created":
            if cchat:
                await self.send(cchat, *texts.created(b, conf), booking_id=b.id, kind="created")
            for ch in self.admin_chats(conf):
                await self.send(ch, *texts.admin_created(b, conf), booking_id=b.id, kind="admin_created")
            if mchat:
                await self.send(mchat, texts.master_new(b), booking_id=b.id, kind="master")
        elif event == "confirmed":
            if cchat:
                await self.send(cchat, *texts.confirmed(b, conf), booking_id=b.id, kind="confirmed")
        elif event == "cancelled":
            if cchat:
                await self.send(cchat, *texts.cancelled_client(b, conf), booking_id=b.id, kind="cancelled")
            for ch in self.admin_chats(conf):
                await self.send(ch, texts.admin_cancelled(b), booking_id=b.id, kind="admin_cancelled")
            if mchat:
                await self.send(mchat, texts.master_cancelled(b), booking_id=b.id, kind="master")
        elif event == "moved":
            old = datetime.fromisoformat(extra["old_start"])
            if cchat:
                await self.send(cchat, *texts.moved_client(b, conf, old), booking_id=b.id, kind="moved")
            for ch in self.admin_chats(conf):
                await self.send(ch, texts.admin_moved(b, old), booking_id=b.id, kind="admin_moved")
            if mchat:
                await self.send(mchat, texts.master_moved(b, old), booking_id=b.id, kind="master")

    async def _retire(self, booking_id: int) -> None:
        """Убирает кнопки со старых сообщений о записи: после переноса или отмены они уже неактуальны."""
        async with Session() as s:
            rows = (await s.execute(select(BotMessage).where(
                BotMessage.booking_id == booking_id, BotMessage.direction == "out"))).scalars().all()
            stale = [(m.chat, m.id, m.tg_message_id, m.text) for m in rows if m.buttons]
        for chat, mid, tg_mid, text in stale:
            await self.edit(chat, mid, tg_mid, text, [])

    # ---------- входящие ----------

    async def handle_message(self, chat: str, user: dict, text: str = "", contact: dict | None = None) -> None:
        async with Session() as s:
            conf = await confmod.load(s)
            client = None
            if not chat.startswith("demo:admin") and user.get("id"):
                client = await bk.get_or_create_client(s, user, is_demo=chat.startswith("demo:"))
                if not client.bot_started:
                    client.bot_started = True
                    await s.commit()
            if contact and client is not None:
                if str(contact.get("user_id") or user.get("id")) == str(user.get("id")):
                    phone = bk.normalize_phone(contact.get("phone_number", ""))
                    if phone:
                        client.phone = phone
                        await s.commit()
                        await self.send(chat, f"Спасибо! Номер {phone} сохранён ✅")
                return
            cmd = (text or "").strip().split()[0].split("@")[0].lower() if text and text.strip() else ""
            if cmd == "/start":
                await self.send(chat, *texts.start(user.get("first_name") or "", conf), kind="start")
                if chat.startswith("tg:"):
                    self._spawn(self._chat_menu(chat[3:], conf))
            elif cmd == "/my" and client is not None:
                items = (await s.execute(select(Booking).where(
                    Booking.client_id == client.id, Booking.status.in_(ACTIVE), Booking.start > now())
                    .order_by(Booking.start))).scalars().all()
                await self.send(chat, *texts.my_list(list(items), conf), kind="my")
            elif cmd == "/id":
                cid = chat.split(":", 1)[1]
                await self.send(chat, f"Ваш chat_id: <code>{cid}</code>\nВставьте его в админке, раздел "
                                      "«Бот и уведомления», чтобы получать уведомления о записях.")
            elif cmd == "/help":
                await self.send(chat, texts.help_text(conf))
            elif chat == DEMO_ADMIN:
                await self.send(chat, "Это телефон администратора: сюда приходят уведомления о записях.")
            else:
                await self.send(chat, "Я бот для записи и пока не умею отвечать на сообщения 🙂\n"
                                      f"Вопросы - по телефону {conf['salon_phone']}.",
                                [[texts.webapp("💅 Записаться", conf)]])

    async def _chat_menu(self, chat_id: str, conf: dict) -> None:
        """Кнопка «Записаться» слева от поля ввода именно в этом чате (надёжнее, чем кнопка по умолчанию)."""
        url = confmod.app_url(conf)
        if not (self.tg() and confmod.is_https(url)):
            return
        try:
            await self.tg().call("setChatMenuButton", {"chat_id": int(chat_id), "menu_button": {  # type: ignore[union-attr]
                "type": "web_app", "text": "Записаться", "web_app": {"url": url}}})
        except (TelegramError, ValueError) as exc:
            log.info("Кнопка меню для %s: %s", chat_id, exc)

    def _is_admin_chat(self, chat: str, conf: dict) -> bool:
        return chat in self.admin_chats(conf)

    async def handle_callback(self, chat: str, user: dict, data: str, msg_id: int | None = None,
                              tg_mid: int | None = None) -> str:
        """Нажатие кнопки. Возвращает короткий текст всплывающего уведомления."""
        parts = data.split(":")
        action, bid = parts[0], int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 0
        async with Session() as s:
            conf = await confmod.load(s)
            b = await s.get(Booking, bid)
            if b is None:
                return "Запись не найдена"
            original = None
            if msg_id or tg_mid:
                q = select(BotMessage).where(BotMessage.id == msg_id) if msg_id else select(BotMessage).where(
                    BotMessage.chat == chat, BotMessage.tg_message_id == tg_mid)
                original = (await s.execute(q)).scalar_one_or_none()
            orig_text = original.text if original else ""

            if action in ("acf", "aca"):
                if not self._is_admin_chat(chat, conf):
                    return "Нет доступа"
                if b.status not in ACTIVE:
                    await self.edit(chat, msg_id, tg_mid, orig_text, [])
                    return "Запись уже неактивна"
                if action == "acf":
                    await bk.set_status(s, b, "confirmed")
                    await self.edit(chat, msg_id, tg_mid, orig_text + "\n\n✅ <b>Подтверждено</b>", texts.admin_link())
                    return "Запись подтверждена"
                await bk.cancel(s, conf, b, by="salon", reason="")
                await self.edit(chat, msg_id, tg_mid, orig_text + "\n\n❌ <b>Отменено администратором</b>", [])
                return "Запись отменена, клиент получил сообщение"

            # дальше - кнопки клиента: запись должна принадлежать нажавшему
            if b.client.tg_id is None or str(b.client.tg_id) != str(user.get("id")):
                return "Это не ваша запись"
            if action == "att":
                if b.status not in ACTIVE:
                    await self.edit(chat, msg_id, tg_mid, orig_text, [])
                    return "Запись уже неактивна"
                b.client_confirmed = True
                await s.commit()
                await self.edit(chat, msg_id, tg_mid, orig_text + "\n\n✅ <b>Вы подтвердили визит. Ждём вас!</b>", [])
                for ch in self.admin_chats(conf):
                    await self.send(ch, texts.admin_attend(b), booking_id=b.id, kind="admin_attend")
                return "Спасибо, ждём вас!"
            if action == "can":
                if b.status not in ACTIVE:
                    return "Запись уже отменена"
                if not bk.deadline_ok(conf, b):
                    await self.send(chat, bk.deadline_text(conf), booking_id=b.id)
                    return "Слишком поздно для отмены через бот"
                await self.send(chat, *texts.ask_cancel(b), booking_id=b.id, kind="ask_cancel")
                return ""
            if action == "cn":
                await self.edit(chat, msg_id, tg_mid, "Хорошо, запись остаётся в силе 👍", [])
                return "Запись в силе"
            if action == "cy":
                if b.status not in ACTIVE:
                    await self.edit(chat, msg_id, tg_mid, "Эта запись уже отменена.", [])
                    return "Уже отменена"
                try:
                    await bk.cancel(s, conf, b, by="client", reason="через бота")
                except bk.BookingError as exc:
                    await self.edit(chat, msg_id, tg_mid, exc.message, [])
                    return "Не получилось отменить"
                await self.edit(chat, msg_id, tg_mid, f"<s>{orig_text}</s>", [])
                return "Запись отменена"
            if action == "rate" and len(parts) == 3:
                n = max(1, min(5, int(parts[2])))
                from ..models import Review
                if b.review is None:
                    s.add(Review(booking_id=b.id, rating=n))
                else:
                    b.review.rating = n
                await s.commit()
                await self.edit(chat, msg_id, tg_mid, orig_text + f"\n\nВаша оценка: {'⭐' * n}", [])
                await self.send(chat, *texts.thanks_review(n, conf), booking_id=b.id, kind="thanks")
                if n <= 3:
                    for ch in self.admin_chats(conf):
                        await self.send(ch, texts.admin_low_rating(b, n), booking_id=b.id, kind="admin_rating")
                return "Спасибо за оценку!"
        return ""

    # ---------- напоминания и закрытие визитов ----------

    async def tick(self) -> dict:
        sent = {"remind24": 0, "remind2": 0, "done": 0, "review": 0}
        t = now()
        async with Session() as s:
            conf = await confmod.load(s)
            rows = (await s.execute(select(Booking).where(
                Booking.status.in_(ACTIVE), Booking.start > t, Booking.start <= t + timedelta(hours=24))
            )).scalars().all()
            todo: list[tuple[int, int]] = []
            for b in rows:
                left = b.start - t
                rem = list(b.reminded or [])
                if conf["remind_24"] and 24 not in rem and left > timedelta(hours=2) \
                        and b.created_at <= b.start - timedelta(hours=24):
                    rem.append(24)
                    todo.append((b.id, 24))
                if conf["remind_2"] and 2 not in rem and left <= timedelta(hours=2) \
                        and b.created_at <= b.start - timedelta(hours=2):
                    rem.append(2)
                    if 24 not in rem:
                        rem.append(24)
                    todo.append((b.id, 2))
                if rem != list(b.reminded or []):
                    b.reminded = rem
            # прошедшие визиты закрываются сами; «не пришёл» отмечает администратор
            past = (await s.execute(select(Booking).where(
                Booking.status == "confirmed", Booking.end <= t - timedelta(minutes=15)))).scalars().all()
            for b in past:
                b.status = "done"
            sent["done"] = len(past)
            reviews: list[int] = []
            if conf["ask_review"]:
                rows2 = (await s.execute(select(Booking).where(
                    Booking.status == "done", Booking.review_asked.is_(False),
                    Booking.end <= t - timedelta(hours=2), Booking.end >= t - timedelta(hours=48)))).scalars().all()
                for b in rows2:
                    b.review_asked = True
                    reviews.append(b.id)
            await s.commit()
        for bid, h in todo:
            await self.remind(bid, h)
            sent[f"remind{h}"] += 1
        for bid in reviews:
            await self.ask_review(bid)
            sent["review"] += 1
        return sent

    async def remind(self, booking_id: int, hours: int) -> None:
        async with Session() as s:
            b = await s.get(Booking, booking_id)
            conf = await confmod.load(s)
        if b and (ch := client_chat(b.client)):
            await self.send(ch, *texts.reminder(b, conf, hours), booking_id=b.id, kind=f"reminder{hours}")

    async def ask_review(self, booking_id: int) -> None:
        async with Session() as s:
            b = await s.get(Booking, booking_id)
        if b and (ch := client_chat(b.client)):
            await self.send(ch, *texts.review(b), booking_id=b.id, kind="review")

    # ---------- запуск ----------

    async def start(self) -> None:
        async with Session() as s:
            conf = await confmod.load(s)
        self._token = confmod.bot_token(conf)
        self.status.update(enabled=bool(self._token), username="", error="", polling=False, menu_button=False)
        if self._token:
            await self._setup(conf)
            if settings.tg_polling:
                self._poll_task = asyncio.create_task(self._poll())
        if settings.scheduler and self._sched_task is None:
            self._sched_task = asyncio.create_task(self._scheduler())

    async def restart(self) -> None:
        if self._poll_task:
            self._poll_task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await self._poll_task
            self._poll_task = None
        await self.start()

    async def stop(self) -> None:
        for t in (self._poll_task, self._sched_task, *self._bg):
            if t:
                t.cancel()
        self._poll_task = self._sched_task = None

    async def _setup(self, conf: dict) -> None:
        tg = self.tg()
        assert tg
        try:
            me = await tg.call("getMe")
            self.status["username"] = me.get("username", "")  # type: ignore[union-attr]
            await tg.call("deleteWebhook", {"drop_pending_updates": False})
            await tg.call("setMyCommands", {"commands": [
                {"command": "start", "description": "Записаться"},
                {"command": "my", "description": "Мои записи"},
                {"command": "help", "description": "Адрес и телефон салона"},
            ]})
            url = confmod.app_url(conf)
            if confmod.is_https(url):
                await tg.call("setChatMenuButton", {"menu_button": {
                    "type": "web_app", "text": "Записаться", "web_app": {"url": url}}})
                self.status["menu_button"] = True
        except TelegramError as exc:
            self.status["error"] = str(exc)
            log.warning("Настройка бота: %s", exc)

    async def _poll(self) -> None:
        tg = self.tg()
        assert tg
        offset = 0
        self.status["polling"] = True
        while True:
            try:
                # общий предел на случай «зависшего» соединения: сеть оборвалась, а сокет об этом не знает
                ups = await asyncio.wait_for(tg.updates(offset), timeout=45)
                self.status["error"] = ""
            except asyncio.CancelledError:
                raise
            except TelegramError as exc:
                self.status["error"] = str(exc)
                await asyncio.sleep(5 if exc.code != 409 else 15)
                continue
            except Exception as exc:  # noqa: BLE001 - таймаут, обрыв TLS и т.п.: опрос не должен умирать
                log.warning("getUpdates: %r", exc)
                self.status["error"] = f"Сеть: {exc.__class__.__name__}"
                await asyncio.sleep(3)
                continue
            for u in ups:
                offset = max(offset, int(u["update_id"]) + 1)
                try:
                    await self.process_update(u)
                except Exception:  # noqa: BLE001
                    log.exception("Ошибка обработки update")

    async def process_update(self, u: dict) -> None:
        if msg := u.get("message"):
            chat = f"tg:{msg['chat']['id']}"
            text = msg.get("text") or ("[контакт]" if msg.get("contact") else "")
            await self.log_in(chat, text)
            await self.handle_message(chat, msg.get("from") or {}, msg.get("text", ""), msg.get("contact"))
        elif cq := u.get("callback_query"):
            m = cq.get("message") or {}
            chat = f"tg:{m.get('chat', {}).get('id')}"
            toast = await self.handle_callback(chat, cq.get("from") or {}, cq.get("data", ""),
                                               tg_mid=m.get("message_id"))
            if self.tg():
                await self.tg().answer_callback(cq["id"], toast)  # type: ignore[union-attr]

    async def _scheduler(self) -> None:
        while True:
            if self._token and settings.tg_polling and (self._poll_task is None or self._poll_task.done()):
                log.warning("Опрос Telegram остановился - перезапускаю")
                self._poll_task = asyncio.create_task(self._poll())
            try:
                await self.tick()
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001
                log.exception("Планировщик")
            await asyncio.sleep(30)


bot = Bot()
