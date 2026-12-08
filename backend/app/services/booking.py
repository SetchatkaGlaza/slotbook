"""Создание, перенос, отмена и смена статуса записи. Здесь же проверки правил салона."""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import Booking, Client, Service
from ..timeutil import now, today
from . import slots
from .slots import ACTIVE, BUSY

# одна запись за раз: два клиента не займут одно окно, даже если нажали одновременно
_lock = asyncio.Lock()
MAX_ACTIVE_PER_CLIENT = 3


class BookingError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.message, self.status = message, status


async def _notify(event: str, booking_id: int, **extra) -> None:
    from .bot import bot  # отложенный импорт: bot сам использует этот модуль
    await bot.on_event(event, booking_id, **extra)


def deadline_ok(conf: dict, b: Booking) -> bool:
    return b.start - now() >= timedelta(hours=int(conf["cancel_deadline_h"]))


def deadline_text(conf: dict) -> str:
    h = int(conf["cancel_deadline_h"])
    return (f"Через приложение запись можно изменить не позже чем за {h} ч до визита. "
            f"Позвоните, пожалуйста, в салон: {conf['salon_phone']}")


async def create(s: AsyncSession, conf: dict, client: Client, service_id: int, master_id: int | None,
                 start: datetime, comment: str = "", source: str = "miniapp", force: bool = False,
                 notify: bool = True) -> Booking:
    """force=True - администратор: можно вне сетки и рабочих часов, проверяется только пересечение."""
    async with _lock:
        svc = await s.get(Service, service_id)
        if svc is None or not svc.active:
            raise BookingError("Услуга недоступна", 404)
        offs = await slots.offers(s, service_id, master_id)
        if not offs:
            raise BookingError("Этот мастер не выполняет выбранную услугу")
        if not force:
            if start.date() > today() + timedelta(days=int(conf["horizon_days"])):
                raise BookingError("На эту дату запись ещё не открыта")
            active = (await s.execute(select(func.count()).select_from(Booking).where(
                Booking.client_id == client.id, Booking.status.in_(ACTIVE), Booking.start > now()))).scalar_one()
            if active >= MAX_ACTIVE_PER_CLIENT:
                raise BookingError(f"У вас уже {active} активные записи. Новую можно сделать после визита "
                                   f"или отменив одну из текущих")
            same_time = (await s.execute(select(Booking.id).where(
                Booking.client_id == client.id, Booking.status.in_(ACTIVE),
                Booking.start < start + timedelta(minutes=max(o.duration for o in offs.values())),
                Booking.end > start).limit(1))).first()
            if same_time:
                raise BookingError("На это время у вас уже есть запись")

        if force:
            mid = master_id or next(iter(offs))
            dur = offs[mid].duration
            if await slots.overlaps(s, mid, start, start + timedelta(minutes=dur)):
                raise BookingError("У мастера на это время уже есть запись", 409)
        else:
            day = await slots.slots_range(s, conf, service_id, master_id, start.date(), start.date())
            free = day.get(start.date(), {}).get(start, [])
            if not free:
                raise BookingError("Это время только что заняли. Выберите, пожалуйста, другое", 409)
            mid = master_id if master_id in free else await _least_loaded(s, free, start)
            dur = offs[mid].duration

        b = Booking(client_id=client.id, master_id=mid, service_id=service_id, start=start,
                    end=start + timedelta(minutes=dur), price=offs[mid].price, comment=comment.strip()[:500],
                    source=source,
                    status="confirmed" if conf["auto_confirm"] or source == "admin" else "pending")
        s.add(b)
        await s.commit()
        await s.refresh(b)
    if notify:
        await _notify("created", b.id)
    return b


async def _least_loaded(s: AsyncSession, master_ids: list[int], start: datetime) -> int:
    """«Любой мастер»: отдаём визит тому, у кого в этот день меньше записей."""
    d0 = start.replace(hour=0, minute=0)
    rows = dict((await s.execute(
        select(Booking.master_id, func.count()).where(
            Booking.master_id.in_(master_ids), Booking.status.in_(BUSY),
            Booking.start >= d0, Booking.start < d0 + timedelta(days=1)).group_by(Booking.master_id))).all())
    return min(master_ids, key=lambda m: (rows.get(m, 0), m))


