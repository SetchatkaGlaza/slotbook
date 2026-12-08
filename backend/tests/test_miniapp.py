"""API Mini App: каталог, свободные окна, запись, перенос, отмена и правила салона."""
from __future__ import annotations

from datetime import timedelta

from app import timeutil

from .conftest import SERVICE_MANICURE, admin_messages

TOMORROW = "2026-12-09"
IN_3_DAYS = "2026-12-11"


async def first_slot(u, day: str = TOMORROW, master_id: int | None = None, skip: int = 0):
    slots = await u.slots(SERVICE_MANICURE, day, master_id)
    assert len(slots) > skip, f"нет свободных окон на {day}"
    return slots[skip]


async def test_requires_telegram_init_data(client):
    r = await client.get("/api/app/bootstrap")
    assert r.status_code == 401
    r = await client.get("/api/app/bootstrap", headers={"X-Telegram-Init-Data": "user=%7B%22id%22%3A1%7D&hash=bad"})
    assert r.status_code == 401


async def test_bootstrap_catalog(new_user):
    u = await new_user()
    r = await u.get("/bootstrap")
    assert r.status_code == 200
    d = r.json()
    assert d["salon"]["salon_name"] == "Студия красоты «Мята»"
    assert d["today"] == "2026-12-08" and d["demo"] is True
    assert len(d["categories"]) == 5 and len(d["masters"]) == 5
    manicure = next(sv for cat in d["categories"] for sv in cat["services"] if sv["id"] == SERVICE_MANICURE)
    assert manicure["name"] == "Маникюр без покрытия"
    assert manicure["min_price"] == min(o["price"] for o in manicure["offers"])
    assert len(manicure["offers"]) >= 2


async def test_days_and_nearest(new_user):
    u = await new_user()
    days = (await u.get("/days", params={"service_id": SERVICE_MANICURE})).json()["days"]
    assert days[0]["date"] == "2026-12-08" and len(days) == 31
    assert sum(d["count"] for d in days) > 100
    nearest = (await u.get("/nearest", params={"service_id": SERVICE_MANICURE})).json()["nearest"]
    assert nearest and all(v >= "2026-12-08T11:00" for v in nearest.values())   # не раньше чем через час


async def test_today_respects_lead_time(new_user):
    u = await new_user()
    slots = await u.slots(SERVICE_MANICURE, "2026-12-08")
    assert all(s["time"] >= "11:00" for s in slots)


async def test_booking_flow_with_notifications(new_user, client):
    u = await new_user("Ирина")
    slot = await first_slot(u)
    mid = slot["masters"][0]
    r = await u.book(SERVICE_MANICURE, TOMORROW, slot["time"], master_id=mid, name="Ирина")
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["status"] == "confirmed" and b["master"]["id"] == mid and b["can_change"] is True
    assert b["start"] == f"{TOMORROW}T{slot['time']}"

    # клиенту - подтверждение с кнопками, администратору - уведомление
    msgs = await u.chat_messages()
    created = [m for m in msgs if m["kind"] == "created"]
    assert len(created) == 1 and "Вы записаны" in created[0]["text"] and created[0]["buttons"]
    admin = [m for m in await admin_messages(client) if m["booking_id"] == b["id"]]
    assert admin and admin[0]["kind"] == "admin_created" and "Ирина" in admin[0]["text"]

    # окно у этого мастера занято
    after = await u.slots(SERVICE_MANICURE, TOMORROW, master_id=mid)
    assert slot["time"] not in [s["time"] for s in after]

    # в «Моих записях»
    mine = (await u.get("/bookings")).json()
    assert [x["id"] for x in mine["upcoming"]] == [b["id"]]


async def test_same_slot_cannot_be_taken_twice(new_user):
    a, b = await new_user(), await new_user()
    slot = await first_slot(a, IN_3_DAYS)
    mid = slot["masters"][0]
    assert (await a.book(SERVICE_MANICURE, IN_3_DAYS, slot["time"], master_id=mid)).status_code == 200
    r = await b.book(SERVICE_MANICURE, IN_3_DAYS, slot["time"], master_id=mid)
    assert r.status_code == 409 and "заняли" in r.json()["detail"]


