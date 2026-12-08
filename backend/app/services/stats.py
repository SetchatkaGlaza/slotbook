"""Цифры для дашборда и раздела «Статистика»."""
from __future__ import annotations

from collections import Counter, defaultdict
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..models import Booking, DayOverride, Master, Review, WorkRule
from ..timeutil import WD_SHORT, at, now, today
from .slots import work_intervals


async def work_minutes(s: AsyncSession, d1: date, d2: date) -> dict[int, dict[date, int]]:
    masters = (await s.execute(select(Master).where(Master.active.is_(True)))).scalars().all()
    rules = {(r.master_id, r.weekday): r for r in (await s.execute(select(WorkRule))).scalars()}
    ovs = {(o.master_id, o.day): o for o in (await s.execute(
        select(DayOverride).where(DayOverride.day >= d1, DayOverride.day <= d2))).scalars()}
    out: dict[int, dict[date, int]] = defaultdict(dict)
    for m in masters:
        d = d1
        while d <= d2:
            iv = work_intervals(d, rules.get((m.id, d.weekday())), ovs.get((m.id, d)))
            mins = sum(int((e - st).total_seconds() // 60) for st, e in iv)
            if mins:
                out[m.id][d] = mins
            d += timedelta(days=1)
    return out


async def period(s: AsyncSession, days: int) -> dict:
    d2 = today()
    d1 = d2 - timedelta(days=days - 1)
    prev1 = d1 - timedelta(days=days)
    rows = (await s.execute(select(Booking).where(
        Booking.start >= at(prev1, "00:00"), Booking.start < at((d2 + timedelta(days=1)), "00:00")))).scalars().all()
    cur = [b for b in rows if b.start.date() >= d1]
    prev = [b for b in rows if b.start.date() < d1]

    def summary(items: list[Booking]) -> dict:
        visits = [b for b in items if b.status == "done"]
        revenue = sum(b.price for b in visits)
        total = len(items)
        return {
            "bookings": total, "visits": len(visits), "revenue": revenue,
            "avg_check": round(revenue / len(visits)) if visits else 0,
            "cancelled": sum(b.status == "cancelled" for b in items),
            "no_show": sum(b.status == "no_show" for b in items),
            "cancel_rate": round(100 * sum(b.status == "cancelled" for b in items) / total, 1) if total else 0,
            "no_show_rate": round(100 * sum(b.status == "no_show" for b in items) / total, 1) if total else 0,
            "miniapp_share": round(100 * sum(b.source == "miniapp" for b in items) / total) if total else 0,
            "clients": len({b.client_id for b in items}),
        }

    by_day = []
    d = d1
    day_map: dict[date, list[Booking]] = defaultdict(list)
    for b in cur:
        day_map[b.start.date()].append(b)
    while d <= d2:
        items = day_map.get(d, [])
        by_day.append({"date": d.isoformat(), "bookings": len(items),
                       "revenue": sum(b.price for b in items if b.status == "done"),
                       "cancelled": sum(b.status in ("cancelled", "no_show") for b in items)})
        d += timedelta(days=1)

    wm = await work_minutes(s, d1, d2)
    masters = {m.id: m for m in (await s.execute(select(Master))).scalars()}
    ratings = defaultdict(list)
    for bid, mid, r in (await s.execute(select(Booking.id, Booking.master_id, Review.rating)
                                        .join(Review, Review.booking_id == Booking.id)
                                        .where(Booking.start >= at(d1, "00:00")))).all():
        ratings[mid].append(r)
    per_master = []
    for mid, m in masters.items():
        mine = [b for b in cur if b.master_id == mid]
        busy = sum(int((b.end - b.start).total_seconds() // 60) for b in mine if b.status in ("done", "confirmed", "pending"))
        avail = sum(wm.get(mid, {}).values())
        rs = ratings.get(mid, [])
        per_master.append({"id": mid, "name": m.name, "color": m.color, "photo": m.photo,
                           "visits": sum(b.status == "done" for b in mine),
                           "revenue": sum(b.price for b in mine if b.status == "done"),
                           "load": round(100 * busy / avail) if avail else 0,
                           "rating": round(sum(rs) / len(rs), 2) if rs else None, "reviews": len(rs)})
    per_master.sort(key=lambda x: -x["revenue"])

    svc = Counter()
    svc_rev = Counter()
    names = {}
    for b in cur:
        if b.status == "done":
            svc[b.service_id] += 1
            svc_rev[b.service_id] += b.price
            names[b.service_id] = b.service.name
    top_services = [{"id": k, "name": names[k], "visits": v, "revenue": svc_rev[k]} for k, _ in svc_rev.most_common(8) for v in [svc[k]]]

    heat = [[0] * 13 for _ in range(7)]  # дни недели x часы 9..21
    for b in cur:
        if b.status != "cancelled" and 9 <= b.start.hour <= 21:
            heat[b.start.weekday()][b.start.hour - 9] += 1

    all_r = [r for v in ratings.values() for r in v]
    return {"from": d1.isoformat(), "to": d2.isoformat(), "summary": summary(cur), "prev": summary(prev),
            "by_day": by_day, "masters": per_master, "services": top_services,
            "heatmap": {"days": WD_SHORT, "hours": list(range(9, 22)), "values": heat},
            "rating": {"avg": round(sum(all_r) / len(all_r), 2) if all_r else None, "count": len(all_r),
                       "dist": [all_r.count(n) for n in (1, 2, 3, 4, 5)]}}


async def dashboard(s: AsyncSession) -> dict:
    t = now()
    d0 = today()
    rows = (await s.execute(select(Booking).where(
        Booking.start >= at(d0, "00:00"), Booking.start < at((d0 + timedelta(days=8)), "00:00")))).scalars().all()
    today_items = [b for b in rows if b.start.date() == d0 and b.status != "cancelled"]
    wm = await work_minutes(s, d0, d0 + timedelta(days=6))
    week_days = []
    for i in range(7):
        d = d0 + timedelta(days=i)
        items = [b for b in rows if b.start.date() == d and b.status != "cancelled"]
        avail = sum(v.get(d, 0) for v in wm.values())
        busy = sum(int((b.end - b.start).total_seconds() // 60) for b in items)
        week_days.append({"date": d.isoformat(), "bookings": len(items),
                          "load": round(100 * busy / avail) if avail else 0,
                          "revenue": sum(b.price for b in items)})
    created_today = (await s.execute(select(Booking).where(Booking.created_at >= at(d0, "00:00")))).scalars().all()
    pending = [b for b in rows if b.status == "pending"]
    return {
        "now": t.isoformat(timespec="minutes"),
        "today": {"bookings": len(today_items), "revenue": sum(b.price for b in today_items),
                  "done": sum(b.status == "done" for b in today_items),
                  "load": week_days[0]["load"], "new_online": sum(b.source == "miniapp" for b in created_today)},
        "week": week_days,
        "pending": len(pending),
        "next": [b for b in sorted(today_items, key=lambda x: x.start) if b.end > t][:8],
        "recent": sorted(created_today, key=lambda x: x.created_at, reverse=True)[:8],
    }
