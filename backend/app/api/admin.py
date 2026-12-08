"""API админки салона."""
from __future__ import annotations

import hmac
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import case, delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..config import settings
from ..db import get_session
from ..models import Booking, BotMessage, Category, Client, DayOverride, Master, MasterService, Service, WorkRule
from ..services import booking as bk
from ..services import conf as confmod
from ..services import slots, stats
from ..services.bot import bot
from ..services.slots import work_intervals
from ..timeutil import at, now, today
from . import serialize as ser
from .deps import admin_required, make_token, parse_day, parse_dt
from .miniapp import ratings

router = APIRouter(prefix="/api/admin", tags=["admin"])
auth = [Depends(admin_required)]


class LoginIn(BaseModel):
    login: str
    password: str


@router.post("/login")
async def login(body: LoginIn):
    # сравниваем байты: compare_digest не принимает строки с кириллицей
    ok = hmac.compare_digest(body.login.encode(), settings.admin_login.encode()) & \
        hmac.compare_digest(body.password.encode(), settings.admin_password.encode())
    if not ok:
        raise HTTPException(401, "Неверный логин или пароль")
    return {"token": make_token(body.login)}


def _err(exc: bk.BookingError) -> HTTPException:
    return HTTPException(exc.status, exc.message)


# ---------- дашборд, календарь, статистика ----------

