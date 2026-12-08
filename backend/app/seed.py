"""Демо-салон: услуги, мастера, графики, клиенты и записи за 5 недель назад и 2 недели вперёд.

Даты считаются от сегодняшнего дня, поэтому демо всегда выглядит «живым»."""
from __future__ import annotations

import random
from datetime import timedelta

from sqlalchemy import delete, select, text

from .db import Base, engine
from .models import (Booking, BotMessage, Category, Client, DayOverride, Master, MasterService, Review, Service,
                     Setting, WorkRule)
from .services import conf as confmod
from .services.slots import work_intervals
from .timeutil import now, today

CATS = [
    ("Маникюр", "hand", [
        ("Маникюр без покрытия", "Обработка кутикулы, форма, полировка. Аппаратная или комбинированная техника.", 60, 900, False),
        ("Маникюр с покрытием гель-лак", "Маникюр, выравнивание, однотонное покрытие. Держится 3-4 недели.", 105, 2000, False),
        ("Наращивание ногтей", "Гель, любая длина и форма. Дизайн оплачивается отдельно.", 150, 3000, True),
        ("Снятие покрытия", "Аккуратное снятие гель-лака без маникюра.", 20, 300, False),
    ]),
    ("Педикюр", "footprints", [
        ("Педикюр с покрытием", "Обработка стоп и пальцев, покрытие гель-лак.", 105, 2500, False),
        ("SMART-педикюр", "Обработка дисками, без покрытия. Подходит для регулярного ухода.", 75, 1800, False),
    ]),
    ("Брови и ресницы", "eye", [
        ("Коррекция и окрашивание бровей", "Подбор формы, коррекция воском или пинцетом, окрашивание.", 45, 1100, False),
        ("Ламинирование бровей", "Укладка, питание и окрашивание. Эффект до 6 недель.", 60, 1700, False),
        ("Ламинирование ресниц", "Изгиб, окрашивание и уход. Без наращивания.", 75, 2000, False),
        ("Наращивание ресниц, классика", "Одна искусственная ресница на одну свою. Натуральный эффект.", 120, 2500, False),
    ]),
    ("Волосы", "scissors", [
        ("Женская стрижка", "Мытьё, стрижка, укладка феном.", 60, 1500, False),
        ("Мужская стрижка", "Машинка и ножницы, мытьё, укладка.", 45, 900, False),
        ("Окрашивание в один тон", "Профессиональные красители, цена зависит от длины волос.", 150, 3500, True),
        ("Укладка", "Локоны, объём или гладкая укладка на любую длину.", 45, 1200, False),
    ]),
    ("Уход за лицом", "sparkles", [
        ("Комбинированная чистка лица", "Ультразвуковая и механическая чистка, маска по типу кожи.", 75, 2800, False),
        ("Массаж лица", "Скульптурный массаж: тонус, лимфодренаж, лифтинг-эффект.", 45, 1500, False),
    ]),
]

# имя, должность, о себе, цвет, стаж, услуги (по названию), наценка %, график {день: (с, до, перерыв с, по)}
MASTERS = [
    ("Анна Смирнова", "Топ-мастер маникюра и педикюра",
     "8 лет в профессии, преподаёт на курсах. Идеальные блики и стойкость покрытия до 4 недель.",
     "#a78bfa", 8, ["Маникюр без покрытия", "Маникюр с покрытием гель-лак", "Наращивание ногтей", "Снятие покрытия",
                    "Педикюр с покрытием", "SMART-педикюр"], 20,
     {0: ("10:00", "19:00", "14:00", "15:00"), 1: ("10:00", "19:00", "14:00", "15:00"),
      2: ("10:00", "19:00", "14:00", "15:00"), 3: ("10:00", "19:00", "14:00", "15:00"),
      4: ("10:00", "19:00", "14:00", "15:00")}),
    ("Екатерина Волкова", "Мастер маникюра",
     "Нежные дизайны, френч и втирка. Работает быстро и аккуратно.",
     "#f472b6", 3, ["Маникюр без покрытия", "Маникюр с покрытием гель-лак", "Снятие покрытия",
                    "Педикюр с покрытием", "SMART-педикюр"], 0,
     {2: ("11:00", "21:00", "", ""), 3: ("11:00", "21:00", "", ""), 4: ("11:00", "21:00", "", ""),
      5: ("10:00", "20:00", "", ""), 6: ("10:00", "20:00", "", "")}),
    ("Ольга Морозова", "Бровист и лэшмейкер",
     "Подбирает форму бровей по типу лица. Ламинирование и наращивание без утяжеления.",
     "#fb923c", 5, ["Коррекция и окрашивание бровей", "Ламинирование бровей", "Ламинирование ресниц",
                    "Наращивание ресниц, классика"], 0,
     {0: ("10:00", "20:00", "", ""), 1: ("10:00", "20:00", "", ""), 3: ("10:00", "20:00", "", ""),
      4: ("10:00", "20:00", "", ""), 5: ("10:00", "18:00", "", "")}),
    ("Дарья Кузнецова", "Парикмахер-стилист",
     "Стрижки любой сложности и окрашивание в один тон. Подскажет уход для ваших волос.",
     "#38bdf8", 6, ["Женская стрижка", "Мужская стрижка", "Окрашивание в один тон", "Укладка"], 0,
     {1: ("10:00", "20:00", "15:00", "15:30"), 2: ("10:00", "20:00", "15:00", "15:30"),
      3: ("10:00", "20:00", "15:00", "15:30"), 4: ("10:00", "20:00", "15:00", "15:30"),
      5: ("10:00", "18:00", "", "")}),
    ("Марина Лебедева", "Косметолог-эстетист",
     "Медицинское образование, 10 лет практики. Чистки, массаж и домашний уход.",
     "#34d399", 10, ["Комбинированная чистка лица", "Массаж лица", "Коррекция и окрашивание бровей"], 0,
     {0: ("10:00", "18:00", "", ""), 2: ("10:00", "18:00", "", ""), 4: ("10:00", "18:00", "", ""),
      5: ("10:00", "17:00", "", "")}),
]

