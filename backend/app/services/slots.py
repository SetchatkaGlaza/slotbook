"""Расчёт свободного времени.

Рабочие часы мастера на дату = недельный график или исключение на эту дату, минус перерыв.
Из них вычитаются визиты (с паузой между клиентами). Начало визита ставится по сетке
(шаг 15 минут) и, кроме того, сразу после окончания предыдущего визита, чтобы не оставалось дыр.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..models import Booking, DayOverride, Master, MasterService, Service, WorkRule
from ..timeutil import at, now

ACTIVE = ("pending", "confirmed")
BUSY = ACTIVE + ("done", "no_show")   # время занято, даже если визит уже отмечен
Interval = tuple[datetime, datetime]


# ---------- чистые функции (покрыты тестами) ----------

def work_intervals(day: date, rule: WorkRule | None, override: DayOverride | None) -> list[Interval]:
    if override is not None:
        if override.off or not (override.start and override.end):
            return []
        return [(at(day, override.start), at(day, override.end))]
    if rule is None:
        return []
    start, end = at(day, rule.start), at(day, rule.end)
    if rule.break_start and rule.break_end:
        bs, be = at(day, rule.break_start), at(day, rule.break_end)
        if start < bs < be < end:
            return [(start, bs), (be, end)]
    return [(start, end)]


def subtract(intervals: list[Interval], busy: list[Interval]) -> list[Interval]:
    out = list(intervals)
    for bs, be in sorted(busy):
        nxt: list[Interval] = []
        for s, e in out:
            if be <= s or bs >= e:
                nxt.append((s, e))
                continue
            if s < bs:
                nxt.append((s, bs))
            if be < e:
                nxt.append((be, e))
        out = nxt
    return [(s, e) for s, e in out if e > s]


def free_starts(work: list[Interval], busy: list[Interval], duration: int, step: int,
                earliest: datetime, buffer: int = 0) -> list[datetime]:
    """Все моменты, с которых помещается визит длиной duration минут."""
    pad = timedelta(minutes=buffer)
    padded = [(s - pad, e + pad) for s, e in busy]
    free = subtract(work, padded)
    dur = timedelta(minutes=duration)
    result: set[datetime] = set()
    for fs, fe in free:
        ws = max(w for w, e in work if w <= fs < e)   # начало смены, от него считается сетка
        k = -(-int((fs - ws).total_seconds()) // (step * 60))
        t = ws + timedelta(minutes=step * k)
        while t + dur <= fe:
            result.add(t)
            t += timedelta(minutes=step)
        # сразу после чужого визита, даже если это не точка сетки
        if fs != ws and fs + dur <= fe:
            result.add(fs)
    return sorted(t for t in result if t >= earliest)


def ceil_to(dt: datetime, minutes: int) -> datetime:
    base = dt.replace(second=0, microsecond=0)
    rem = (base.hour * 60 + base.minute) % minutes
    if rem or dt.second:
        base += timedelta(minutes=minutes - rem)
    return base


# ---------- работа с базой ----------

@dataclass
class Offer:
    master_id: int
    price: int
    duration: int


async def offers(s: AsyncSession, service_id: int, master_id: int | None = None) -> dict[int, Offer]:
    """Мастера, которые делают услугу, с их ценой и длительностью."""
    q = (select(MasterService, Service, Master)
         .join(Service, Service.id == MasterService.service_id)
         .join(Master, Master.id == MasterService.master_id)
         .where(MasterService.service_id == service_id, Service.active.is_(True), Master.active.is_(True)))
    if master_id:
        q = q.where(MasterService.master_id == master_id)
    res: dict[int, Offer] = {}
    for link, svc, m in (await s.execute(q)).all():
        res[m.id] = Offer(m.id, link.price if link.price is not None else svc.price,
                          link.duration if link.duration is not None else svc.duration)
    return res


async def _context(s: AsyncSession, master_ids: list[int], d1: date, d2: date, exclude_booking: int | None):
    rules = (await s.execute(select(WorkRule).where(WorkRule.master_id.in_(master_ids)))).scalars().all()
    ovs = (await s.execute(select(DayOverride).where(DayOverride.master_id.in_(master_ids),
                                                     DayOverride.day >= d1, DayOverride.day <= d2))).scalars().all()
    q = select(Booking.id, Booking.master_id, Booking.start, Booking.end).where(
        Booking.master_id.in_(master_ids), Booking.status.in_(BUSY),
        Booking.start < at(d2 + timedelta(days=1), "00:00"), Booking.end > at(d1, "00:00"))
    books = (await s.execute(q)).all()
    rmap = {(r.master_id, r.weekday): r for r in rules}
    omap = {(o.master_id, o.day): o for o in ovs}
    bmap: dict[tuple[int, date], list[Interval]] = defaultdict(list)
    for bid, mid, st, en in books:
        if bid == exclude_booking:
            continue
        bmap[(mid, st.date())].append((st, en))
    return rmap, omap, bmap


async def slots_range(s: AsyncSession, conf: dict, service_id: int, master_id: int | None,
                      d1: date, d2: date, exclude_booking: int | None = None,
                      ignore_lead: bool = False) -> dict[date, dict[datetime, list[int]]]:
    """{день: {время: [id мастеров, у кого свободно]}}"""
    offs = await offers(s, service_id, master_id)
    if not offs:
        return {}
    rmap, omap, bmap = await _context(s, list(offs), d1, d2, exclude_booking)
    step = int(conf["slot_step"])
    earliest = now() if ignore_lead else ceil_to(now() + timedelta(minutes=int(conf["min_lead_min"])), 5)
    out: dict[date, dict[datetime, list[int]]] = {}
    d = d1
    while d <= d2:
        day: dict[datetime, list[int]] = defaultdict(list)
        for mid, off in offs.items():
            work = work_intervals(d, rmap.get((mid, d.weekday())), omap.get((mid, d)))
            if not work:
                continue
            for t in free_starts(work, bmap.get((mid, d), []), off.duration, step, earliest,
                                 int(conf["buffer_min"])):
                day[t].append(mid)
        if day:
            out[d] = dict(sorted(day.items()))
        d += timedelta(days=1)
    return out


async def is_free(s: AsyncSession, conf: dict, service_id: int, master_id: int, start: datetime,
                  exclude_booking: int | None = None, ignore_lead: bool = False) -> bool:
    day = await slots_range(s, conf, service_id, master_id, start.date(), start.date(),
                            exclude_booking, ignore_lead)
    return master_id in day.get(start.date(), {}).get(start, [])


async def overlaps(s: AsyncSession, master_id: int, start: datetime, end: datetime,
                   exclude_booking: int | None = None) -> bool:
    q = select(Booking.id).where(Booking.master_id == master_id, Booking.status.in_(BUSY),
                                 Booking.start < end, Booking.end > start)
    if exclude_booking:
        q = q.where(Booking.id != exclude_booking)
    return (await s.execute(q.limit(1))).first() is not None


async def masters_for_service(s: AsyncSession, service_id: int) -> list[Master]:
    q = (select(Master).join(MasterService, MasterService.master_id == Master.id)
         .where(MasterService.service_id == service_id, Master.active.is_(True))
         .options(selectinload(Master.links)).order_by(Master.sort, Master.id))
    return list((await s.execute(q)).scalars().unique())
