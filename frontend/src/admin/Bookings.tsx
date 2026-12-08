import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { hm, rub } from "../lib/format";
import type { ABooking } from "../lib/types";
import BookingDrawer from "./BookingDrawer";
import { Card, inputCls, MAvatar, PageHead, Skeleton, StatusPill } from "./ui";

const FILTERS = [
  ["", "Все"], ["pending,confirmed", "Активные"], ["pending", "Ждут подтверждения"], ["done", "Состоялись"], ["no_show", "Не пришли"], ["cancelled", "Отменены"],
] as const;

export default function Bookings() {
  const [status, setStatus] = useState(() => new URLSearchParams(location.search).get("status") ?? "");
  const [master, setMaster] = useState("");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ total: number; items: ABooking[] } | null>(null);
  const [masters, setMasters] = useState<{ id: number; name: string }[]>([]);
  const [open, setOpen] = useState<ABooking | null>(null);

  const load = useCallback(() => {
    const p = new URLSearchParams({ status, q, date_from: from, date_to: to, page: String(page) });
    if (master) p.set("master_id", master);
    return api<{ total: number; items: ABooking[] }>(`/api/admin/bookings?${p}`).then(setData);
  }, [status, master, q, from, to, page]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);
  useEffect(() => { api<{ masters: { id: number; name: string }[] }>("/api/admin/masters").then((r) => setMasters(r.masters)); }, []);
  useEffect(() => setPage(1), [status, master, q, from, to]);
  const pages = data ? Math.max(1, Math.ceil(data.total / 30)) : 1;

  return (
    <div>
      <PageHead title="Записи" sub={data ? `Найдено: ${data.total}` : "…"} />
      <Card className="mb-4">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(([v, l]) => (
            <button key={v} onClick={() => setStatus(v)} className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${status === v ? "bg-ink text-white" : "bg-canvas text-ink-2 hover:bg-slate-100"}`}>{l}</button>
          ))}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_200px_150px_150px]">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input className={`${inputCls} pl-9`} placeholder="Имя, телефон, @username или номер записи" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <select className={inputCls} value={master} onChange={(e) => setMaster(e.target.value)}>
            <option value="">Все мастера</option>
            {masters.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <input type="date" className={inputCls} value={from} onChange={(e) => setFrom(e.target.value)} title="С даты" />
          <input type="date" className={inputCls} value={to} onChange={(e) => setTo(e.target.value)} title="По дату" />
        </div>
      </Card>

      <Card pad={false} className="overflow-hidden">
        {!data ? <Skeleton h={400} /> : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[860px] text-[14px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] font-bold uppercase tracking-wide text-muted">
                  <th className="px-5 py-3">#</th><th className="px-3 py-3">Когда</th><th className="px-3 py-3">Клиент</th>
                  <th className="px-3 py-3">Услуга и мастер</th><th className="px-3 py-3 text-right">Цена</th><th className="px-3 py-3">Источник</th><th className="px-5 py-3">Статус</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((b) => (
                  <tr key={b.id} onClick={() => setOpen(b)} className="cursor-pointer hover:bg-canvas/60">
                    <td className="px-5 py-3 text-muted tnum">{b.id}</td>
                    <td className="whitespace-nowrap px-3 py-3 font-semibold tnum">{b.start.slice(8, 10)}.{b.start.slice(5, 7)} <span className="text-muted">{hm(b.start)}</span></td>
                    <td className="px-3 py-3">
                      <p className="font-semibold">{b.client.name} {b.client.is_demo && <span className="rounded bg-amber-100 px-1 text-[10.5px] text-amber-700">тест</span>}</p>
                      <p className="text-[12.5px] text-muted">{b.client.phone || (b.client.username ? `@${b.client.username}` : "")}</p>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2.5">
                        <MAvatar name={b.master.name} photo={b.master.photo} color={b.master.color} size={28} />
                        <div className="min-w-0"><p className="truncate font-semibold">{b.service.name}</p><p className="text-[12.5px] text-muted">{b.master.name}</p></div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-bold tnum">{rub(b.price)}</td>
                    <td className="px-3 py-3 text-[13px] text-muted">{b.source === "miniapp" ? "📱 Mini App" : "🖥 Админка"}</td>
                    <td className="px-5 py-3"><StatusPill status={b.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.items.length && <p className="py-12 text-center text-muted">Ничего не найдено</p>}
          </div>
        )}
        {data && pages > 1 && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[13px]">
            <span className="text-muted">Страница {page} из {pages}</span>
            <div className="flex gap-1">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="grid h-8 w-8 place-items-center rounded-lg border border-line disabled:opacity-40"><ChevronLeft size={16} /></button>
              <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="grid h-8 w-8 place-items-center rounded-lg border border-line disabled:opacity-40"><ChevronRight size={16} /></button>
            </div>
          </div>
        )}
      </Card>
      {open && <BookingDrawer booking={open} masters={masters} onClose={() => setOpen(null)} onChanged={(nb) => { load(); if (nb) setOpen(nb); }} />}
    </div>
  );
}
