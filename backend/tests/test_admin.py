"""Админка: вход, расписание, записи, мастера и график, услуги, клиенты, настройки, статистика."""
from __future__ import annotations

from pathlib import Path

from .conftest import SERVICE_MANICURE


async def test_login(client):
    for pwd in ("нет", "wrong", ""):
        assert (await client.post("/api/admin/login", json={"login": "admin", "password": pwd})).status_code == 401
    assert (await client.get("/api/admin/dashboard")).status_code == 401
    assert (await client.get("/api/admin/dashboard", headers={"Authorization": "Bearer forged"})).status_code == 401


async def test_dashboard_and_calendar(admin):
    d = (await admin.get("/api/admin/dashboard")).json()
    assert "today" in d and "recent" in d
    cal = (await admin.get("/api/admin/calendar")).json()
    assert cal["date"] == "2026-12-08"
    assert len(cal["masters"]) == 5 and cal["bookings"]
    other = (await admin.get("/api/admin/calendar", params={"date": "2026-12-10"})).json()
    assert other["date"] == "2026-12-10"


async def test_admin_booking_create_move_cancel(admin):
    sl = (await admin.get("/api/admin/slots", params={"service_id": SERVICE_MANICURE, "date": "2026-12-23"})).json()
    first = sl["slots"][0]
    mid = first["masters"][0] if "masters" in first else 1
    r = await admin.post("/api/admin/bookings", json={
        "service_id": SERVICE_MANICURE, "master_id": mid, "start": f"2026-12-23T{first['time']}",
        "name": "Ирина Тестова", "phone": "89001112233", "comment": "по телефону"})
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["status"] == "confirmed" and b["source"] == "admin" and b["client"]["phone"] == "+7 900 111-22-33"

    # администратор может поставить запись поверх сетки, но не поверх другой записи
    clash = await admin.post("/api/admin/bookings", json={
        "service_id": SERVICE_MANICURE, "master_id": mid, "start": f"2026-12-23T{first['time']}",
        "name": "Другая", "phone": "89001112234", "force": True})
    assert clash.status_code == 409

    r = await admin.patch(f"/api/admin/bookings/{b['id']}", json={"start": "2026-12-23T20:10", "master_id": mid,
                                                                  "force": True})
    assert r.status_code == 200 and r.json()["start"] == "2026-12-23T20:10"
    r = await admin.patch(f"/api/admin/bookings/{b['id']}", json={"comment": "перезвонить"})
    assert r.json()["comment"] == "перезвонить"
    r = await admin.patch(f"/api/admin/bookings/{b['id']}", json={"status": "cancelled", "reason": "тест"})
    assert r.json()["status"] == "cancelled" and r.json()["cancelled_by"] == "salon"

    found = (await admin.get("/api/admin/bookings", params={"q": "Тестова"})).json()
    assert any(x["id"] == b["id"] for x in found["items"])


async def test_master_schedule_rules_and_day_off(admin):
    m = (await admin.post("/api/admin/masters", json={"name": "Тест Мастер"})).json()
    ok = await admin.put(f"/api/admin/masters/{m['id']}/rules", json=[
        {"weekday": 0, "start": "10:00", "end": "18:00", "break_start": "13:00", "break_end": "14:00"}])
    assert ok.status_code == 200
    bad = await admin.put(f"/api/admin/masters/{m['id']}/rules", json=[
        {"weekday": 0, "start": "10:00", "end": "18:00", "break_start": "19:00", "break_end": "20:00"}])
    assert bad.status_code == 422 and "Перерыв" in bad.json()["detail"]
    bad = await admin.put(f"/api/admin/masters/{m['id']}/rules", json=[{"weekday": 0, "start": "18:00", "end": "10:00"}])
    assert bad.status_code == 422
    # фото мастера: загрузка файла и отдача через /media
    jpg = (Path(__file__).resolve().parents[1] / "app" / "media" / "master1.jpg").read_bytes()
    r = await admin.post(f"/api/admin/masters/{m['id']}/photo", files={"file": ("me.jpg", jpg, "image/jpeg")})
    assert r.status_code == 200, r.text
    photo = r.json()["photo"]
    assert (await admin.get(photo)).content == jpg
    assert (await admin.post(f"/api/admin/masters/{m['id']}/photo",
                             files={"file": ("x.txt", b"hello", "text/plain")})).status_code in (400, 415, 422)
    assert (await admin.delete(f"/api/admin/masters/{m['id']}")).status_code == 200


