from __future__ import annotations

from ..models import Booking, Client, Master, Service
from ..timeutil import now


def service(svc: Service) -> dict:
    return {"id": svc.id, "category_id": svc.category_id, "name": svc.name, "description": svc.description,
            "duration": svc.duration, "price": svc.price, "price_from": svc.price_from, "active": svc.active,
            "sort": svc.sort}


def master(m: Master, rating: tuple[float, int] | None = None, admin: bool = False) -> dict:
    d = {"id": m.id, "name": m.name, "title": m.title, "bio": m.bio, "photo": m.photo, "color": m.color,
         "experience": m.experience, "rating": round(rating[0], 2) if rating and rating[1] else None,
         "reviews": rating[1] if rating else 0}
    if admin:
        d.update(tg_chat_id=m.tg_chat_id, active=m.active, sort=m.sort)
    return d


def client(c: Client, admin: bool = False) -> dict:
    d = {"id": c.id, "first_name": c.first_name, "last_name": c.last_name, "name": c.name,
         "username": c.username, "phone": c.phone}
    if admin:
        d.update(tg_id=c.tg_id, note=c.note, is_demo=c.is_demo, bot_started=c.bot_started,
                 created_at=c.created_at.isoformat())
    return d


def booking(b: Booking, conf: dict | None = None, admin: bool = False) -> dict:
    d = {
        "id": b.id, "status": b.status, "start": b.start.isoformat(timespec="minutes"),
        "end": b.end.isoformat(timespec="minutes"), "price": b.price, "comment": b.comment,
        "service": {"id": b.service.id, "name": b.service.name, "category_id": b.service.category_id},
        "master": {"id": b.master.id, "name": b.master.name, "photo": b.master.photo, "color": b.master.color,
                   "title": b.master.title},
        "client_confirmed": b.client_confirmed,
        "review": {"rating": b.review.rating, "text": b.review.text} if b.review else None,
        "past": b.end <= now(),
    }
    if conf is not None:
        from ..services.booking import deadline_ok
        d["can_change"] = b.status in ("pending", "confirmed") and deadline_ok(conf, b)
    if admin:
        d.update(client=client(b.client, admin=True), source=b.source, cancelled_by=b.cancelled_by,
                 cancel_reason=b.cancel_reason, moved_count=b.moved_count, reminded=b.reminded,
                 created_at=b.created_at.isoformat(timespec="minutes"))
    return d
