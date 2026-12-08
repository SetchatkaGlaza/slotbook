import { ArrowRight, Bot, CalendarCheck, Clock, Gauge, Smartphone, Wallet } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { ago, hm, parse, rub, WD } from "../lib/format";
import type { ABooking } from "../lib/types";
import BookingDrawer from "./BookingDrawer";
import { Card, Kpi, MAvatar, PageHead, Skeleton, StatusPill } from "./ui";

type Dash = {
  now: string; salon_name: string; pending: number;
  today: { bookings: number; revenue: number; done: number; load: number; new_online: number };
  week: { date: string; bookings: number; load: number; revenue: number }[];
  next: ABooking[]; recent: ABooking[];
  bot: { enabled: boolean; username: string; error: string; polling: boolean };
};

export default function Dashboard() {
  const [d, setD] = useState<Dash | null>(null);
  const [masters, setMasters] = useState<{ id: number; name: string }[]>([]);
  const [open, setOpen] = useState<ABooking | null>(null);
  const load = useCallback(() => api<Dash>("/api/admin/dashboard").then(setD), []);
  useEffect(() => {
    load();
    api<{ masters: { id: number; name: string; active: boolean }[] }>("/api/admin/masters").then((r) => setMasters(r.masters.filter((m) => m.active)));
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);

  if (!d) return <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={120} />)}</div>;
  const hour = Number(d.now.slice(11, 13));
  const hello = hour < 6 ? "Доброй ночи" : hour < 12 ? "Доброе утро" : hour < 18 ? "Добрый день" : "Добрый вечер";

  return (
    <div>
      <PageHead title={`${hello}!`} sub={`${d.salon_name} · сегодня ${d.today.bookings} записей`}>
        <Link to="/admin/calendar" className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-[14px] font-semibold text-white hover:bg-ink-2">
          Календарь на сегодня <ArrowRight size={16} />
        </Link>
      </PageHead>

      {d.pending > 0 && (
        <Link to="/admin/bookings?status=pending" className="mb-4 flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[14px] font-semibold text-amber-800">
          <Clock size={18} /> {d.pending} записей ждут подтверждения <ArrowRight size={15} className="ml-auto" />
        </Link>
      )}

      <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Записей сегодня" value={d.today.bookings} sub={`${d.today.done} уже пришли`} icon={<CalendarCheck size={18} />} />
        <Kpi label="Выручка по записям" value={rub(d.today.revenue)} sub="на сегодня" icon={<Wallet size={18} />} />
        <Kpi label="Загрузка мастеров" value={`${d.today.load}%`} sub="занято рабочего времени" icon={<Gauge size={18} />} />
        <Kpi label="Онлайн-записи за день" value={d.today.new_online} sub="через Mini App" icon={<Smartphone size={18} />} />
      </div>

      <div className="mt-4 grid gap-4 2xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[16px] font-extrabold">Загрузка на неделю</h2>
            <span className="text-[12.5px] text-muted">доля занятого рабочего времени</span>
          </div>
          <div className="grid grid-cols-7 gap-3">
            {d.week.map((w, i) => {
              const dt = parse(w.date);
              const color = w.load >= 80 ? "#e5484d" : w.load >= 55 ? "#6d5efc" : "#22c55e";
              return (
                <Link key={w.date} to={`/admin/calendar?date=${w.date}`} className="group flex flex-col items-center rounded-2xl p-1.5 hover:bg-canvas">
                  <div className="relative flex h-40 w-full items-end overflow-hidden rounded-xl bg-canvas">
                    <div className="w-full rounded-xl transition-all group-hover:opacity-90" style={{ height: `${Math.max(4, w.load)}%`, background: `linear-gradient(to top, ${color}, ${color}aa)` }} />
                    <span className="absolute inset-x-0 top-2 text-center text-[13px] font-extrabold tnum">{w.load}%</span>
                  </div>
                  <span className={`mt-2 text-[12px] font-bold uppercase ${i === 0 ? "text-brand" : "text-muted"}`}>{i === 0 ? "сегодня" : WD[dt.getDay()]}</span>
                  <span className="text-[12px] text-muted">{w.bookings} зап.</span>
                </Link>
              );
            })}
          </div>
        </Card>

        <Card>
          <h2 className="mb-3 text-[16px] font-extrabold">Telegram-бот</h2>
          <div className="flex items-center gap-3 rounded-2xl bg-canvas p-3">
            <span className={`grid h-10 w-10 place-items-center rounded-xl ${d.bot.enabled && !d.bot.error ? "bg-emerald-100 text-emerald-600" : "bg-amber-100 text-amber-600"}`}><Bot size={20} /></span>
            <div className="min-w-0">
              <p className="text-[14px] font-bold">{d.bot.enabled ? (d.bot.username ? `@${d.bot.username}` : "Токен задан") : "Работает эмулятор"}</p>
              <p className="truncate text-[12.5px] text-muted">{d.bot.error || (d.bot.enabled ? "Уведомления уходят в Telegram" : "Подключите токен, чтобы бот заработал в Telegram")}</p>
            </div>
          </div>
          <h3 className="mb-2 mt-4 text-[14px] font-bold">Новые записи сегодня</h3>
          <div className="space-y-1">
            {d.recent.length === 0 && <p className="text-[13px] text-muted">Пока нет</p>}
            {d.recent.slice(0, 5).map((b) => (
              <button key={b.id} onClick={() => setOpen(b)} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left hover:bg-canvas">
                <span className="text-base">{b.source === "miniapp" ? "📱" : "🖥"}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-semibold">{b.client.name} · {b.service.name}</span>
                  <span className="block text-[12px] text-muted">на {b.start.slice(8, 10)}.{b.start.slice(5, 7)} {hm(b.start)} · {ago(b.created_at, d.now)}</span>
                </span>
                <StatusPill status={b.status} />
              </button>
            ))}
          </div>
        </Card>
      </div>

      <Card className="mt-4" pad={false}>
        <div className="flex items-center justify-between px-5 pb-2 pt-5">
          <h2 className="text-[16px] font-extrabold">Ближайшие визиты</h2>
          <Link to="/admin/calendar" className="text-[13px] font-semibold text-brand">Весь день →</Link>
        </div>
        {d.next.length === 0 && <p className="px-5 pb-5 text-[14px] text-muted">На сегодня больше визитов нет</p>}
        <div className="divide-y divide-line">
          {d.next.map((b) => (
            <button key={b.id} onClick={() => setOpen(b)} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-canvas/60">
              <span className="w-24 shrink-0 text-[15px] font-extrabold tnum">{hm(b.start)}<span className="text-muted">-{hm(b.end)}</span></span>
              <MAvatar name={b.master.name} photo={b.master.photo} color={b.master.color} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-bold">{b.client.name} {b.client_confirmed && <span className="text-emerald-600">✓</span>}</span>
                <span className="block truncate text-[12.5px] text-muted">{b.service.name} · {b.master.name}</span>
              </span>
              <span className="hidden text-[14px] font-bold sm:block">{rub(b.price)}</span>
              <StatusPill status={b.status} />
            </button>
          ))}
        </div>
      </Card>

      {open && <BookingDrawer booking={open} masters={masters} onClose={() => setOpen(null)} onChanged={(nb) => { load(); if (nb) setOpen(nb); }} />}
    </div>
  );
}