async def test_day_off_reports_conflicting_bookings(admin, new_user):
    u = await new_user()
    slot = (await u.slots(SERVICE_MANICURE, "2026-12-29"))[0]
    mid = slot["masters"][0]
    b = (await u.book(SERVICE_MANICURE, "2026-12-29", slot["time"], master_id=mid)).json()
    r = await admin.post(f"/api/admin/masters/{mid}/overrides", json={"day": "2026-12-29", "off": True,
                                                                        "note": "Больничный"})
    assert r.status_code == 200
    assert b["id"] in [x["id"] for x in r.json()["conflicts"]]
    assert not await u.slots(SERVICE_MANICURE, "2026-12-29", master_id=mid)
    m = [x for x in (await admin.get("/api/admin/masters")).json()["masters"] if x["id"] == mid][0]
    ov = [o for o in m["overrides"] if o["day"] == "2026-12-29"][0]
    assert (await admin.delete(f"/api/admin/overrides/{ov['id']}")).status_code == 200


async def test_services_crud_with_master_price(admin):
    cats = (await admin.get("/api/admin/catalog")).json()["categories"]
    cid = cats[0]["id"]
    sv = (await admin.post("/api/admin/services", json={
        "category_id": cid, "name": "Тест-услуга", "duration": 45, "price": 900,
        "masters": [{"master_id": 1, "price": 1100, "duration": None}]})).json()
    cat = (await admin.get("/api/admin/catalog")).json()
    found = next(s for c in cat["categories"] for s in c["services"] if s["id"] == sv["id"])
    assert found["name"] == "Тест-услуга"
    r = await admin.put(f"/api/admin/services/{sv['id']}", json={"category_id": cid, "name": "Тест-услуга 2",
                                                                  "duration": 60, "price": 1000, "masters": []})
    assert r.status_code == 200
    assert (await admin.delete(f"/api/admin/services/{sv['id']}")).status_code == 200


async def test_clients_search_and_note(admin):
    r = (await admin.get("/api/admin/clients", params={"q": "+7"})).json()
    assert r["items"]
    cid = r["items"][0]["id"]
    assert (await admin.patch(f"/api/admin/clients/{cid}", json={"note": "аллергия на акрил"})).status_code == 200
    card = (await admin.get(f"/api/admin/clients/{cid}")).json()
    assert card["note"] == "аллергия на акрил" and isinstance(card["bookings"], list)


async def test_settings_validate_and_app_url(admin):
    r = await admin.patch("/api/admin/settings", json={"buffer_min": 10, "unknown_key": 1})
    assert r.status_code == 200
    s = (await admin.get("/api/admin/settings")).json()
    assert s["settings"]["buffer_min"] == 10 and "unknown_key" not in s["settings"]
    assert s["app_url"] == "https://salon.test/app"
    await admin.patch("/api/admin/settings", json={"buffer_min": 0})


async def test_stats(admin):
    st = (await admin.get("/api/admin/stats", params={"days": 30})).json()
    summary = st["summary"]
    assert summary["bookings"] > 300 and summary["revenue"] > 0
    assert 0 <= summary["cancel_rate"] <= 100 and 0 <= summary["miniapp_share"] <= 100
    assert st["prev"]["bookings"] > 0
    assert st["services"] == sorted(st["services"], key=lambda x: -x["revenue"])


async def test_demo_reset_keeps_bot_connection(admin):
    """Сброс демо-данных возвращает салон к исходному виду, но не отключает бота."""
    await admin.patch("/api/admin/settings", json={"tg_admin_chat_ids": "12345", "salon_name": "Другое имя"})
    assert (await admin.post("/api/admin/demo/reset")).json()["ok"] is True
    s = (await admin.get("/api/admin/settings")).json()["settings"]
    assert s["tg_admin_chat_ids"] == "12345"
    assert s["salon_name"] == "Студия красоты «Мята»"
    await admin.patch("/api/admin/settings", json={"tg_admin_chat_ids": ""})
