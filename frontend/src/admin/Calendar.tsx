import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import { hm, iso, MONTHS, pad, parse, WD_FULL } from "../lib/format";
import type { ABooking } from "../lib/types";
import BookingDrawer from "./BookingDrawer";
import NewBooking from "./NewBooking";
import { Btn, Card, MAvatar, Skeleton } from "./ui";

type Col = { id: number; name: string; title: string; photo: string; color: string; work: [string, string][]; note: string; break: [string, string] | null };
type Data = { date: string; now: string; masters: Col[]; bookings: ABooking[] };

const PX = 76; // пикселей на час
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export default function Calendar() {
  const [date, setDate] = useState(() => new URLSearchParams(location.search).get("date") ?? "");
  const [data, setData] = useState<Data | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);
  const [open, setOpen] = useState<ABooking | null>(null);
  const [create, setCreate] = useState<{ master_id?: number; time?: string } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const load = useCallback(() => api<Data>(`/api/admin/calendar?date=${date}`).then((r) => { setData(r); if (!date) setDate(r.date); }), [date]);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  const range = useMemo(() => {
    let a = 9 * 60, b = 21 * 60;
    for (const m of data?.masters ?? []) for (const [s, e] of m.work) { a = Math.min(a, toMin(s)); b = Math.max(b, toMin(e)); }
    for (const x of data?.bookings ?? []) { a = Math.min(a, toMin(hm(x.start))); b = Math.max(b, toMin(hm(x.end))); }
    return [Math.floor(a / 60) * 60, Math.ceil(b / 60) * 60];
  }, [data]);
  const y = (min: number) => ((min - range[0]) / 60) * PX;
  const H = y(range[1]);

  function shift(days: number) {
    if (!date) return;
    const d = parse(date);
    d.setDate(d.getDate() + days);
    setDate(iso(d));
  }

  const d = parse(date || data?.date || iso(new Date()));
  const isToday = data && data.now.slice(0, 10) === date;
  const nowMin = data ? toMin(data.now.slice(11, 16)) : 0;
  const items = (data?.bookings ?? []).filter((b) => showCancelled || b.status !== "cancelled");
  const stats = useMemo(() => {
    const act = (data?.bookings ?? []).filter((b) => b.status !== "cancelled");
    return { n: act.length, sum: act.reduce((a, b) => a + b.price, 0) };
  }, [data]);

  function clickEmpty(e: React.MouseEvent<HTMLDivElement>, mid: number, from: number) {
    const rect = e.currentTarget.getBoundingClientRect();
    const min = from + Math.floor(((e.clientY - rect.top) / PX) * 4) * 15;
    setCreate({ master_id: mid, time: `${pad(Math.floor(min / 60))}:${pad(min % 60)}` });
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-extrabold tracking-tight first-letter:uppercase">{WD_FULL[d.getDay()]}, {d.getDate()} {MONTHS[d.getMonth()]}</h1>
          <p className="text-[14px] text-muted">{data ? `${stats.n} записей · ${stats.sum.toLocaleString("ru-RU")} ₽ по записям` : "…"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-line bg-white">
            <button onClick={() => shift(-1)} className="grid h-10 w-10 place-items-center hover:bg-slate-50"><ChevronLeft size={18} /></button>
            <button onClick={() => data && setDate(data.now.slice(0, 10))} className="h-10 border-x border-line px-3 text-[14px] font-semibold hover:bg-slate-50">Сегодня</button>
            <button onClick={() => shift(1)} className="grid h-10 w-10 place-items-center hover:bg-slate-50"><ChevronRight size={18} /></button>
          </div>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-10 rounded-xl border border-line bg-white px-3 text-[14px] font-semibold" />
          <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-line bg-white px-3 text-[13.5px] font-semibold">
            <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} className="accent-[var(--color-brand)]" /> Отменённые
          </label>
          <Btn kind="primary" onClick={() => setCreate({})}><Plus size={16} /> Новая запись</Btn>
        </div>
      </div>

      {!data ? <Skeleton h={600} /> : (
        <Card pad={false} className="overflow-hidden">
          <div ref={scroller} className="scroll-thin overflow-x-auto">
            <div style={{ minWidth: 64 + data.masters.length * 170 }}>
              <div className="sticky top-0 z-20 flex border-b border-line bg-white">
                <div className="w-16 shrink-0" />
                {data.masters.map((m) => (
                  <div key={m.id} className="flex w-[210px] shrink-0 items-center gap-2.5 border-l border-line px-3 py-3 lg:w-auto lg:min-w-0 lg:flex-1">
                    <MAvatar name={m.name} photo={m.photo} color={m.color} size={36} />
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-bold">{m.name}</p>
                      <p className={`truncate text-[12px] ${m.work.length ? "text-muted" : "font-semibold text-rose-500"}`}>
                        {m.work.length ? `${m.work[0][0]}-${m.work[m.work.length - 1][1]}${m.note ? ` · ${m.note}` : ""}` : m.note || "Выходной"}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="relative flex" style={{ height: H }}>
                <div className="relative w-16 shrink-0">
                  {Array.from({ length: (range[1] - range[0]) / 60 + 1 }).map((_, i) => (
                    <span key={i} className="absolute right-2 -translate-y-1/2 text-[11.5px] font-semibold text-muted tnum" style={{ top: i * PX }}>
                      {i === 0 ? "" : `${pad(range[0] / 60 + i)}:00`}
                    </span>
                  ))}
                </div>
                {data.masters.map((m) => (
                  <div key={m.id} className="hatch relative w-[210px] shrink-0 border-l border-line lg:w-auto lg:min-w-0 lg:flex-1">
                    {m.work.map(([s, e]) => (
                      <div key={s} onClick={(ev) => clickEmpty(ev, m.id, toMin(s))} title="Нажмите, чтобы записать"
                        className="absolute inset-x-0 cursor-copy bg-white hover:bg-brand-soft/30"
                        style={{ top: y(toMin(s)), height: y(toMin(e)) - y(toMin(s)) }} />
                    ))}
                    {Array.from({ length: (range[1] - range[0]) / 60 }).map((_, i) => (
                      <div key={i} className="pointer-events-none absolute inset-x-0 border-t border-line/80" style={{ top: i * PX }}>
                        <div className="border-t border-dashed border-line/50" style={{ marginTop: PX / 2 }} />
                      </div>
                    ))}
                    {items.filter((b) => b.master.id === m.id).map((b) => {
                      const top = y(toMin(hm(b.start)));
                      const h = Math.max(22, y(toMin(hm(b.end))) - top - 2);
                      const st = b.status;
                      const color = st === "no_show" ? "#e5484d" : m.color;
                      return (
                        <button key={b.id} onClick={() => setOpen(b)}
                          className={`absolute inset-x-1 z-10 flex flex-col justify-start overflow-hidden rounded-xl border-l-[3px] px-2 py-1 text-left shadow-sm transition hover:z-20 hover:shadow-md ${st === "cancelled" ? "opacity-50" : ""} ${st === "done" ? "opacity-75" : ""}`}
                          style={{ top: top + 1, height: h, background: `${color}1f`, borderColor: color, outline: st === "pending" ? "1.5px dashed #f59e0b" : undefined }}>
                          <p className={`truncate text-[11.5px] font-bold tnum ${st === "cancelled" ? "line-through" : ""}`} style={{ color }}>
                            {hm(b.start)}-{hm(b.end)} {st === "pending" && "· ждёт"} {b.client_confirmed && st === "confirmed" && "✓"}{h <= 34 && <span className="font-semibold text-ink"> {b.client.name}</span>}
                          </p>
                          {h > 34 && <p className="truncate text-[13px] font-bold text-ink">{b.client.name}</p>}
                          {h > 52 && <p className="truncate text-[12px] text-ink-2">{b.service.name}</p>}
                          {h > 70 && b.source === "miniapp" && <p className="truncate text-[11px] text-muted">📱 Mini App</p>}
                        </button>
                      );
                    })}
                  </div>
                ))}
                {isToday && nowMin >= range[0] && nowMin <= range[1] && (
                  <div className="pointer-events-none absolute left-16 right-0 z-10 border-t-2 border-rose-500" style={{ top: y(nowMin) }}>
                    <span className="absolute -left-1.5 -top-[5px] h-2 w-2 rounded-full bg-rose-500" />
                  </div>
                )}
              </div>
            </div>
          </div>
        </Card>
      )}
      <div className="mt-3 flex flex-wrap gap-4 text-[12.5px] text-muted">
        <span>Нажмите на свободное место в колонке мастера, чтобы записать клиента</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded border-[1.5px] border-dashed border-amber-500" /> ждёт подтверждения</span>
        <span className="inline-flex items-center gap-1.5">✓ клиент подтвердил визит</span>
        <span className="inline-flex items-center gap-1.5"><span className="hatch h-3 w-5 rounded border border-line" /> нерабочее время</span>
      </div>

      {open && data && (
        <BookingDrawer booking={open} masters={data.masters} onClose={() => setOpen(null)} onChanged={(nb) => { load(); if (nb) setOpen(nb); }} />
      )}
      {create && data && (
        <NewBooking masters={data.masters} init={{ ...create, date }} onClose={() => setCreate(null)} onDone={() => { setCreate(null); load(); }} />
      )}
    </div>
  );
}
