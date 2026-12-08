"""Время салона. В базе - местное время без часового пояса, расчёты ведутся в нём же.

Для тестов и кнопки «перемотать время» в демо есть сдвиг часов (set_offset)."""
from __future__ import annotations

from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from .config import settings

_offset = timedelta(0)
_frozen: datetime | None = None

WEEKDAYS = ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"]
WD_SHORT = ["пн", "вт", "ср", "чт", "пт", "сб", "вс"]
MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября",
          "октября", "ноября", "декабря"]


def tz() -> ZoneInfo:
    return ZoneInfo(settings.timezone)


def now() -> datetime:
    if _frozen is not None:
        return _frozen + _offset
    return (datetime.now(tz()) + _offset).replace(tzinfo=None, microsecond=0)


def today() -> date:
    return now().date()


def freeze(at: datetime | None) -> None:
    """Только для тестов: остановить часы в заданном моменте."""
    global _frozen, _offset
    _frozen, _offset = at, timedelta(0)


def shift(delta: timedelta) -> None:
    global _offset
    _offset += delta


def reset_shift() -> None:
    global _offset
    _offset = timedelta(0)


def get_shift() -> timedelta:
    return _offset


def hm(s: str) -> time:
    h, m = s.split(":")
    return time(int(h), int(m))


def at(d: date, s: str) -> datetime:
    return datetime.combine(d, hm(s))


def human_date(d: date | datetime, with_weekday: bool = True) -> str:
    if isinstance(d, datetime):
        d = d.date()
    t = today()
    base = f"{d.day} {MONTHS[d.month - 1]}"
    if d == t:
        prefix = "сегодня, "
    elif d == t + timedelta(days=1):
        prefix = "завтра, "
    else:
        prefix = ""
    wd = f", {WD_SHORT[d.weekday()]}" if with_weekday and not prefix else ""
    return f"{prefix}{base}{wd}"


def human_dt(dt: datetime) -> str:
    return f"{human_date(dt)} в {dt:%H:%M}"


def plural(n: int, one: str, few: str, many: str) -> str:
    n = abs(n) % 100
    if 11 <= n <= 19:
        return many
    n %= 10
    if n == 1:
        return one
    if 2 <= n <= 4:
        return few
    return many


def human_duration(minutes: int) -> str:
    h, m = divmod(minutes, 60)
    parts = []
    if h:
        parts.append(f"{h} ч")
    if m:
        parts.append(f"{m} мин")
    return " ".join(parts) or "0 мин"


def rub(v: int) -> str:
    return f"{v:,}".replace(",", " ") + " ₽"
