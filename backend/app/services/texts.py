"""Тексты сообщений бота и кнопки. HTML-разметка Telegram."""
from __future__ import annotations

from datetime import datetime
from html import escape

from ..models import Booking, Client
from ..timeutil import human_date, human_dt, human_duration, rub
from . import conf as confmod

Buttons = list[list[dict]]


def _e(s: str) -> str:
    return escape(str(s or ""), quote=False)


def webapp(text: str, conf: dict, route: str = "") -> dict:
    # маршрут передаётся в query: хэш адреса Telegram занимает своими параметрами (tgWebAppData)
    url = confmod.app_url(conf) + (f"?r={route.strip('/')}" if route else "")
    return {"text": text, "web_app": {"url": url}}


def card(b: Booking, conf: dict, address: bool = True) -> str:
    lines = [
        f"💅 {_e(b.service.name)}",
        f"👩 Мастер: {_e(b.master.name)}",
        f"📅 {human_dt(b.start)}",
        f"⏱ {human_duration(int((b.end - b.start).total_seconds() // 60))} · {rub(b.price)}",
    ]
    if address:
        lines.append(f"📍 {_e(conf['salon_address'])}")
    return "\n".join(lines)


def client_line(c: Client) -> str:
    parts = [f"👤 <b>{_e(c.name)}</b>"]
    if c.phone:
        parts.append(_e(c.phone))
    if c.username:
        parts.append("@" + _e(c.username))
    return " · ".join(parts)


# ---------- клиенту ----------

def start(name: str, conf: dict) -> tuple[str, Buttons]:
    text = (f"Здравствуйте, {_e(name)}! 👋\n\n"
            f"Это бот <b>{_e(conf['salon_name'])}</b>. Здесь можно записаться к мастеру за минуту, без звонков:\n"
            "• выбрать услугу, мастера и удобное время;\n"
            "• перенести или отменить запись;\n"
            "• получить напоминание накануне.\n\n"
            "Нажмите «Записаться» 👇")
    return text, [[webapp("💅 Записаться", conf)], [webapp("📋 Мои записи", conf, "my")]]


def help_text(conf: dict) -> str:
    return ("Команды бота:\n"
            "/start - записаться\n/my - мои записи\n/id - узнать свой chat_id\n\n"
            f"📍 {_e(conf['salon_address'])}\n📞 {_e(conf['salon_phone'])}")


def created(b: Booking, conf: dict) -> tuple[str, Buttons]:
    if b.status == "pending":
        head = "🕐 <b>Заявка принята!</b>\nАдминистратор подтвердит запись в ближайшее время.\n\n"
    else:
        head = "✨ <b>Вы записаны!</b>\n\n"
    tail = "\n\nНапомним накануне и за 2 часа до визита." if conf["remind_24"] or conf["remind_2"] else ""
    return head + card(b, conf) + tail, manage_buttons(b, conf)


def manage_buttons(b: Booking, conf: dict) -> Buttons:
    return [[webapp("🔁 Перенести", conf, f"booking/{b.id}"),
             {"text": "❌ Отменить", "callback_data": f"can:{b.id}"}]]


def confirmed(b: Booking, conf: dict) -> tuple[str, Buttons]:
    return "✅ <b>Салон подтвердил запись</b>\n\n" + card(b, conf), manage_buttons(b, conf)


def reminder(b: Booking, conf: dict, hours: int) -> tuple[str, Buttons]:
    if hours >= 24:
        text = (f"⏰ <b>Напоминаем о записи</b>\n{human_date(b.start).capitalize()} в {b.start:%H:%M} "
                f"вас ждёт {_e(b.master.name)}.\n\n{card(b, conf)}\n\nВсё в силе?")
        btns: Buttons = [[{"text": "✅ Приду", "callback_data": f"att:{b.id}"}],
                         [webapp("🔁 Перенести", conf, f"booking/{b.id}"),
                          {"text": "❌ Отменить", "callback_data": f"can:{b.id}"}]]
    else:
        text = (f"⏰ Через 2 часа, в {b.start:%H:%M}, - {_e(b.service.name.lower())} у мастера "
                f"{_e(b.master.name)}.\n📍 {_e(conf['salon_address'])}\n\nЖдём вас! 💜")
        btns = [] if b.client_confirmed else [[{"text": "✅ Приду", "callback_data": f"att:{b.id}"},
                                               {"text": "😔 Не смогу", "callback_data": f"can:{b.id}"}]]
    return text, btns


def ask_cancel(b: Booking) -> tuple[str, Buttons]:
    return (f"Отменить запись на {human_dt(b.start)} ({_e(b.service.name)})?",
            [[{"text": "Да, отменить", "callback_data": f"cy:{b.id}"},
              {"text": "Нет, оставить", "callback_data": f"cn:{b.id}"}]])


def cancelled_client(b: Booking, conf: dict) -> tuple[str, Buttons]:
    if b.cancelled_by == "salon":
        reason = f"\nПричина: {_e(b.cancel_reason)}" if b.cancel_reason else ""
        text = (f"😔 К сожалению, салону пришлось отменить запись на {human_dt(b.start)} "
                f"({_e(b.service.name)}).{reason}\n\nПриносим извинения. Выберите, пожалуйста, другое время:")
    else:
        text = f"Запись на {human_dt(b.start)} отменена. Будем рады видеть вас в другой раз 💜"
    return text, [[webapp("📅 Записаться снова", conf)]]


