"""Расчёт свободного времени: чистые функции без базы."""
from __future__ import annotations

from datetime import date, datetime

from app.models import DayOverride, WorkRule
from app.services.slots import ceil_to, free_starts, subtract, work_intervals

D = date(2026, 12, 9)


def t(s: str) -> datetime:
    h, m = map(int, s.split(":"))
    return datetime(D.year, D.month, D.day, h, m)


def hm(xs: list[datetime]) -> list[str]:
    return [x.strftime("%H:%M") for x in xs]


def rule(start="10:00", end="19:00", bs=None, be=None) -> WorkRule:
    return WorkRule(master_id=1, weekday=D.weekday(), start=start, end=end, break_start=bs, break_end=be)


def test_work_intervals_with_break():
    assert work_intervals(D, rule(bs="14:00", be="15:00"), None) == [(t("10:00"), t("14:00")), (t("15:00"), t("19:00"))]


def test_break_outside_shift_is_ignored():
    assert work_intervals(D, rule(bs="20:00", be="21:00"), None) == [(t("10:00"), t("19:00"))]


def test_day_off_override_beats_rule():
    off = DayOverride(master_id=1, day=D, off=True)
    assert work_intervals(D, rule(), off) == []


def test_override_with_custom_hours():
    short = DayOverride(master_id=1, day=D, off=False, start="12:00", end="16:00")
    assert work_intervals(D, rule(bs="14:00", be="15:00"), short) == [(t("12:00"), t("16:00"))]


def test_no_rule_means_not_working():
    assert work_intervals(D, None, None) == []


def test_subtract_splits_and_trims():
    work = [(t("10:00"), t("19:00"))]
    busy = [(t("12:00"), t("13:00")), (t("09:00"), t("10:30")), (t("18:30"), t("20:00"))]
    assert subtract(work, busy) == [(t("10:30"), t("12:00")), (t("13:00"), t("18:30"))]


def test_free_starts_grid_and_end_of_shift():
    starts = free_starts([(t("10:00"), t("12:00"))], [], duration=60, step=30, earliest=t("00:00"))
    assert hm(starts) == ["10:00", "10:30", "11:00"]      # 11:30 + 1 ч уже за концом смены


def test_free_starts_right_after_booking_even_off_grid():
    """Визит закончился в 11:50: окно с 11:50 предлагаем, чтобы у мастера не было дыры."""
    starts = free_starts([(t("10:00"), t("14:00"))], [(t("10:00"), t("11:50"))], duration=60, step=30,
                         earliest=t("00:00"))
    assert hm(starts)[:3] == ["11:50", "12:00", "12:30"]
    assert "10:30" not in hm(starts)


def test_free_starts_do_not_overlap_next_booking():
    starts = free_starts([(t("10:00"), t("14:00"))], [(t("12:00"), t("13:00"))], duration=60, step=15,
                         earliest=t("00:00"))
    assert "11:15" not in hm(starts) and "11:00" in hm(starts) and "13:00" in hm(starts)


def test_buffer_between_clients():
    starts = free_starts([(t("10:00"), t("14:00"))], [(t("10:00"), t("11:00"))], duration=60, step=15,
                         earliest=t("00:00"), buffer=15)
    assert hm(starts)[0] == "11:15"


def test_earliest_cuts_past_times():
    starts = free_starts([(t("10:00"), t("13:00"))], [], duration=60, step=30, earliest=t("11:10"))
    assert hm(starts) == ["11:30", "12:00"]


def test_grid_counts_from_shift_start_after_break():
    work = work_intervals(D, rule(start="10:00", end="18:00", bs="13:00", be="13:40"), None)
    starts = free_starts(work, [], duration=60, step=30, earliest=t("00:00"))
    assert "13:40" in hm(starts) and "14:10" in hm(starts)


def test_ceil_to():
    assert ceil_to(datetime(2026, 1, 1, 10, 1), 5) == datetime(2026, 1, 1, 10, 5)
    assert ceil_to(datetime(2026, 1, 1, 10, 5), 5) == datetime(2026, 1, 1, 10, 5)
    assert ceil_to(datetime(2026, 1, 1, 10, 5, 30), 5) == datetime(2026, 1, 1, 10, 10)
