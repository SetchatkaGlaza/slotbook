import { describe, expect, it } from "vitest";
import { ago, duration, humanDate, humanDT, initials, iso, parse, plural, rub, tgHtml } from "./format";

describe("даты", () => {
  it("parse и iso понимают время салона без часового пояса", () => {
    const d = parse("2026-12-10T14:30");
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([2026, 11, 10, 14, 30]);
    expect(iso(parse("2026-01-05"))).toBe("2026-01-05");
  });

  it("сегодня и завтра считаются от даты сервера, а не от часов браузера", () => {
    expect(humanDate("2026-12-08", "2026-12-08")).toBe("сегодня");
    expect(humanDate("2026-12-09T10:00", "2026-12-08")).toBe("завтра");
    expect(humanDate("2026-12-11", "2026-12-08")).toBe("11 декабря, пт");
    expect(humanDT("2026-12-09T18:45", "2026-12-08")).toBe("завтра, 18:45");
  });

  it("ago относительно серверного времени", () => {
    const now = "2026-12-08T12:00";
    expect(ago("2026-12-08T12:00", now)).toBe("только что");
    expect(ago("2026-12-08T11:35", now)).toBe("25 мин назад");
    expect(ago("2026-12-08 09:10", now)).toBe("2 ч назад");
    expect(ago("2026-12-05T09:10", now)).toBe("5 дек");
  });
});

describe("числа и слова", () => {
  it("rub ставит пробелы между разрядами", () => {
    expect(rub(875500).replace(/\s/g, " ")).toBe("875 500 ₽");
    expect(rub(900)).toBe("900 ₽");
  });

  it("plural", () => {
    const f = (n: number) => plural(n, "запись", "записи", "записей");
    expect([1, 2, 5, 11, 21, 22, 25, 111].map(f)).toEqual(
      ["запись", "записи", "записей", "записей", "запись", "записи", "записей", "записей"]);
  });

  it("duration", () => {
    expect(duration(60)).toBe("1 ч");
    expect(duration(105)).toBe("1 ч 45 мин");
    expect(duration(30)).toBe("30 мин");
  });

  it("initials", () => {
    expect(initials("Анна Смирнова")).toBe("АС");
    expect(initials("  ольга  ")).toBe("О");
  });
});

describe("tgHtml: разметка Telegram в эмуляторе", () => {
  it("оставляет разрешённые теги и переносы строк", () => {
    expect(tgHtml("<b>Вы записаны!</b>\n<i>завтра</i>")).toBe("<b>Вы записаны!</b><br><i>завтра</i>");
    expect(tgHtml('<a href="https://salon.test/admin">Открыть</a>')).toBe('<a href="https://salon.test/admin">Открыть</a>');
  });

  it("экранирует всё остальное", () => {
    expect(tgHtml("<script>alert(1)</script>")).not.toContain("<script>");
    expect(tgHtml('<img src=x onerror="alert(1)">')).not.toContain("<img");
    expect(tgHtml('<a href="javascript:alert(1)">x</a>')).not.toContain('<a href="javascript');
    expect(tgHtml("Tom & Jerry")).toBe("Tom &amp; Jerry");
  });
});
