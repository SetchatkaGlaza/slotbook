import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { duration, rub } from "../lib/format";
import { Btn, Field, inputCls, Modal, useToast, TimeSelect } from "./ui";

type Svc = { id: number; name: string; duration: number; price: number; masters: { master_id: number; price: number | null; duration: number | null }[] };
type Cat = { id: number; name: string; services: Svc[] };
type M = { id: number; name: string };

/** Запись по телефону: администратор вносит клиента сам. Можно и вне сетки - проверяется только пересечение. */
export default function NewBooking({ masters, init, onClose, onDone }: { masters: M[]; init: { master_id?: number; date: string; time?: string }; onClose: () => void; onDone: () => void }) {
  const [cats, setCats] = useState<Cat[]>([]);
  const [master, setMaster] = useState(init.master_id ?? masters[0]?.id);
  const [service, setService] = useState<number>();
  const [date, setDate] = useState(init.date);
  const [time, setTime] = useState(init.time ?? "");
  const [slots, setSlots] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => { api<{ categories: Cat[] }>("/api/admin/catalog").then((r) => setCats(r.categories)); }, []);
  const svcs = useMemo(() => cats.map((c) => ({ ...c, services: c.services.filter((s) => s.masters.some((m) => m.master_id === master)) })).filter((c) => c.services.length), [cats, master]);
  const svc = svcs.flatMap((c) => c.services).find((s) => s.id === service);
  const offer = svc?.masters.find((m) => m.master_id === master);
  useEffect(() => { if (service && !svc) setService(undefined); }, [svc, service]);

  useEffect(() => {
    if (!service || !master) return setSlots([]);
    api<{ slots: { time: string }[] }>(`/api/admin/slots?service_id=${service}&master_id=${master}&date=${date}`).then((r) => setSlots(r.slots.map((s) => s.time)));
  }, [service, master, date]);

  async function submit() {
    if (!service || !time) return toast("Выберите услугу и время", "error");
    setBusy(true);
    try {
      await api("/api/admin/bookings", { json: { service_id: service, master_id: master, start: `${date}T${time}`, name, phone, comment } });
      toast("Запись создана");
      onDone();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Новая запись" onClose={onClose} width={560}
      footer={<><Btn onClick={onClose}>Отмена</Btn><Btn kind="primary" busy={busy} onClick={submit}>Записать</Btn></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Мастер">
          <select className={inputCls} value={master} onChange={(e) => setMaster(Number(e.target.value))}>
            {masters.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Field>
        <Field label="Услуга">
          <select className={inputCls} value={service ?? ""} onChange={(e) => setService(Number(e.target.value) || undefined)}>
            <option value="">Выберите…</option>
            {svcs.map((c) => (
              <optgroup key={c.id} label={c.name}>
                {c.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label="Дата"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Время" hint={svc ? `${duration(offer?.duration ?? svc.duration)} · ${rub(offer?.price ?? svc.price)}` : undefined}>
          <TimeSelect value={time} onChange={setTime} step={5} from={8} to={22} empty="—" className="h-10 w-full" />
        </Field>
      </div>
      {service && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {slots.map((t) => (
            <button key={t} onClick={() => setTime(t)} className={`rounded-lg px-2.5 py-1.5 text-[13px] font-semibold tnum ${time === t ? "bg-brand text-white" : "border border-line hover:bg-slate-50"}`}>{t}</button>
          ))}
          {!slots.length && <span className="text-[13px] text-muted">По графику свободных окон нет. Можно указать время вручную.</span>}
        </div>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Имя клиента"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Анна" /></Field>
        <Field label="Телефон" hint="Если клиент уже есть в базе, запись привяжется к нему">
          <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+7 900 000-00-00" />
        </Field>
      </div>
      <Field label="Комментарий" className="mt-4"><input className={inputCls} value={comment} onChange={(e) => setComment(e.target.value)} /></Field>
    </Modal>
  );
}