async def test_any_master_gets_assigned(new_user):
    u = await new_user()
    slot = await first_slot(u, "2026-12-12")
    r = await u.book(SERVICE_MANICURE, "2026-12-12", slot["time"], master_id=None)
    assert r.status_code == 200
    assert r.json()["master"]["id"] in slot["masters"]


async def test_phone_is_required_and_validated(new_user):
    u = await new_user()
    slot = await first_slot(u)
    r = await u.book(SERVICE_MANICURE, TOMORROW, slot["time"], phone="")
    assert r.status_code == 422 and "телефон" in r.json()["detail"].lower()
    r = await u.book(SERVICE_MANICURE, TOMORROW, slot["time"], phone="12345")
    assert r.status_code == 422


async def test_phone_is_normalized_and_remembered(new_user):
    u = await new_user()
    slot = await first_slot(u, "2026-12-28")
    assert (await u.book(SERVICE_MANICURE, "2026-12-28", slot["time"], phone="8 (921) 000-11-22")).status_code == 200
    me = (await u.get("/me")).json()
    assert me["phone"] == "+7 921 000-11-22"


async def test_off_grid_and_out_of_hours_times_are_rejected(new_user):
    u = await new_user()
    for when in ("2026-12-09T03:00", "2026-12-09T10:07", "2026-12-08T10:30"):
        r = await u.post("/bookings", {"service_id": SERVICE_MANICURE, "start": when, "phone": "+79110000000"})
        assert r.status_code == 409, when


async def test_booking_horizon(new_user):
    u = await new_user()
    r = await u.post("/bookings", {"service_id": SERVICE_MANICURE, "start": "2027-02-01T12:00", "phone": "+79110000000"})
    assert r.status_code == 400 and "не открыта" in r.json()["detail"]


async def test_limit_of_active_bookings(new_user):
    u = await new_user()
    days = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17"]
    codes = []
    for d in days:
        slot = await first_slot(u, d)
        codes.append((await u.book(SERVICE_MANICURE, d, slot["time"])).status_code)
    assert codes == [200, 200, 200, 400]


async def test_client_cannot_be_in_two_places(new_user):
    u = await new_user()
    slots = await u.slots(SERVICE_MANICURE, "2026-12-18")
    both = next(s for s in slots if len(s["masters"]) >= 2)
    m1, m2 = both["masters"][:2]
    assert (await u.book(SERVICE_MANICURE, "2026-12-18", both["time"], master_id=m1)).status_code == 200
    r = await u.book(SERVICE_MANICURE, "2026-12-18", both["time"], master_id=m2)
    assert r.status_code == 400 and "уже есть запись" in r.json()["detail"]


async def test_move_booking(new_user, client):
    u = await new_user()
    slot = await first_slot(u, "2026-12-19")
    mid = slot["masters"][0]
    b = (await u.book(SERVICE_MANICURE, "2026-12-19", slot["time"], master_id=mid)).json()

    # при переносе своё время показывается свободным
    own = await u.slots(SERVICE_MANICURE, "2026-12-19", master_id=mid, exclude=b["id"])
    assert slot["time"] in [s["time"] for s in own]

    target = (await u.slots(SERVICE_MANICURE, "2026-12-20", master_id=mid))[0]["time"]
    r = await u.post(f"/bookings/{b['id']}/move", {"start": f"2026-12-20T{target}"})
    assert r.status_code == 200, r.text
    assert r.json()["start"] == f"2026-12-20T{target}" and r.json()["master"]["id"] == mid

    # старое время освободилось
    assert slot["time"] in [s["time"] for s in await u.slots(SERVICE_MANICURE, "2026-12-19", master_id=mid)]
    # клиент и администратор получили «Было -> Стало», кнопки остались только на последнем сообщении
    mine = [m for m in await u.chat_messages() if m["booking_id"] == b["id"]]
    assert [m["kind"] for m in mine] == ["created", "moved"]
    assert not mine[0]["buttons"] and mine[1]["buttons"]
    assert any(m["kind"] == "admin_moved" for m in await admin_messages(client) if m["booking_id"] == b["id"])


