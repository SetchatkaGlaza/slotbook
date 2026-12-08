import { Ban, CalendarClock, Check, CircleCheck, Phone, Send, UserX } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { duration, hm, humanDate, parse, rub } from "../lib/format";
import type { ABooking } from "../lib/types";
import { Btn, Drawer, Field, inputCls, inputBase, MAvatar, StatusPill, useToast, TimeSelect } from "./ui";

type M = { id: number; name: string };

export default function BookingDrawer({ booking, masters, onClose, onChanged }: { booking: ABooking; masters: M[]; onClose: () => void; onChanged: (b?: ABooking) => void }) {
  const [b, setB] = useState(booking);
  const [comment, setComment] = useState(booking.comment);
  const [moving, setMoving] = useState(false);
  const [date, setDate] = useState(booking.start.slice(0, 10));
  const [master, setMaster] = useState(booking.master.id);
  const [time, setTime] = useState(hm(booking.start));
  const [slots, setSlots] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const toast = useToast();
  useEffect(() => setB(booking), [booking]);

  useEffect(() => {
    if (!moving) return;
    api<{ slots: { time: string; masters: number[] }[] }>(`/api/admin/slots?service_id=${b.service.id}&master_id=${master}&date=${date}&exclude=${b.id}`)
      .then((r) => setSlots(r.slots.map((s) => s.time))).catch(() => setSlots([]));
  }, [moving, date, master, b.id, b.service.id]);

  async function patch(body: Record<string, unknown>, msg: string, key: string) {
    setBusy(key);
    try {
      const nb = await api<ABooking>(`/api/admin/bookings/${b.id}`, { method: "PATCH", json: body });
      setB(nb);
      toast(msg);
      onChanged(nb);
      setMoving(false);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy("");
    }
  }

  const active = b.status === "pending" || b.status === "confirmed";
  const started = parse(b.start).getTime() <= Date.now();
  const mins = (parse(b.end).getTime() - parse(b.start).getTime()) / 60000;
  const c = b.client;

  return (
    <Drawer title={<span>Запись #{b.id}</span>} onClose={onClose}
      footer={active ? (
        <>
          {b.status === "pending" && <Btn kind="primary" busy={busy === "cf"} onClick={() => patch({ status: "confirmed" }, "Запись подтверждена, клиент получил сообщение", "cf")}><Check size={16} /> Подтвердить</Btn>}
          {started && b.status === "confirmed" && <Btn kind="primary" busy={busy === "done"} onClick={() => patch({ status: "done" }, "Отмечено: визит состоялся", "done")}><CircleCheck size={16} /> Пришёл</Btn>}
          {started && <Btn busy={busy === "ns"} onClick={() => patch({ status: "no_show" }, "Отмечено: клиент не пришёл", "ns")}><UserX size={16} /> Не пришёл</Btn>}
          <Btn onClick={() => setMoving((v) => !v)}><CalendarClock size={16} /> Перенести</Btn>
          <Btn kind="danger" busy={busy === "cancel"} onClick={() => {
            const reason = window.prompt("Причина отмены (клиент увидит её в сообщении бота). Можно оставить пустой:", "");
            if (reason !== null) patch({ status: "cancelled", reason }, "Запись отменена, клиент получил сообщение", "cancel");
          }}><Ban size={16} /> Отменить</Btn>
        </>
      ) : b.status === "done" || b.status === "no_show" ? (
        <Btn onClick={() => patch({ status: b.status === "done" ? "no_show" : "done" }, "Статус изменён", "sw")}>
          {b.status === "done" ? "Отметить «не пришёл»" : "Отметить «пришёл»"}
        </Btn>
      ) : null}>
      <div className="flex items-center justify-between">
        <StatusPill status={b.status} />
        <span className="text-[12.5px] text-muted">{b.source === "miniapp" ? "📱 Mini App" : "🖥 Админка"} · создана {b.created_at.slice(8, 10)}.{b.created_at.slice(5, 7)} в {b.created_at.slice(11, 16)}</span>
      </div>
      <p className={`mt-4 text-[24px] font-extrabold tracking-tight ${b.status === "cancelled" ? "text-muted line-through" : ""}`}>
        {humanDate(b.start)}, {hm(b.start)}-{hm(b.end)}
      </p>
      <p className="text-[14px] text-muted">{duration(mins)} · {rub(b.price)}</p>

      <div className="mt-4 space-y-3 rounded-2xl bg-canvas p-4">
        <div className="flex items-center gap-3">
          <MAvatar name={b.master.name} photo={b.master.photo} color={b.master.color} size={40} />
          <div>
            <p className="text-[15px] font-bold">{b.service.name}</p>
            <p className="text-[13px] text-muted">{b.master.name}</p>
          </div>
        </div>
        <div className="border-t border-line pt-3">
          <p className="text-[15px] font-bold">{c.name} {c.is_demo && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-700">тест</span>}</p>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px]">
            {c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 font-semibold text-brand"><Phone size={14} />{c.phone}</a>}
            {c.username && <a href={`https://t.me/${c.username}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand"><Send size={14} />@{c.username}</a>}
            {c.tg_id && !c.username && <span className="text-muted">Telegram ID {c.tg_id}</span>}
          </div>
        </div>
      </div>

      {moving && (
        <div className="mt-4 rounded-2xl border border-brand/30 bg-brand-soft/40 p-4">
          <p className="mb-3 text-[14px] font-bold">Перенос записи</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Дата"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Мастер">
              <select className={inputCls} value={master} onChange={(e) => setMaster(Number(e.target.value))}>
                {masters.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </Field>
          </div>
          <p className="mb-1.5 mt-3 text-[13px] font-semibold">Свободное время</p>
          <div className="flex flex-wrap gap-1.5">
            {slots.map((t) => (
              <button key={t} onClick={() => setTime(t)} className={`rounded-lg px-2.5 py-1.5 text-[13px] font-semibold tnum ${time === t ? "bg-brand text-white" : "border border-line bg-white hover:bg-slate-50"}`}>{t}</button>
            ))}
            {!slots.length && <span className="text-[13px] text-muted">Нет свободных окон по графику. Время можно указать вручную:</span>}
          </div>
          <div className="mt-3 flex items-end gap-2">
            <Field label="Или вручную" className="w-32"><TimeSelect value={time} onChange={setTime} step={5} from={8} to={22} empty="—" className="h-10 w-full" /></Field>
            <Btn kind="primary" busy={busy === "move"} onClick={() => patch({ start: `${date}T${time}`, master_id: master }, "Запись перенесена, клиент получил сообщение", "move")}>Перенести</Btn>
          </div>
        </div>
      )}

      <Field label="Комментарий" className="mt-4">
        <textarea className={`${inputBase} w-full h-20 py-2`} value={comment} onChange={(e) => setComment(e.target.value)} />
      </Field>
      {comment !== b.comment && <Btn kind="soft" className="mt-2" busy={busy === "cm"} onClick={() => patch({ comment }, "Комментарий сохранён", "cm")}>Сохранить комментарий</Btn>}

      <div className="mt-5 space-y-1.5 text-[13px] text-muted">
        {active && <p>Напоминания: {b.reminded?.length ? b.reminded.map((h) => `за ${h} ч`).join(", ") + " отправлены" : "ещё не отправлялись"}</p>}
        {b.client_confirmed && <p className="font-semibold text-emerald-600">✓ Клиент подтвердил визит кнопкой «Приду»</p>}
        {b.moved_count > 0 && <p>Переносилась: {b.moved_count} раз</p>}
        {b.status === "cancelled" && <p>Отменил: {b.cancelled_by === "client" ? "клиент" : "салон"}{b.cancel_reason ? ` (${b.cancel_reason})` : ""}</p>}
        {b.review && <p>Оценка клиента: {"⭐".repeat(b.review.rating)} {b.review.text}</p>}
      </div>
    </Drawer>
  );
}
