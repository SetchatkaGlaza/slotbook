"""API для Mini App. Каждый запрос подписан initData из Telegram (заголовок X-Telegram-Init-Data)."""
from __future__ import annotations

import hashlib
import hmac
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..config import settings
from ..db import get_session
from ..models import Booking, Category, Client, Master, MasterService, Review, Service
from ..services import booking as bk
from ..services import conf as confmod
from ..services import slots
from ..timeutil import now, today
from . import serialize as ser
from .deps import current_client, parse_day, parse_dt

router = APIRouter(prefix="/api/app", tags=["mini app"])


async def ratings(s: AsyncSession) -> dict[int, tuple[float, int]]:
    rows = (await s.execute(select(Booking.master_id, func.avg(Review.rating), func.count(Review.id))
                            .join(Review, Review.booking_id == Booking.id).group_by(Booking.master_id))).all()
    return {mid: (float(avg), int(cnt)) for mid, avg, cnt in rows}


def _own(b: Booking | None, c: Client) -> Booking:
    if b is None or b.client_id != c.id:
        raise HTTPException(404, "Запись не найдена")
    return b


def _err(exc: bk.BookingError) -> HTTPException:
    return HTTPException(exc.status, exc.message)


@router.get("/bootstrap")
async def bootstrap(c: Client = Depends(current_client), s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    cats = (await s.execute(select(Category).options(selectinload(Category.services)).order_by(Category.sort))).scalars().all()
    masters = (await s.execute(select(Master).where(Master.active.is_(True)).order_by(Master.sort, Master.id))).scalars().all()
    links = (await s.execute(select(MasterService))).scalars().all()
    active_ids = {m.id for m in masters}
    by_service: dict[int, list[dict]] = {}
    by_master: dict[int, list[int]] = {}
    svc_map = {sv.id: sv for cat in cats for sv in cat.services}
    for ln in links:
        if ln.master_id not in active_ids or ln.service_id not in svc_map:
            continue
        sv = svc_map[ln.service_id]
        by_service.setdefault(ln.service_id, []).append(
            {"master_id": ln.master_id, "price": ln.price if ln.price is not None else sv.price,
             "duration": ln.duration if ln.duration is not None else sv.duration})
        by_master.setdefault(ln.master_id, []).append(ln.service_id)
    rt = await ratings(s)
    categories = []
    for cat in cats:
        items = []
        for sv in cat.services:
            if not sv.active or sv.id not in by_service:
                continue
            d = ser.service(sv)
            d["offers"] = by_service[sv.id]
            d["min_price"] = min(o["price"] for o in d["offers"])
            items.append(d)
        if items:
            categories.append({"id": cat.id, "name": cat.name, "icon": cat.icon, "services": items})
    upcoming = (await s.execute(select(Booking).where(
        Booking.client_id == c.id, Booking.status.in_(slots.ACTIVE), Booking.end > now()).order_by(Booking.start))).scalars().all()
    return {
        "salon": {k: conf[k] for k in ("salon_name", "salon_address", "salon_phone", "salon_about")},
        "rules": {"cancel_deadline_h": conf["cancel_deadline_h"], "require_phone": conf["require_phone"],
                  "horizon_days": conf["horizon_days"], "auto_confirm": conf["auto_confirm"]},
        "me": ser.client(c), "demo": c.is_demo,
        "categories": categories,
        "masters": [{**ser.master(m, rt.get(m.id)), "services": by_master.get(m.id, [])} for m in masters],
        "upcoming": [ser.booking(b, conf) for b in upcoming],
        "today": today().isoformat(),
    }


@router.get("/days")
async def days(service_id: int, master_id: int | None = None, exclude: int | None = None,
               c: Client = Depends(current_client), s: AsyncSession = Depends(get_session)):
    """Сколько свободных окон в каждый из ближайших дней - для полоски дат."""
    conf = await confmod.load(s)
    d1 = today()
    d2 = d1 + timedelta(days=int(conf["horizon_days"]))
    data = await slots.slots_range(s, conf, service_id, master_id, d1, d2, exclude_booking=exclude)
    out, d = [], d1
    while d <= d2:
        out.append({"date": d.isoformat(), "count": len(data.get(d, {}))})
        d += timedelta(days=1)
    return {"days": out}


@router.get("/slots")
async def day_slots(service_id: int, date: str, master_id: int | None = None, exclude: int | None = None,
                    c: Client = Depends(current_client), s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    d = parse_day(date)
    data = await slots.slots_range(s, conf, service_id, master_id, d, d, exclude_booking=exclude)
    return {"slots": [{"time": t.strftime("%H:%M"), "masters": mids} for t, mids in data.get(d, {}).items()]}


@router.get("/nearest")
async def nearest(service_id: int, c: Client = Depends(current_client), s: AsyncSession = Depends(get_session)):
    """Ближайшее свободное время у каждого мастера - подсказка на экране выбора мастера."""
    conf = await confmod.load(s)
    d1 = today()
    data = await slots.slots_range(s, conf, service_id, None, d1, d1 + timedelta(days=14))
    res: dict[int, str] = {}
    for d in sorted(data):
        for t, mids in data[d].items():
            for m in mids:
                res.setdefault(m, t.isoformat(timespec="minutes"))
    return {"nearest": res}


class BookIn(BaseModel):
    service_id: int
    master_id: int | None = None
    start: str
    name: str = Field(default="", max_length=80)
    phone: str = Field(default="", max_length=32)
    comment: str = Field(default="", max_length=500)


@router.post("/bookings")
async def create_booking(body: BookIn, c: Client = Depends(current_client), s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    if body.name.strip():
        c.first_name, c.last_name = body.name.strip()[:80], ""
    if body.phone.strip():
        phone = bk.normalize_phone(body.phone)
        if not phone:
            raise HTTPException(422, "Проверьте номер телефона")
        c.phone = phone
    if conf["require_phone"] and not c.phone:
        raise HTTPException(422, "Укажите телефон, чтобы мастер мог связаться с вами")
    await s.commit()
    try:
        b = await bk.create(s, conf, c, body.service_id, body.master_id, parse_dt(body.start), body.comment)
    except bk.BookingError as exc:
        raise _err(exc) from None
    await s.refresh(b)
    return ser.booking(b, conf)


@router.get("/bookings")
async def my_bookings(c: Client = Depends(current_client), s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    rows = (await s.execute(select(Booking).where(Booking.client_id == c.id)
                            .order_by(Booking.start.desc()).limit(60))).scalars().all()
    t = now()
    upcoming = sorted([b for b in rows if b.status in slots.ACTIVE and b.end > t], key=lambda b: b.start)
    history = [b for b in rows if b not in upcoming]
    return {"upcoming": [ser.booking(b, conf) for b in upcoming], "history": [ser.booking(b, conf) for b in history]}


@router.get("/bookings/{bid}")
async def get_booking(bid: int, c: Client = Depends(current_client), s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    b = _own(await s.get(Booking, bid), c)
    d = ser.booking(b, conf)
    d["ics"] = f"/api/app/ics/{b.id}/{ics_sig(b.id)}.ics"
    return d


class CancelIn(BaseModel):
    reason: str = Field(default="", max_length=200)


@router.post("/bookings/{bid}/cancel")
async def cancel_booking(bid: int, body: CancelIn, c: Client = Depends(current_client),
                         s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    b = _own(await s.get(Booking, bid), c)
    try:
        await bk.cancel(s, conf, b, by="client", reason=body.reason)
    except bk.BookingError as exc:
        raise _err(exc) from None
    return ser.booking(b, conf)


class MoveIn(BaseModel):
    start: str
    master_id: int | None = None


@router.post("/bookings/{bid}/move")
async def move_booking(bid: int, body: MoveIn, c: Client = Depends(current_client),
                       s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    b = _own(await s.get(Booking, bid), c)
    try:
        await bk.move(s, conf, b, parse_dt(body.start), body.master_id, by="client")
    except bk.BookingError as exc:
        raise _err(exc) from None
    await s.refresh(b)
    return ser.booking(b, conf)


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    text: str = Field(default="", max_length=1000)


@router.post("/bookings/{bid}/review")
async def review(bid: int, body: ReviewIn, c: Client = Depends(current_client), s: AsyncSession = Depends(get_session)):
    b = _own(await s.get(Booking, bid), c)
    if b.status != "done":
        raise HTTPException(400, "Оценить можно после визита")
    if b.review is None:
        s.add(Review(booking_id=b.id, rating=body.rating, text=body.text.strip()))
    else:
        b.review.rating, b.review.text = body.rating, body.text.strip()
    b.review_asked = True
    await s.commit()
    return {"ok": True}


class MeIn(BaseModel):
    first_name: str | None = Field(default=None, max_length=80)
    phone: str | None = Field(default=None, max_length=32)


@router.get("/me")
async def me(c: Client = Depends(current_client)):
    return ser.client(c)


@router.patch("/me")
async def update_me(body: MeIn, c: Client = Depends(current_client), s: AsyncSession = Depends(get_session)):
    if body.first_name is not None and body.first_name.strip():
        c.first_name, c.last_name = body.first_name.strip(), ""
    if body.phone is not None:
        phone = bk.normalize_phone(body.phone)
        if body.phone.strip() and not phone:
            raise HTTPException(422, "Проверьте номер телефона")
        c.phone = phone
    await s.commit()
    return ser.client(c)


# ---------- файл для календаря (ссылка подписана, открывается во внешнем браузере) ----------

def ics_sig(bid: int) -> str:
    return hmac.new(settings.secret.encode(), f"ics:{bid}".encode(), hashlib.sha256).hexdigest()[:20]


@router.get("/ics/{bid}/{sig}.ics", include_in_schema=False)
async def ics(bid: int, sig: str, s: AsyncSession = Depends(get_session)):
    if not hmac.compare_digest(sig, ics_sig(bid)):
        raise HTTPException(404)
    b = await s.get(Booking, bid)
    if b is None:
        raise HTTPException(404)
    conf = await confmod.load(s)

    def esc(v: str) -> str:
        return v.replace("\\", "\\\\").replace(",", "\\,").replace(";", "\\;").replace("\n", "\\n")

    body = "\r\n".join([
        "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SlotBook//RU", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
        f"UID:slotbook-{b.id}@{settings.public_url.split('//')[-1].split('/')[0]}",
        f"DTSTAMP:{now():%Y%m%dT%H%M%S}",
        f"DTSTART;TZID={settings.timezone}:{b.start:%Y%m%dT%H%M%S}",
        f"DTEND;TZID={settings.timezone}:{b.end:%Y%m%dT%H%M%S}",
        f"SUMMARY:{esc(b.service.name)} - {esc(conf['salon_name'])}",
        f"DESCRIPTION:{esc('Мастер: ' + b.master.name + '. Телефон салона: ' + conf['salon_phone'])}",
        f"LOCATION:{esc(conf['salon_address'])}",
        "BEGIN:VALARM", "TRIGGER:-PT2H", "ACTION:DISPLAY", "DESCRIPTION:Скоро визит в салон", "END:VALARM",
        "END:VEVENT", "END:VCALENDAR", ""])
    return Response(body, media_type="text/calendar; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="zapis-{b.id}.ics"'})