async def test_cancel_booking_frees_slot(new_user, client):
    u = await new_user()
    slot = await first_slot(u, "2026-12-21")
    mid = slot["masters"][0]
    b = (await u.book(SERVICE_MANICURE, "2026-12-21", slot["time"], master_id=mid)).json()
    r = await u.post(f"/bookings/{b['id']}/cancel", {"reason": "заболела"})
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert slot["time"] in [s["time"] for s in await u.slots(SERVICE_MANICURE, "2026-12-21", master_id=mid)]
    mine = (await u.get("/bookings")).json()
    assert not mine["upcoming"] and mine["history"][0]["id"] == b["id"]
    assert any(m["kind"] == "admin_cancelled" for m in await admin_messages(client) if m["booking_id"] == b["id"])
    # повторная отмена - понятная ошибка
    assert (await u.post(f"/bookings/{b['id']}/cancel")).status_code == 400


async def test_cancel_deadline(new_user):
    u = await new_user()
    slot = await first_slot(u, "2026-12-22")
    b = (await u.book(SERVICE_MANICURE, "2026-12-22", slot["time"])).json()
    start = timeutil.at(timeutil.today() + timedelta(days=14), slot["time"])
    timeutil.freeze(start - timedelta(hours=2))          # до визита 2 часа, а менять можно за 3
    r = await u.post(f"/bookings/{b['id']}/cancel")
    assert r.status_code == 403 and "позвоните" in r.json()["detail"].lower()
    r = await u.post(f"/bookings/{b['id']}/move", {"start": "2026-12-23T12:00"})
    assert r.status_code == 403
    assert (await u.get(f"/bookings/{b['id']}")).json()["can_change"] is False


async def test_foreign_booking_is_hidden(new_user):
    owner, stranger = await new_user(), await new_user()
    slot = await first_slot(owner, "2026-12-24")
    b = (await owner.book(SERVICE_MANICURE, "2026-12-24", slot["time"])).json()
    assert (await stranger.get(f"/bookings/{b['id']}")).status_code == 404
    assert (await stranger.post(f"/bookings/{b['id']}/cancel")).status_code == 404


async def test_ics_calendar_file(new_user, client):
    u = await new_user()
    slot = await first_slot(u, "2026-12-25")
    b = (await u.book(SERVICE_MANICURE, "2026-12-25", slot["time"])).json()
    link = (await u.get(f"/bookings/{b['id']}")).json()["ics"]
    r = await client.get(link)
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/calendar")
    assert "DTSTART;TZID=Europe/Moscow:20261225T" in r.text and "Маникюр без покрытия" in r.text
    assert (await client.get(link.replace(link.split("/")[-1], "forged.ics"))).status_code == 404


async def test_review_only_after_visit(new_user, admin):
    u = await new_user()
    slot = await first_slot(u, "2026-12-26")
    b = (await u.book(SERVICE_MANICURE, "2026-12-26", slot["time"])).json()
    assert (await u.post(f"/bookings/{b['id']}/review", {"rating": 5})).status_code == 400
    r = await admin.patch(f"/api/admin/bookings/{b['id']}", json={"status": "done"})
    assert r.status_code == 200
    assert (await u.post(f"/bookings/{b['id']}/review", {"rating": 5, "text": "Супер"})).status_code == 200
    assert (await u.get(f"/bookings/{b['id']}")).json()["review"] == {"rating": 5, "text": "Супер"}


async def test_finished_visit_keeps_time_busy(new_user, admin):
    """Отметка «визит состоялся» не освобождает время мастера."""
    u = await new_user()
    slot = await first_slot(u, "2026-12-27")
    mid = slot["masters"][0]
    b = (await u.book(SERVICE_MANICURE, "2026-12-27", slot["time"], master_id=mid)).json()
    await admin.patch(f"/api/admin/bookings/{b['id']}", json={"status": "done"})
    assert slot["time"] not in [s["time"] for s in await u.slots(SERVICE_MANICURE, "2026-12-27", master_id=mid)]


async def test_large_telegram_id_is_stored(new_user):
    """id в Telegram давно вышли за 2^31: на PostgreSQL колонка tg_id должна быть BIGINT."""
    u = await new_user("Пётр")
    assert u.id > 2**31
    r = await u.c.patch("/api/app/me", json={"phone": "+79115550000"}, headers=u.h)
    assert r.status_code == 200, r.text
    me = r.json()
    assert me["first_name"] == "Пётр" and me["phone"] == "+7 911 555-00-00"