async def cancel(s: AsyncSession, conf: dict, b: Booking, by: str, reason: str = "", notify: bool = True) -> Booking:
    if b.status not in ACTIVE:
        raise BookingError("Запись уже неактивна")
    if by == "client" and not deadline_ok(conf, b):
        raise BookingError(deadline_text(conf), 403)
    b.status, b.cancelled_by, b.cancel_reason = "cancelled", by, reason.strip()[:200]
    await s.commit()
    if notify:
        await _notify("cancelled", b.id)
    return b


async def move(s: AsyncSession, conf: dict, b: Booking, start: datetime, master_id: int | None = None,
               by: str = "client", force: bool = False) -> Booking:
    if b.status not in ACTIVE:
        raise BookingError("Перенести можно только активную запись")
    if by == "client" and not deadline_ok(conf, b):
        raise BookingError(deadline_text(conf), 403)
    async with _lock:
        offs = await slots.offers(s, b.service_id, master_id)
        if not offs:
            raise BookingError("Этот мастер не выполняет выбранную услугу")
        if force:
            mid = master_id or b.master_id
            dur = offs[mid].duration if mid in offs else int((b.end - b.start).total_seconds() // 60)
            if await slots.overlaps(s, mid, start, start + timedelta(minutes=dur), exclude_booking=b.id):
                raise BookingError("У мастера на это время уже есть запись", 409)
        else:
            day = await slots.slots_range(s, conf, b.service_id, master_id, start.date(), start.date(),
                                          exclude_booking=b.id)
            free = day.get(start.date(), {}).get(start, [])
            if not free:
                raise BookingError("Это время уже занято. Выберите другое", 409)
            if master_id in free:
                mid = master_id
            elif b.master_id in free:
                mid = b.master_id
            else:
                mid = await _least_loaded(s, free, start)
            dur = offs[mid].duration
        old_start, old_master = b.start, b.master_id
        b.start, b.end, b.master_id = start, start + timedelta(minutes=dur), mid
        if mid != old_master and mid in offs:
            b.price = offs[mid].price
        b.moved_count += 1
        b.reminded, b.client_confirmed = [], False
        await s.commit()
    await _notify("moved", b.id, old_start=old_start.isoformat(), by=by)
    return b


async def set_status(s: AsyncSession, b: Booking, status: str) -> Booking:
    if status not in ("pending", "confirmed", "done", "no_show", "cancelled"):
        raise BookingError("Неизвестный статус")
    prev = b.status
    if status == "cancelled":
        b.cancelled_by = b.cancelled_by or "salon"
    b.status = status
    await s.commit()
    if prev == "pending" and status == "confirmed":
        await _notify("confirmed", b.id)
    elif status == "cancelled" and prev in ACTIVE:
        await _notify("cancelled", b.id)
    return b


async def get_or_create_client(s: AsyncSession, tg_user: dict, is_demo: bool) -> Client:
    tg_id = int(tg_user["id"])
    c = (await s.execute(select(Client).where(Client.tg_id == tg_id))).scalar_one_or_none()
    if c is None:
        c = Client(tg_id=tg_id, first_name=str(tg_user.get("first_name") or "")[:80],
                   last_name=str(tg_user.get("last_name") or "")[:80],
                   username=str(tg_user.get("username") or "")[:80], is_demo=is_demo)
        s.add(c)
        await s.commit()
        await s.refresh(c)
    elif tg_user.get("username") and c.username != tg_user["username"]:
        c.username = str(tg_user["username"])[:80]
        await s.commit()
    return c


def normalize_phone(raw: str) -> str:
    digits = "".join(ch for ch in str(raw or "") if ch.isdigit())
    if len(digits) == 11 and digits[0] in "78":
        digits = "7" + digits[1:]
    elif len(digits) == 10:
        digits = "7" + digits
    if len(digits) != 11:
        return ""
    return f"+{digits[0]} {digits[1:4]} {digits[4:7]}-{digits[7:9]}-{digits[9:11]}"