def moved_client(b: Booking, conf: dict, old: datetime) -> tuple[str, Buttons]:
    return (f"🔁 <b>Запись перенесена</b>\nБыло: <s>{human_dt(old)}</s>\nСтало: <b>{human_dt(b.start)}</b>\n\n"
            + card(b, conf), manage_buttons(b, conf))


def review(b: Booking) -> tuple[str, Buttons]:
    return (f"Как вам визит? 🙏\n💅 {_e(b.service.name)} · {_e(b.master.name)}\n\nОцените, пожалуйста, - это займёт секунду.",
            [[{"text": "⭐" * n, "callback_data": f"rate:{b.id}:{n}"} for n in (1, 2, 3)],
             [{"text": "⭐" * n, "callback_data": f"rate:{b.id}:{n}"} for n in (4, 5)]])


def thanks_review(n: int, conf: dict) -> tuple[str, Buttons]:
    if n >= 4:
        text = f"Спасибо за оценку {'⭐' * n}! Будем рады видеть вас снова 💜"
    else:
        text = (f"Спасибо за честную оценку {'⭐' * n}. Администратор свяжется с вами и разберётся, "
                "что пошло не так.")
    return text, [[webapp("📅 Записаться снова", conf)]]


def my_list(items: list[Booking], conf: dict) -> tuple[str, Buttons]:
    if not items:
        return "У вас пока нет предстоящих записей.", [[webapp("💅 Записаться", conf)]]
    parts = ["📋 <b>Ваши записи</b>"]
    btns: Buttons = []
    for b in items:
        st = " (ждёт подтверждения)" if b.status == "pending" else ""
        parts.append(f"\n<b>{human_dt(b.start)}</b>{st}\n{_e(b.service.name)} · {_e(b.master.name)}")
        btns.append([webapp(f"🔁 {b.start:%d.%m %H:%M}", conf, f"booking/{b.id}"),
                     {"text": "❌ Отменить", "callback_data": f"can:{b.id}"}])
    return "\n".join(parts), btns


# ---------- администратору ----------

def admin_created(b: Booking, conf: dict) -> tuple[str, Buttons]:
    head = "🆕 <b>Новая запись</b>" if b.status != "pending" else "🕐 <b>Заявка ждёт подтверждения</b>"
    src = {"miniapp": "Mini App", "admin": "админка"}.get(b.source, b.source)
    text = (f"{head} #{b.id}\n\n{client_line(b.client)}\n{card(b, conf, address=False)}"
            + (f"\n💬 {_e(b.comment)}" if b.comment else "") + f"\n\nИсточник: {src}")
    if b.status == "pending":
        btns: Buttons = [[{"text": "✅ Подтвердить", "callback_data": f"acf:{b.id}"},
                          {"text": "❌ Отклонить", "callback_data": f"aca:{b.id}"}]]
    else:
        btns = [[{"text": "❌ Отменить запись", "callback_data": f"aca:{b.id}"}]]
    return text, btns + admin_link()


def admin_link() -> Buttons:
    url = confmod.admin_url()
    return [[{"text": "🗓 Открыть календарь", "url": url}]] if confmod.is_https(url) else []


def admin_cancelled(b: Booking) -> str:
    who = "Клиент отменил" if b.cancelled_by == "client" else "Отменена запись"
    reason = f"\nПричина: {_e(b.cancel_reason)}" if b.cancel_reason else ""
    return (f"❌ <b>{who}</b> #{b.id}\n\n{client_line(b.client)}\n💅 {_e(b.service.name)} · {_e(b.master.name)}\n"
            f"📅 <s>{human_dt(b.start)}</s>{reason}\n\nОкно снова свободно для записи.")


def admin_moved(b: Booking, old: datetime) -> str:
    return (f"🔁 <b>Перенос записи</b> #{b.id}\n\n{client_line(b.client)}\n💅 {_e(b.service.name)} · "
            f"{_e(b.master.name)}\nБыло: <s>{human_dt(old)}</s>\nСтало: <b>{human_dt(b.start)}</b>")


def admin_attend(b: Booking) -> str:
    return f"✅ {_e(b.client.name)} подтвердил(а) визит: {human_dt(b.start)}, {_e(b.service.name)} · {_e(b.master.name)}"


def admin_low_rating(b: Booking, n: int) -> str:
    return (f"⚠️ <b>Низкая оценка {'⭐' * n}</b>\n\n{client_line(b.client)}\n💅 {_e(b.service.name)} · "
            f"{_e(b.master.name)}, {human_dt(b.start)}\nСтоит перезвонить клиенту.")


def master_new(b: Booking) -> str:
    return (f"🆕 К вам запись: <b>{human_dt(b.start)}</b>\n💅 {_e(b.service.name)}\n"
            f"👤 {_e(b.client.name)}" + (f", {_e(b.client.phone)}" if b.client.phone else "")
            + (f"\n💬 {_e(b.comment)}" if b.comment else ""))


def master_cancelled(b: Booking) -> str:
    return f"❌ Отмена: {human_dt(b.start)}, {_e(b.service.name)}, {_e(b.client.name)}"


def master_moved(b: Booking, old: datetime) -> str:
    return (f"🔁 Перенос: {_e(b.client.name)}, {_e(b.service.name)}\n"
            f"<s>{human_dt(old)}</s> → <b>{human_dt(b.start)}</b>")