F_NAMES = ["Анастасия", "Мария", "Дарья", "Елена", "Ольга", "Наталья", "Ирина", "Светлана", "Юлия", "Татьяна",
           "Ксения", "Алина", "Виктория", "Полина", "Екатерина", "Марина", "Валерия", "Кристина", "Софья", "Вера",
           "Людмила", "Алёна", "Яна", "Диана", "Галина"]
F_LAST = ["Иванова", "Петрова", "Соколова", "Попова", "Лебедева", "Новикова", "Козлова", "Морозова", "Волкова",
          "Сорокина", "Белова", "Орлова", "Медведева", "Комарова", "Захарова", "Павлова", "Голубева", "Виноградова",
          "Богданова", "Воробьёва", "Фёдорова", "Михайлова", "Беляева", "Тарасова", "Жукова"]
M_NAMES = ["Алексей", "Дмитрий", "Сергей", "Андрей", "Максим", "Иван", "Артём", "Никита"]
M_LAST = ["Иванов", "Смирнов", "Кузнецов", "Попов", "Васильев", "Соколов", "Новиков", "Морозов"]
COMMENTS = ["", "", "", "", "", "Хочу нюдовый оттенок", "Можно чуть пораньше, если освободится",
            "Аллергия на акрил", "Буду с ребёнком", "Френч на все ногти", "Покажу фото дизайна на месте"]
REVIEWS = ["", "", "Всё супер, спасибо!", "Очень довольна, приду ещё", "Аккуратно и быстро",
           "Лучший мастер в городе", "Уютно, вкусный кофе 😊"]


KEEP_ON_RESET = ("tg_bot_token", "tg_admin_chat_ids", "mini_app_url")


async def reset() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)
    confmod.invalidate()