@router.get("/dashboard", dependencies=auth)
async def dashboard(s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    d = await stats.dashboard(s)
    d["next"] = [ser.booking(b, admin=True) for b in d["next"]]
    d["recent"] = [ser.booking(b, admin=True) for b in d["recent"]]
    d["salon_name"] = conf["salon_name"]
    d["bot"] = {**bot.status}
    return d


@router.get("/stats", dependencies=auth)
async def get_stats(days: int = 30, s: AsyncSession = Depends(get_session)):
    return await stats.period(s, max(7, min(days, 365)))


@router.get("/calendar", dependencies=auth)
async def calendar(date: str = "", s: AsyncSession = Depends(get_session)):
    d = parse_day(date) if date else today()
    masters = (await s.execute(select(Master).where(Master.active.is_(True)).order_by(Master.sort, Master.id))).scalars().all()
    rules = {(r.master_id, r.weekday): r for r in (await s.execute(select(WorkRule))).scalars()}
    ovs = {o.master_id: o for o in (await s.execute(select(DayOverride).where(DayOverride.day == d))).scalars()}
    items = (await s.execute(select(Booking).where(
        Booking.start >= at(d, "00:00"), Booking.start < at((d + timedelta(days=1)), "00:00")).order_by(Booking.start))).scalars().all()
    cols = []
    for m in masters:
        iv = work_intervals(d, rules.get((m.id, d.weekday())), ovs.get(m.id))
        r = rules.get((m.id, d.weekday()))
        cols.append({**ser.master(m), "work": [[a.strftime("%H:%M"), b.strftime("%H:%M")] for a, b in iv],
                     "note": ovs[m.id].note if m.id in ovs else "",
                     "break": [r.break_start, r.break_end] if r and r.break_start and m.id not in ovs else None})
    return {"date": d.isoformat(), "now": now().isoformat(timespec="minutes"), "masters": cols,
            "bookings": [ser.booking(b, admin=True) for b in items]}


# ---------- записи ----------

@router.get("/bookings", dependencies=auth)
async def list_bookings(status: str = "", master_id: int | None = None, q: str = "", date_from: str = "",
                        date_to: str = "", page: int = 1, s: AsyncSession = Depends(get_session)):
    query = select(Booking).join(Client, Client.id == Booking.client_id)
    if status:
        query = query.where(Booking.status.in_(status.split(",")))
    if master_id:
        query = query.where(Booking.master_id == master_id)
    if date_from:
        query = query.where(Booking.start >= at(parse_day(date_from), "00:00"))
    if date_to:
        query = query.where(Booking.start < at((parse_day(date_to) + timedelta(days=1)), "00:00"))
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.where(or_(Client.first_name.ilike(like), Client.last_name.ilike(like), Client.phone.ilike(like),
                                Client.username.ilike(like), Booking.id == (int(q) if q.isdigit() else -1)))
    total = (await s.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    rows = (await s.execute(query.order_by(Booking.start.desc()).offset((page - 1) * 30).limit(30))).scalars().all()
    return {"total": total, "page": page, "items": [ser.booking(b, admin=True) for b in rows]}


@router.get("/slots", dependencies=auth)
async def admin_slots(service_id: int, date: str, master_id: int | None = None, exclude: int | None = None,
                      s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    d = parse_day(date)
    data = await slots.slots_range(s, conf, service_id, master_id, d, d, exclude_booking=exclude, ignore_lead=True)
    return {"slots": [{"time": t.strftime("%H:%M"), "masters": m} for t, m in data.get(d, {}).items()]}


class AdminBookIn(BaseModel):
    service_id: int
    master_id: int
    start: str
    client_id: int | None = None
    name: str = ""
    phone: str = ""
    comment: str = ""


@router.post("/bookings", dependencies=auth)
async def admin_create(body: AdminBookIn, s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    client = await s.get(Client, body.client_id) if body.client_id else None
    if client is None:
        phone = bk.normalize_phone(body.phone)
        if phone:
            client = (await s.execute(select(Client).where(Client.phone == phone))).scalars().first()
        if client is None:
            if not body.name.strip():
                raise HTTPException(422, "Укажите имя клиента")
            client = Client(first_name=body.name.strip()[:80], phone=phone)
            s.add(client)
            await s.commit()
            await s.refresh(client)
    try:
        b = await bk.create(s, conf, client, body.service_id, body.master_id, parse_dt(body.start), body.comment,
                            source="admin", force=True)
    except bk.BookingError as exc:
        raise _err(exc) from None
    await s.refresh(b)
    return ser.booking(b, admin=True)


class AdminPatchIn(BaseModel):
    status: str | None = None
    comment: str | None = None
    start: str | None = None
    master_id: int | None = None
    reason: str = ""


@router.patch("/bookings/{bid}", dependencies=auth)
async def admin_patch(bid: int, body: AdminPatchIn, s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    b = await s.get(Booking, bid)
    if b is None:
        raise HTTPException(404, "Запись не найдена")
    try:
        if body.comment is not None:
            b.comment = body.comment
            await s.commit()
        if body.start or (body.master_id and body.master_id != b.master_id):
            await bk.move(s, conf, b, parse_dt(body.start) if body.start else b.start,
                          body.master_id or b.master_id, by="salon", force=True)
        if body.status and body.status != b.status:
            if body.status == "cancelled":
                await bk.cancel(s, conf, b, by="salon", reason=body.reason)
            else:
                await bk.set_status(s, b, body.status)
    except bk.BookingError as exc:
        raise _err(exc) from None
    await s.refresh(b)
    return ser.booking(b, admin=True)


# ---------- клиенты ----------

@router.get("/clients", dependencies=auth)
async def list_clients(q: str = "", page: int = 1, s: AsyncSession = Depends(get_session)):
    query = select(Client)
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.where(or_(Client.first_name.ilike(like), Client.last_name.ilike(like),
                                Client.phone.ilike(like), Client.username.ilike(like)))
    total = (await s.execute(select(func.count()).select_from(query.subquery()))).scalar_one()
    clients = (await s.execute(query)).scalars().all()
    done = Booking.status == "done"
    upcoming = Booking.status.in_(slots.ACTIVE) & (Booking.start > now())
    agg = {cid: (v, rev, last, nxt) for cid, v, rev, last, nxt in (await s.execute(
        select(Booking.client_id,
               func.sum(case((done, 1), else_=0)),
               func.sum(case((done, Booking.price), else_=0)),
               func.max(case((done, Booking.start), else_=None)),
               func.min(case((upcoming, Booking.start), else_=None)))
        .group_by(Booking.client_id))).all()}
    items = []
    for c in clients:
        v, rev, last, nxt = agg.get(c.id, (0, 0, None, None))
        items.append({**ser.client(c, admin=True), "visits": int(v or 0), "revenue": int(rev or 0),
                      "last_visit": str(last)[:16] if last else None, "next_visit": str(nxt)[:16] if nxt else None})
    items.sort(key=lambda x: (x["next_visit"] is None, x["next_visit"] or "", -(x["revenue"])))
    return {"total": total, "items": items[(page - 1) * 40: page * 40]}


@router.get("/clients/{cid}", dependencies=auth)
async def client_card(cid: int, s: AsyncSession = Depends(get_session)):
    c = await s.get(Client, cid)
    if c is None:
        raise HTTPException(404)
    rows = (await s.execute(select(Booking).where(Booking.client_id == cid).order_by(Booking.start.desc()))).scalars().all()
    return {**ser.client(c, admin=True), "bookings": [ser.booking(b, admin=True) for b in rows]}


class ClientIn(BaseModel):
    first_name: str | None = None
    last_name: str | None = None
    phone: str | None = None
    note: str | None = None


@router.patch("/clients/{cid}", dependencies=auth)
async def client_patch(cid: int, body: ClientIn, s: AsyncSession = Depends(get_session)):
    c = await s.get(Client, cid)
    if c is None:
        raise HTTPException(404)
    for k, v in body.model_dump(exclude_none=True).items():
        if k == "phone":
            v = bk.normalize_phone(v) if v.strip() else ""
        setattr(c, k, v)
    await s.commit()
    return ser.client(c, admin=True)


# ---------- услуги ----------

@router.get("/catalog", dependencies=auth)
async def catalog(s: AsyncSession = Depends(get_session)):
    cats = (await s.execute(select(Category).options(selectinload(Category.services)).order_by(Category.sort))).scalars().all()
    links = (await s.execute(select(MasterService))).scalars().all()
    by_svc: dict[int, list[dict]] = {}
    for ln in links:
        by_svc.setdefault(ln.service_id, []).append({"master_id": ln.master_id, "price": ln.price, "duration": ln.duration})
    return {"categories": [{"id": c.id, "name": c.name, "icon": c.icon, "sort": c.sort,
                            "services": [{**ser.service(sv), "masters": by_svc.get(sv.id, [])} for sv in c.services]}
                           for c in cats]}


class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    icon: str = "sparkles"
    sort: int = 0


@router.post("/categories", dependencies=auth)
async def cat_create(body: CategoryIn, s: AsyncSession = Depends(get_session)):
    c = Category(**body.model_dump())
    s.add(c)
    await s.commit()
    return {"id": c.id}


@router.patch("/categories/{cid}", dependencies=auth)
async def cat_patch(cid: int, body: CategoryIn, s: AsyncSession = Depends(get_session)):
    c = await s.get(Category, cid)
    if c is None:
        raise HTTPException(404)
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    await s.commit()
    return {"ok": True}


@router.delete("/categories/{cid}", dependencies=auth)
async def cat_delete(cid: int, s: AsyncSession = Depends(get_session)):
    used = (await s.execute(select(func.count()).select_from(Booking).join(Service).where(Service.category_id == cid))).scalar_one()
    if used:
        raise HTTPException(409, "В категории есть услуги с записями. Скройте услуги вместо удаления")
    await s.execute(delete(Category).where(Category.id == cid))
    await s.commit()
    return {"ok": True}


class OfferIn(BaseModel):
    master_id: int
    price: int | None = None
    duration: int | None = None


class ServiceIn(BaseModel):
    category_id: int
    name: str = Field(min_length=1, max_length=120)
    description: str = ""
    duration: int = Field(ge=5, le=600)
    price: int = Field(ge=0)
    price_from: bool = False
    active: bool = True
    sort: int = 0
    masters: list[OfferIn] = []


async def _save_service(s: AsyncSession, svc: Service, body: ServiceIn) -> None:
    for k, v in body.model_dump(exclude={"masters"}).items():
        setattr(svc, k, v)
    await s.flush()
    await s.execute(delete(MasterService).where(MasterService.service_id == svc.id))
    for o in body.masters:
        s.add(MasterService(master_id=o.master_id, service_id=svc.id, price=o.price, duration=o.duration))
    await s.commit()


@router.post("/services", dependencies=auth)
async def svc_create(body: ServiceIn, s: AsyncSession = Depends(get_session)):
    svc = Service(category_id=body.category_id, name=body.name)
    s.add(svc)
    await _save_service(s, svc, body)
    return {"id": svc.id}


@router.put("/services/{sid}", dependencies=auth)
async def svc_update(sid: int, body: ServiceIn, s: AsyncSession = Depends(get_session)):
    svc = await s.get(Service, sid)
    if svc is None:
        raise HTTPException(404)
    await _save_service(s, svc, body)
    return {"ok": True}


@router.delete("/services/{sid}", dependencies=auth)
async def svc_delete(sid: int, s: AsyncSession = Depends(get_session)):
    used = (await s.execute(select(func.count()).select_from(Booking).where(Booking.service_id == sid))).scalar_one()
    if used:
        svc = await s.get(Service, sid)
        if svc:
            svc.active = False
            await s.commit()
        return {"ok": True, "hidden": True}
    await s.execute(delete(Service).where(Service.id == sid))
    await s.commit()
    return {"ok": True}


# ---------- мастера и графики ----------

@router.get("/masters", dependencies=auth)
async def masters_list(s: AsyncSession = Depends(get_session)):
    ms = (await s.execute(select(Master).options(selectinload(Master.rules), selectinload(Master.links))
                          .order_by(Master.sort, Master.id))).scalars().all()
    rt = await ratings(s)
    ovs = (await s.execute(select(DayOverride).where(DayOverride.day >= today()).order_by(DayOverride.day))).scalars().all()
    return {"masters": [{**ser.master(m, rt.get(m.id), admin=True),
                         "rules": [{"weekday": r.weekday, "start": r.start, "end": r.end,
                                    "break_start": r.break_start, "break_end": r.break_end} for r in m.rules],
                         "services": [ln.service_id for ln in m.links],
                         "overrides": [{"id": o.id, "day": o.day.isoformat(), "off": o.off, "start": o.start,
                                        "end": o.end, "note": o.note} for o in ovs if o.master_id == m.id]}
                        for m in ms]}


class MasterIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    title: str = ""
    bio: str = ""
    color: str = "#7c6cf2"
    experience: int = 1
    tg_chat_id: str = ""
    active: bool = True
    sort: int = 0


@router.post("/masters", dependencies=auth)
async def master_create(body: MasterIn, s: AsyncSession = Depends(get_session)):
    m = Master(**body.model_dump())
    s.add(m)
    await s.flush()
    for wd in range(5):
        s.add(WorkRule(master_id=m.id, weekday=wd, start="10:00", end="19:00"))
    await s.commit()
    return {"id": m.id}


@router.patch("/masters/{mid}", dependencies=auth)
async def master_patch(mid: int, body: MasterIn, s: AsyncSession = Depends(get_session)):
    m = await s.get(Master, mid)
    if m is None:
        raise HTTPException(404)
    for k, v in body.model_dump().items():
        setattr(m, k, v.strip() if isinstance(v, str) else v)
    await s.commit()
    return {"ok": True}


@router.post("/masters/{mid}/photo", dependencies=auth)
async def master_photo(mid: int, file: UploadFile = File(...), s: AsyncSession = Depends(get_session)):
    m = await s.get(Master, mid)
    if m is None:
        raise HTTPException(404)
    ext = (file.filename or "").rsplit(".", 1)[-1].lower()
    if ext not in ("jpg", "jpeg", "png", "webp"):
        raise HTTPException(422, "Нужен JPG, PNG или WebP")
    data = await file.read()
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(413, "Файл больше 5 МБ")
    media = settings.data_dir / "media"
    media.mkdir(parents=True, exist_ok=True)
    name = f"m{mid}_{secrets.token_hex(4)}.{ext}"
    (media / name).write_bytes(data)
    m.photo = f"/media/{name}"
    await s.commit()
    return {"photo": m.photo}


@router.delete("/masters/{mid}", dependencies=auth)
async def master_delete(mid: int, s: AsyncSession = Depends(get_session)):
    m = await s.get(Master, mid)
    if m is None:
        raise HTTPException(404)
    future = (await s.execute(select(func.count()).select_from(Booking).where(
        Booking.master_id == mid, Booking.status.in_(slots.ACTIVE), Booking.start > now()))).scalar_one()
    if future:
        raise HTTPException(409, f"У мастера {future} будущих записей. Перенесите их или отмените")
    has_any = (await s.execute(select(func.count()).select_from(Booking).where(Booking.master_id == mid))).scalar_one()
    if has_any:
        m.active = False   # история визитов остаётся в статистике
    else:
        await s.delete(m)
    await s.commit()
    return {"ok": True}


class RuleIn(BaseModel):
    weekday: int = Field(ge=0, le=6)
    start: str
    end: str
    break_start: str = ""
    break_end: str = ""


def _valid_hm(v: str) -> bool:
    try:
        h, m = v.split(":")
        return 0 <= int(h) <= 23 and 0 <= int(m) <= 59 and len(v) == 5
    except ValueError:
        return False


@router.put("/masters/{mid}/rules", dependencies=auth)
async def master_rules(mid: int, body: list[RuleIn], s: AsyncSession = Depends(get_session)):
    if await s.get(Master, mid) is None:
        raise HTTPException(404)
    for r in body:
        if not (_valid_hm(r.start) and _valid_hm(r.end)) or r.start >= r.end:
            raise HTTPException(422, "Проверьте время начала и конца смены")
        if (r.break_start or r.break_end) and not (_valid_hm(r.break_start) and _valid_hm(r.break_end)
                                                   and r.start < r.break_start < r.break_end < r.end):
            raise HTTPException(422, "Перерыв должен быть внутри смены")
    await s.execute(delete(WorkRule).where(WorkRule.master_id == mid))
    for r in body:
        s.add(WorkRule(master_id=mid, **r.model_dump()))
    await s.commit()
    return {"ok": True}


class OverrideIn(BaseModel):
    day: str
    day_to: str = ""            # диапазон: отпуск на несколько дней
    off: bool = True
    start: str = ""
    end: str = ""
    note: str = ""


@router.post("/masters/{mid}/overrides", dependencies=auth)
async def add_override(mid: int, body: OverrideIn, s: AsyncSession = Depends(get_session)):
    d1 = parse_day(body.day)
    d2 = parse_day(body.day_to) if body.day_to else d1
    if d2 < d1 or (d2 - d1).days > 60:
        raise HTTPException(422, "Проверьте даты")
    if not body.off and not (_valid_hm(body.start) and _valid_hm(body.end) and body.start < body.end):
        raise HTTPException(422, "Укажите часы работы")
    conflicts = []
    d = d1
    while d <= d2:
        await s.execute(delete(DayOverride).where(DayOverride.master_id == mid, DayOverride.day == d))
        s.add(DayOverride(master_id=mid, day=d, off=body.off, start=body.start if not body.off else "",
                          end=body.end if not body.off else "", note=body.note))
        d += timedelta(days=1)
    await s.commit()
    rows = (await s.execute(select(Booking).where(
        Booking.master_id == mid, Booking.status.in_(slots.ACTIVE), Booking.start >= at(d1, "00:00"),
        Booking.start < at((d2 + timedelta(days=1)), "00:00")))).scalars().all()
    for b in rows:
        if body.off or b.start.strftime("%H:%M") < body.start or b.end.strftime("%H:%M") > body.end:
            conflicts.append(ser.booking(b, admin=True))
    return {"ok": True, "conflicts": conflicts}


@router.delete("/overrides/{oid}", dependencies=auth)
async def del_override(oid: int, s: AsyncSession = Depends(get_session)):
    await s.execute(delete(DayOverride).where(DayOverride.id == oid))
    await s.commit()
    return {"ok": True}


# ---------- настройки и бот ----------

@router.get("/settings", dependencies=auth)
async def get_conf(s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    token = confmod.bot_token(conf)
    conf["tg_bot_token"] = (token[:6] + "…" + token[-4:]) if token else ""
    return {"settings": conf, "app_url": confmod.app_url(conf), "public_url": settings.public_url,
            "token_from_env": bool(settings.tg_bot_token) and not (await confmod.load(s))["tg_bot_token"],
            "demo_mode": settings.demo_mode, "bot": bot.status}


@router.patch("/settings", dependencies=auth)
async def patch_conf(body: dict, s: AsyncSession = Depends(get_session)):
    if "tg_bot_token" in body and "…" in str(body["tg_bot_token"]):
        body.pop("tg_bot_token")       # маска токена - значит не меняли
    restart = any(k in body for k in ("tg_bot_token", "mini_app_url"))
    conf = await confmod.save(s, body)
    if restart:
        await bot.restart()
    return {"ok": True, "settings": {**conf, "tg_bot_token": "set" if confmod.bot_token(conf) else ""}, "bot": bot.status}


@router.post("/bot/test", dependencies=auth)
async def bot_test(s: AsyncSession = Depends(get_session)):
    conf = await confmod.load(s)
    chats = bot.admin_chats(conf)
    for ch in chats:
        await bot.send(ch, f"🔔 Тестовое уведомление из админки «{conf['salon_name']}». Если вы это видите, "
                           "уведомления о записях будут приходить сюда.", kind="test")
    real = [c for c in chats if c.startswith("tg:")]
    return {"sent": len(chats), "real": len(real), "bot": bot.status}


@router.get("/bot/messages", dependencies=auth)
async def bot_messages(chat: str = "", limit: int = 80, s: AsyncSession = Depends(get_session)):
    q = select(BotMessage)
    if chat:
        q = q.where(BotMessage.chat == chat)
    rows = (await s.execute(q.order_by(BotMessage.id.desc()).limit(min(limit, 300)))).scalars().all()
    return [{"id": m.id, "chat": m.chat, "direction": m.direction, "text": m.text, "buttons": m.buttons,
             "booking_id": m.booking_id, "kind": m.kind, "delivered": m.delivered, "error": m.error,
             "created_at": m.created_at.isoformat(timespec="seconds")} for m in reversed(rows)]


@router.post("/bot/tick", dependencies=auth)
async def bot_tick():
    """Проверить напоминания прямо сейчас (обычно это делает фоновый планировщик раз в 30 секунд)."""
    return await bot.tick()


@router.post("/demo/reset", dependencies=auth)
async def demo_reset(s: AsyncSession = Depends(get_session)):
    if not settings.demo_mode:
        raise HTTPException(403, "Сброс доступен только в демо-режиме")
    from ..seed import seed
    await seed(s, force=True)
    return {"ok": True}
