import { Phone, Search, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { hm, rub } from "../lib/format";
import type { ABooking, AClient } from "../lib/types";
import { Btn, Card, Drawer, Field, inputCls, inputBase, PageHead, Skeleton, StatusPill, useToast } from "./ui";

type Row = AClient & { visits: number; revenue: number; last_visit: string | null; next_visit: string | null };
const dm = (s: string) => `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(2, 4)}`;

export default function Clients() {
  const [q, setQ] = useState("");
  const [data, setData] = useState<{ total: number; items: Row[] } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const load = useCallback(() => api<{ total: number; items: Row[] }>(`/api/admin/clients?q=${encodeURIComponent(q)}`).then(setData), [q]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);

  return (
    <div>
      <PageHead title="Клиенты" sub={data ? `${data.total} в базе · сначала те, у кого есть предстоящая запись` : "…"}>
        <div className="relative w-72">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className={`${inputCls} pl-9`} placeholder="Имя, телефон или @username" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </PageHead>
      <Card pad={false} className="overflow-hidden">
        {!data ? <Skeleton h={400} /> : (
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[820px] text-[14px]">
              <thead>
                <tr className="border-b border-line text-left text-[12px] font-bold uppercase tracking-wide text-muted">
                  <th className="px-5 py-3">Клиент</th><th className="px-3 py-3">Контакты</th><th className="px-3 py-3 text-right">Визитов</th>
                  <th className="px-3 py-3 text-right">Принёс</th><th className="px-3 py-3">Последний визит</th><th className="px-5 py-3">Следующая запись</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((c) => (
                  <tr key={c.id} onClick={() => setOpen(c.id)} className="cursor-pointer hover:bg-canvas/60">
                    <td className="px-5 py-3">
                      <p className="font-semibold">{c.name} {c.is_demo && <span className="rounded bg-amber-100 px-1 text-[10.5px] text-amber-700">тест</span>}</p>
                      {c.visits >= 5 && <p className="text-[12px] font-semibold text-brand">постоянный клиент</p>}
                    </td>
                    <td className="px-3 py-3 text-[13px]">
                      <p>{c.phone || "—"}</p>
                      <p className="text-muted">{c.username ? `@${c.username}` : c.tg_id ? "Telegram" : ""}</p>
                    </td>
                    <td className="px-3 py-3 text-right font-semibold tnum">{c.visits}</td>
                    <td className="px-3 py-3 text-right font-bold tnum">{rub(c.revenue)}</td>
                    <td className="px-3 py-3 text-muted tnum">{c.last_visit ? dm(c.last_visit) : "—"}</td>
                    <td className="px-5 py-3 tnum">{c.next_visit ? <span className="rounded-lg bg-brand-soft px-2 py-1 text-[13px] font-semibold text-brand">{dm(c.next_visit)} {c.next_visit.slice(11, 16)}</span> : <span className="text-muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {open && <ClientDrawer id={open} onClose={() => setOpen(null)} onSaved={load} />}
    </div>
  );
}

function ClientDrawer({ id, onClose, onSaved }: { id: number; onClose: () => void; onSaved: () => void }) {
  const [c, setC] = useState<(AClient & { bookings: ABooking[] }) | null>(null);
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");
  const toast = useToast();
  useEffect(() => { api<AClient & { bookings: ABooking[] }>(`/api/admin/clients/${id}`).then((r) => { setC(r); setNote(r.note); setPhone(r.phone); }); }, [id]);

  async function save() {
    try {
      await api(`/api/admin/clients/${id}`, { method: "PATCH", json: { note, phone } });
      toast("Сохранено");
      onSaved();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }
  const done = c?.bookings.filter((b) => b.status === "done") ?? [];
  return (
    <Drawer title={c?.name ?? "Клиент"} onClose={onClose} width={500} footer={<Btn kind="primary" onClick={save}>Сохранить</Btn>}>
      {!c ? <Skeleton h={300} /> : (
        <>
          <div className="flex flex-wrap gap-2 text-[13.5px]">
            {c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1.5 rounded-xl bg-canvas px-3 py-2 font-semibold"><Phone size={14} />{c.phone}</a>}
            {c.username && <a href={`https://t.me/${c.username}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-xl bg-canvas px-3 py-2 font-semibold"><Send size={14} />@{c.username}</a>}
            {c.tg_id && <span className="rounded-xl bg-canvas px-3 py-2 text-muted">{c.bot_started ? "пишет боту" : "Mini App"}</span>}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-canvas p-3"><p className="text-[20px] font-extrabold">{done.length}</p><p className="text-[12px] text-muted">визитов</p></div>
            <div className="rounded-2xl bg-canvas p-3"><p className="text-[20px] font-extrabold">{rub(done.reduce((a, b) => a + b.price, 0))}</p><p className="text-[12px] text-muted">всего</p></div>
            <div className="rounded-2xl bg-canvas p-3"><p className="text-[20px] font-extrabold">{c.bookings.filter((b) => b.status === "no_show").length}</p><p className="text-[12px] text-muted">неявок</p></div>
          </div>
          <div className="mt-4 grid gap-3">
            <Field label="Телефон"><input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
            <Field label="Заметка" hint="Видна только администратору: аллергии, предпочтения"><textarea className={`${inputBase} w-full h-20 py-2`} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
          <h3 className="mb-2 mt-5 text-[14px] font-bold">История записей</h3>
          <div className="space-y-1.5">
            {c.bookings.map((b) => (
              <div key={b.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2">
                <span className="w-24 shrink-0 text-[13px] font-semibold tnum">{b.start.slice(8, 10)}.{b.start.slice(5, 7)} {hm(b.start)}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-semibold">{b.service.name}</span><span className="block truncate text-[12px] text-muted">{b.master.name} · {rub(b.price)}</span></span>
                <StatusPill status={b.status} />
              </div>
            ))}
          </div>
        </>
      )}
    </Drawer>
  );
}