async def seed(s, force: bool = False) -> bool:  # noqa: ANN001
    if not force and (await s.execute(select(Master.id).limit(1))).first():
        return False
    if force:
        models_ = (Review, BotMessage, Booking, DayOverride, WorkRule, MasterService, Master, Service, Category, Client)
        if s.bind.dialect.name == "postgresql":
            # TRUNCATE ... RESTART IDENTITY: после сброса номера снова с 1, как на SQLite
            names = ", ".join(m.__tablename__ for m in models_)
            await s.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))
        else:
            for model in models_:
                await s.execute(delete(model))
        # подключение бота переживает сброс демо-данных: токен и чаты админов не трогаем
        await s.execute(delete(Setting).where(Setting.key.not_in(KEEP_ON_RESET)))
        await s.commit()
        confmod.invalidate()
    rnd = random.Random(7)

    svc_by_name: dict[str, Service] = {}
    for ci, (cname, icon, items) in enumerate(CATS):
        cat = Category(name=cname, icon=icon, sort=ci)
        s.add(cat)
        await s.flush()
        for si, (name, desc, dur, price, pfrom) in enumerate(items):
            svc = Service(category_id=cat.id, name=name, description=desc, duration=dur, price=price,
                          price_from=pfrom, sort=si)
            s.add(svc)
            svc_by_name[name] = svc
    await s.flush()

    masters: list[tuple[Master, list[tuple[Service, int, int]], dict]] = []
    for mi, (name, title, bio, color, exp, snames, markup, sched) in enumerate(MASTERS):
        m = Master(name=name, title=title, bio=bio, color=color, experience=exp, sort=mi,
                   photo=f"/media/master{mi + 1}.jpg")
        s.add(m)
        await s.flush()
        offs = []
        for sn in snames:
            svc = svc_by_name[sn]
            price = round(svc.price * (1 + markup / 100) / 100) * 100 if markup else None
            s.add(MasterService(master_id=m.id, service_id=svc.id, price=price))
            offs.append((svc, price or svc.price, svc.duration))
        for wd, (a, b, bs, be) in sched.items():
            s.add(WorkRule(master_id=m.id, weekday=wd, start=a, end=b, break_start=bs, break_end=be))
        masters.append((m, offs, sched))
    await s.flush()

    # отпуск у одного мастера на следующей неделе - видно, как работают исключения
    t0 = today()
    vac_start = t0 + timedelta(days=(7 - t0.weekday()) + 3)
    for i in range(2):
        s.add(DayOverride(master_id=masters[2][0].id, day=vac_start + timedelta(days=i), off=True, note="Отпуск"))
    s.add(DayOverride(master_id=masters[1][0].id, day=t0 + timedelta(days=5), off=False, start="12:00", end="18:00",
                      note="Сокращённый день"))
    await s.flush()
    overrides = {(o.master_id, o.day): o for o in (await s.execute(select(DayOverride))).scalars()}

    clients: list[Client] = []
    used = set()
    for i in range(78):
        male = i % 9 == 8
        while True:
            fn = rnd.choice(M_NAMES if male else F_NAMES)
            ln = rnd.choice(M_LAST if male else F_LAST)
            if (fn, ln) not in used:
                used.add((fn, ln))
                break
        phone = f"+7 9{rnd.randint(0, 99):02d} {rnd.randint(100, 999)}-{rnd.randint(10, 99)}-{rnd.randint(10, 99)}"
        c = Client(first_name=fn, last_name=ln, phone=phone,
                   username=(f"{fn[:3]}_{rnd.randint(10, 99)}" if rnd.random() < .3 else ""),
                   created_at=now() - timedelta(days=rnd.randint(66, 400)))
        c.username = "".join(ch for ch in c.username if ch.isascii())
        clients.append(c)
        s.add(c)
    await s.flush()
    male_ids = [c for i, c in enumerate(clients) if i % 9 == 8]
    female = [c for i, c in enumerate(clients) if i % 9 != 8]
    regulars = female[:22]   # постоянные клиенты ходят чаще

    t_now = now()

    class _R:  # недельное правило без ORM
        def __init__(self, a, b, bs, be):  # noqa: ANN001
            self.start, self.end, self.break_start, self.break_end = a, b, bs, be

    for day_off in range(-65, 15):
        d = t0 + timedelta(days=day_off)
        for m, offs, sched in masters:
            r = sched.get(d.weekday())
            work = work_intervals(d, _R(*r) if r else None, overrides.get((m.id, d)))
            if not work:
                continue
            if day_off < 0:
                fill = rnd.uniform(.6, .88) - (.12 if day_off < -30 else 0)  # рост: онлайн-запись запущена ~месяц назад
            elif day_off == 0:
                fill = .75
            else:
                fill = max(.12, .7 - day_off * .045) + rnd.uniform(-.08, .08)
            for ws, we in work:
                t = ws
                while t < we:
                    svc, price, dur = rnd.choices(offs, weights=[3 if o[0].duration <= 75 else 2 for o in offs])[0]
                    end = t + timedelta(minutes=dur)
                    if end > we:
                        break
                    if rnd.random() > fill:
                        t += timedelta(minutes=rnd.choice([15, 30, 45, 60]))
                        continue
                    if svc.name == "Мужская стрижка":
                        c = rnd.choice(male_ids)
                    else:
                        c = rnd.choice(regulars) if rnd.random() < .45 else rnd.choice(female)
                    if end <= t_now - timedelta(minutes=15):
                        roll = rnd.random()
                        status = "done" if roll < .88 else ("no_show" if roll < .92 else "cancelled")
                    elif t <= t_now:
                        status = "confirmed"
                    else:
                        status = "cancelled" if rnd.random() < .04 else "confirmed"
                    created = t - timedelta(hours=rnd.randint(5, 240))
                    if created > t_now - timedelta(minutes=20):
                        created = t_now - timedelta(minutes=rnd.randint(20, 60 * 24 * 7))
                    b = Booking(client_id=c.id, master_id=m.id, service_id=svc.id, start=t, end=end, price=price,
                                status=status, comment=rnd.choice(COMMENTS),
                                source="admin" if rnd.random() < (.5 if day_off < -30 else .18) else "miniapp", created_at=created,
                                cancelled_by=("client" if rnd.random() < .8 else "salon") if status == "cancelled" else "",
                                reminded=[24, 2] if t <= t_now + timedelta(hours=2) and status != "cancelled" else
                                ([24] if t <= t_now + timedelta(hours=24) else []),
                                client_confirmed=t <= t_now + timedelta(hours=24) and rnd.random() < .6,
                                review_asked=status == "done" and end <= t_now - timedelta(hours=2))
                    s.add(b)
                    if status == "done" and b.review_asked and rnd.random() < .55:
                        await s.flush()
                        rating = rnd.choices([5, 4, 3, 2], weights=[78, 16, 4, 2])[0]
                        s.add(Review(booking_id=b.id, rating=rating, text=rnd.choice(REVIEWS) if rating >= 4 else
                                     "Пришлось подождать 15 минут", created_at=end + timedelta(hours=3)))
                    t = end
    await s.commit()
    return True
