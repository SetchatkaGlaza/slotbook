export const MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
export const MONTHS_NOM = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"];
export const WD = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
export const WD_FULL = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
export const WD_MON = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

export const rub = (v: number) => `${Math.round(v).toLocaleString("ru-RU").replace(/,/g, " ")} ₽`;
export const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-10" или "2026-12-10T14:30" в Date (местное время салона = время браузера для отображения). */
export function parse(s: string): Date {
  const [d, t = "00:00"] = s.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = t.split(":").map(Number);
  return new Date(y, m - 1, day, hh, mm);
}
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = (s: string) => s.slice(11, 16);

export function plural(n: number, one: string, few: string, many: string) {
  const a = Math.abs(n) % 100;
  if (a >= 11 && a <= 19) return many;
  const b = a % 10;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

export function duration(min: number) {
  const h = Math.floor(min / 60), m = min % 60;
  return [h ? `${h} ч` : "", m ? `${m} мин` : ""].filter(Boolean).join(" ") || "0 мин";
}

/** «сегодня», «завтра» или «12 декабря, пт». today - дата салона из API. */
export function humanDate(s: string, today?: string) {
  const d = parse(s);
  const t = today ? parse(today) : new Date();
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() -
    new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) / 86400000);
  if (diff === 0) return "сегодня";
  if (diff === 1) return "завтра";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${WD[d.getDay()]}`;
}
export const humanDT = (s: string, today?: string) => `${humanDate(s, today)}, ${hm(s)}`;
export const shortDate = (s: string) => { const d = parse(s); return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`; };

export function ago(s: string, nowStr?: string) {
  const d = parse(s.replace(" ", "T").slice(0, 16));
  const base = nowStr ? parse(nowStr.slice(0, 16)).getTime() : Date.now();
  const m = Math.round((base - d.getTime()) / 60000);
  if (m < 1) return "только что";
  if (m < 60) return `${m} мин назад`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} ч назад`;
  return shortDate(s);
}

export const STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "Ждёт подтверждения", cls: "bg-amber-50 text-amber-700 ring-amber-200" },
  confirmed: { label: "Подтверждена", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  done: { label: "Визит состоялся", cls: "bg-slate-100 text-slate-600 ring-slate-200" },
  no_show: { label: "Не пришёл", cls: "bg-rose-50 text-rose-700 ring-rose-200" },
  cancelled: { label: "Отменена", cls: "bg-slate-50 text-slate-400 ring-slate-200 line-through" },
};

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join("").toUpperCase();
}

/** Простейшее превращение HTML-разметки Telegram в безопасный HTML для эмулятора. */
export function tgHtml(src: string) {
  const esc = src.replace(/&(?!(amp|lt|gt|quot);)/g, "&amp;");
  return esc
    .replace(/<(?!\/?(b|i|s|u|code|a)( href="https?:\/\/[^"<>]*")?>)/g, "&lt;")
    .replace(/\n/g, "<br>");
}
