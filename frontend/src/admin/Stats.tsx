import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../lib/api";
import { rub, shortDate } from "../lib/format";
import { Card, Kpi, MAvatar, PageHead, Skeleton } from "./ui";

type Sum = { bookings: number; visits: number; revenue: number; avg_check: number; cancelled: number; no_show: number; cancel_rate: number; no_show_rate: number; miniapp_share: number; clients: number };
type S = {
  from: string; to: string; summary: Sum; prev: Sum;
  by_day: { date: string; bookings: number; revenue: number; cancelled: number }[];
  masters: { id: number; name: string; color: string; photo: string; visits: number; revenue: number; load: number; rating: number | null; reviews: number }[];
  services: { id: number; name: string; visits: number; revenue: number }[];
  heatmap: { days: string[]; hours: number[]; values: number[][] };
  rating: { avg: number | null; count: number; dist: number[] };
};

const delta = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : null);

export default function Stats() {
  const [days, setDays] = useState(30);
  const [s, setS] = useState<S | null>(null);
  useEffect(() => { setS(null); api<S>(`/api/admin/stats?days=${days}`).then(setS); }, [days]);

  const maxHeat = s ? Math.max(1, ...s.heatmap.values.flat()) : 1;
  const maxSvc = s ? Math.max(1, ...s.services.map((x) => x.revenue)) : 1;

  return (
    <div>
      <PageHead title="Статистика" sub={s ? `${shortDate(s.from)} - ${shortDate(s.to)}, сравнение с предыдущим периодом` : "…"}>
        <div className="flex rounded-xl border border-line bg-white p-1">
          {[7, 30, 90].map((d) => (
            <button key={d} onClick={() => setDays(d)} className={`rounded-lg px-3 py-1.5 text-[13.5px] font-semibold ${days === d ? "bg-ink text-white" : "text-muted hover:text-ink"}`}>{d} дней</button>
          ))}
        </div>
      </PageHead>
      {!s ? <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={120} />)}</div> : (
        <>
          <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Выручка" value={rub(s.summary.revenue)} delta={delta(s.summary.revenue, s.prev.revenue)} sub={`${s.summary.visits} визитов`} />
            <Kpi label="Средний чек" value={rub(s.summary.avg_check)} delta={delta(s.summary.avg_check, s.prev.avg_check)} />
            <Kpi label="Отмены и неявки" value={`${(s.summary.cancel_rate + s.summary.no_show_rate).toFixed(1).replace(".", ",")}%`}
              sub={`${s.summary.cancelled} отмен · ${s.summary.no_show} неявок`} />
            <Kpi label="Онлайн-записи" value={`${s.summary.miniapp_share}%`} sub={`через Mini App · ${s.summary.clients} клиентов`} />
          </div>

          <Card className="mt-4">
            <h2 className="mb-4 text-[16px] font-extrabold">Выручка по дням</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={s.by_day} margin={{ left: 0, right: 0, top: 4 }}>
                  <CartesianGrid vertical={false} stroke="#eef0f4" />
                  <XAxis dataKey="date" tickFormatter={(d: string) => shortDate(d)} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} minTickGap={18} />
                  <YAxis tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}к` : String(v))} tick={{ fontSize: 11, fill: "#64748b" }} axisLine={false} tickLine={false} width={40} />
                  <Tooltip cursor={{ fill: "#f0eeff" }} formatter={(v) => [rub(Number(v)), "Выручка"]} labelFormatter={(l) => shortDate(String(l))}
                    contentStyle={{ borderRadius: 12, border: "1px solid #e7e9f0", fontSize: 13 }} />
                  <Bar dataKey="revenue" fill="#6d5efc" radius={[6, 6, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <Card>
              <h2 className="mb-3 text-[16px] font-extrabold">Мастера</h2>
              <div className="space-y-3">
                {s.masters.map((m) => (
                  <div key={m.id} className="flex items-center gap-3">
                    <MAvatar name={m.name} photo={m.photo} color={m.color} size={38} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-[14px] font-bold">{m.name}</p>
                        <p className="text-[14px] font-extrabold tnum">{rub(m.revenue)}</p>
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-canvas">
                          <div className="h-full rounded-full" style={{ width: `${Math.min(100, m.load)}%`, background: m.color }} />
                        </div>
                        <span className="w-40 shrink-0 text-right text-[12px] text-muted">загрузка {m.load}%{m.rating ? ` · ★${m.rating.toFixed(1).replace(".", ",")}` : ""}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <Card>
              <h2 className="mb-3 text-[16px] font-extrabold">Популярные услуги</h2>
              <div className="space-y-2.5">
                {s.services.map((x) => (
                  <div key={x.id}>
                    <div className="flex justify-between text-[13.5px]"><span className="truncate font-semibold">{x.name}</span><span className="shrink-0 font-bold tnum">{rub(x.revenue)}</span></div>
                    <div className="mt-1 flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-canvas"><div className="brand-grad h-full rounded-full" style={{ width: `${(x.revenue / maxSvc) * 100}%` }} /></div>
                      <span className="w-16 text-right text-[12px] text-muted">{x.visits} виз.</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
            <Card>
              <h2 className="text-[16px] font-extrabold">Когда записываются</h2>
              <p className="mb-3 text-[12.5px] text-muted">Число визитов по дням недели и часам начала. Подскажет, когда нужен ещё один мастер</p>
              <div className="scroll-thin overflow-x-auto">
                <table className="border-separate border-spacing-1 text-[11px]">
                  <thead><tr><th />{s.heatmap.hours.map((h) => <th key={h} className="w-9 font-semibold text-muted">{h}</th>)}</tr></thead>
                  <tbody>
                    {s.heatmap.days.map((d, i) => (
                      <tr key={d}>
                        <td className="pr-1 font-bold uppercase text-muted">{d}</td>
                        {s.heatmap.values[i].map((v, j) => (
                          <td key={j} title={`${d}, ${s.heatmap.hours[j]}:00 - ${v}`} className="h-8 w-9 rounded-md text-center font-semibold"
                            style={{ background: v ? `rgba(109,94,252,${0.12 + (v / maxHeat) * 0.85})` : "#f5f6fa", color: v / maxHeat > 0.5 ? "#fff" : "#475569" }}>
                            {v || ""}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card>
              <h2 className="text-[16px] font-extrabold">Оценки клиентов</h2>
              <div className="mt-2 flex items-end gap-2">
                <span className="text-[44px] font-extrabold leading-none tracking-tight">{s.rating.avg ? s.rating.avg.toFixed(2).replace(".", ",") : "—"}</span>
                <span className="mb-1 text-[13px] text-muted">из 5 · {s.rating.count} оценок</span>
              </div>
              <div className="mt-4 space-y-1.5">
                {[5, 4, 3, 2, 1].map((n) => {
                  const c = s.rating.dist[n - 1];
                  return (
                    <div key={n} className="flex items-center gap-2 text-[13px]">
                      <span className="w-8 font-semibold">{n} ★</span>
                      <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-amber-400" style={{ width: `${s.rating.count ? (c / s.rating.count) * 100 : 0}%` }} /></div>
                      <span className="w-8 text-right text-muted tnum">{c}</span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 text-[12.5px] text-muted">Бот просит оценку через 2 часа после визита. Оценки 1-3 сразу приходят администратору.</p>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
