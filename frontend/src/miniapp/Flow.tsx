import { CalendarCheck, CalendarDays, CalendarPlus, Clock, Info, MessageCircle, Phone, Sparkles, UserRound, Wallet } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../lib/api";
import { duration, humanDate, hm, MONTHS, parse, rub, WD } from "../lib/format";
import type { BookingT } from "../lib/types";
import * as tg from "../lib/tg";
import { offerFor, useApp } from "./store";
import { Avatar, Empty, Rating, Row, Spinner, TopBar, useMainButton } from "./ui";

function ServicePill() {
  const { draft, service, master } = useApp();
  const s = service(draft.serviceId);
  const m = master(draft.masterId ?? undefined);
  if (!s) return null;
  const o = offerFor(s, draft.masterId);
  return (
    <div className="card mb-4 flex items-center gap-3 px-4 py-3">
      {m ? <Avatar name={m.name} photo={m.photo} color={m.color} size={40} /> :
        <span className="bg-accent-soft grid h-10 w-10 place-items-center rounded-full"><Sparkles size={18} /></span>}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-bold">{s.name}</p>
        <p className="hint truncate text-[13px]">
          {m ? m.name : draft.masterId === null ? "Любой мастер" : "Мастер не выбран"} · {o ? duration(o.duration) : ""}
        </p>
      </div>
    </div>
  );
}

// ---------- шаг 2: мастер ----------

export function PickMasterScreen() {
  const { boot, back, push, draft, setDraft, service, master } = useApp();
  const s = service(draft.serviceId);
  const [nearest, setNearest] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (!s) return;
    tg.tgApi<{ nearest: Record<string, string> }>(`/api/app/nearest?service_id=${s.id}`).then((r) => setNearest(r.nearest)).catch(() => setNearest({}));
  }, [s]);
  if (!s) return null;
  const anyNearest = nearest ? Object.values(nearest).sort()[0] : undefined;
  const label = (v?: string) => v ? `${humanDate(v, boot.today)}, ${hm(v)}` : nearest ? "нет окон на 2 недели" : "…";

  function pick(mid: number | null) {
    tg.haptic("select");
    setDraft((d) => ({ ...d, masterId: mid, date: undefined, time: undefined }));
    push({ name: "pickTime" });
  }

  return (
    <div>
      <TopBar title="Выберите мастера" subtitle={s.name} onBack={back} />
      <div className="stagger space-y-2.5">
        <button onClick={() => pick(null)} className="card press flex w-full items-center gap-3.5 p-3.5 text-left">
          <span className="grid h-14 w-14 place-items-center rounded-full text-white" style={{ background: "linear-gradient(135deg,#0fa894,#3fc9b4)" }}>
            <Sparkles size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-bold">Любой мастер</p>
            <p className="hint text-[13px]">Покажем всё свободное время</p>
            <p className="accent mt-1 text-[13px] font-semibold">Ближайшее: {label(anyNearest)}</p>
          </div>
        </button>
        {s.offers.map((o) => {
          const m = master(o.master_id);
          if (!m) return null;
          return (
            <button key={m.id} onClick={() => pick(m.id)} className="card press flex w-full items-center gap-3.5 p-3.5 text-left">
              <Avatar name={m.name} photo={m.photo} color={m.color} size={56} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[16px] font-bold leading-tight">{m.name}</p>
                  <span className="shrink-0 text-[15px] font-extrabold">{s.price_from ? "от " : ""}{rub(o.price)}</span>
                </div>
                <p className="hint text-[13px]">{m.title}</p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <Rating value={m.rating} count={m.reviews} small />
                  <span className="accent text-[12.5px] font-semibold">{label(nearest?.[m.id])}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- шаг 3: дата и время ----------

type Day = { date: string; count: number };
type Slot = { time: string; masters: number[] };

export function PickTimeScreen() {
  const { boot, back, push, reset, draft, setDraft, service, reload, toast } = useApp();
  const s = service(draft.serviceId);
  const [days, setDays] = useState<Day[] | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [busy, setBusy] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const mq = typeof draft.masterId === "number" ? `&master_id=${draft.masterId}` : "";
  const ex = draft.moveId ? `&exclude=${draft.moveId}` : "";

  useEffect(() => {
    if (!s) return;
    tg.tgApi<{ days: Day[] }>(`/api/app/days?service_id=${s.id}${mq}${ex}`).then((r) => {
      setDays(r.days);
      if (!draft.date || !r.days.some((d) => d.date === draft.date && d.count)) {
        const first = r.days.find((d) => d.count);
        setDraft((d) => ({ ...d, date: first?.date, time: undefined }));
      }
    }).catch((e) => toast(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.id, mq, ex]);

  useEffect(() => {
    if (!s || !draft.date) return;
    setSlots(null);
    tg.tgApi<{ slots: Slot[] }>(`/api/app/slots?service_id=${s.id}&date=${draft.date}${mq}${ex}`).then((r) => setSlots(r.slots)).catch((e) => toast(e.message));
    const el = strip.current?.querySelector(`[data-d="${draft.date}"]`) as HTMLElement | null;
    el?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s?.id, draft.date, mq, ex]);

  const groups = useMemo(() => {
    const g: { title: string; items: Slot[] }[] = [{ title: "Утро", items: [] }, { title: "День", items: [] }, { title: "Вечер", items: [] }];
    for (const sl of slots ?? []) {
      const h = Number(sl.time.slice(0, 2));
      g[h < 12 ? 0 : h < 17 ? 1 : 2].items.push(sl);
    }
    return g.filter((x) => x.items.length);
  }, [slots]);

  async function next() {
    if (!draft.date || !draft.time) return;
    if (draft.moveId) {
      const ok = await tg.confirmDialog(`Перенести запись на ${humanDate(draft.date, boot.today)}, ${draft.time}?`);
      if (!ok) return;
      setBusy(true);
      try {
        const b = await tg.tgApi<BookingT>(`/api/app/bookings/${draft.moveId}/move`, {
          json: { start: `${draft.date}T${draft.time}`, master_id: typeof draft.masterId === "number" ? draft.masterId : null },
        });
        tg.haptic("success");
        await reload();
        setDraft({});
        reset({ name: "success", p: { id: b.id, moved: true } });
      } catch (e) {
        toast((e as Error).message);
        if (e instanceof ApiError && e.status === 409) setDraft((d) => ({ ...d, time: undefined, date: d.date + "" }));
      } finally {
        setBusy(false);
      }
      return;
    }
    push({ name: "confirm" });
  }

  useMainButton(draft.time ? {
    text: draft.moveId ? `Перенести · ${humanDate(draft.date!, boot.today)}, ${draft.time}` : `Продолжить · ${humanDate(draft.date!, boot.today)}, ${draft.time}`,
    onClick: next, progress: busy,
  } : null);

  if (!s) return null;
  let lastMonth = -1;
  return (
    <div>
      <TopBar title={draft.moveId ? "Перенос записи" : "Дата и время"} subtitle={draft.moveId ? "Выберите новое время" : undefined} onBack={back} />
      <ServicePill />
      <div ref={strip} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 pt-5">
        {days === null && Array.from({ length: 7 }).map((_, i) => <div key={i} className="skeleton h-[72px] w-[54px] shrink-0" />)}
        {days?.map((d) => {
          const dt = parse(d.date);
          const showMonth = dt.getMonth() !== lastMonth;
          lastMonth = dt.getMonth();
          const sel = d.date === draft.date;
          const off = !d.count;
          const weekend = dt.getDay() === 0 || dt.getDay() === 6;
          return (
            <button key={d.date} data-d={d.date} disabled={off}
              onClick={() => { tg.haptic("select"); setDraft((x) => ({ ...x, date: d.date, time: undefined })); }}
              className={`press relative flex h-[72px] w-[54px] shrink-0 flex-col items-center justify-center rounded-2xl ${sel ? "bg-accent" : "card"} ${off ? "opacity-35" : ""}`}>
              {showMonth && <span className="hint absolute -top-5 left-1 whitespace-nowrap text-[11px] font-bold uppercase tracking-wide">{MONTHS[dt.getMonth()].slice(0, 3)}</span>}
              <span className={`text-[12px] font-semibold ${sel ? "text-white/85" : weekend ? "text-rose-500" : "hint"}`}>{WD[dt.getDay()]}</span>
              <span className="text-[19px] font-extrabold leading-tight">{dt.getDate()}</span>
              <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${off ? "bg-transparent" : sel ? "bg-white" : "bg-[var(--ma-accent)]"}`} />
            </button>
          );
        })}
      </div>

      <div className="mt-3">
        {days && !days.some((d) => d.count) && (
          <Empty icon={<CalendarDays size={28} />} title="Свободного времени нет" text="Попробуйте другого мастера или позвоните в салон" />
        )}
        {draft.date && slots === null && (
          <div className="grid grid-cols-4 gap-2">{Array.from({ length: 12 }).map((_, i) => <div key={i} className="skeleton h-11" />)}</div>
        )}
        {slots && !slots.length && <Empty icon={<Clock size={28} />} title="На этот день всё занято" text="Выберите другую дату" />}
        {groups.map((g) => (
          <div key={g.title} className="mb-4">
            <p className="hint mb-2 px-1 text-[13px] font-bold uppercase tracking-wide">{g.title}</p>
            <div className="grid grid-cols-4 gap-2">
              {g.items.map((sl) => {
                const sel = draft.time === sl.time;
                return (
                  <button key={sl.time}
                    onClick={() => { tg.haptic("select"); setDraft((d) => ({ ...d, time: sl.time, slotMasters: sl.masters })); }}
                    className={`press h-11 rounded-xl text-[15px] font-bold tnum ${sel ? "bg-accent shadow-md" : "card"}`}>
                    {sl.time}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- шаг 4: подтверждение ----------

export function ConfirmScreen() {
  const { boot, back, reset, draft, setDraft, service, master, reload, toast } = useApp();
  const s = service(draft.serviceId);
  const fixedM = typeof draft.masterId === "number" ? master(draft.masterId) : undefined;
  const autoM = !fixedM && draft.slotMasters?.length === 1 ? master(draft.slotMasters[0]) : undefined;
  const m = fixedM ?? autoM;
  const o = offerFor(s, m?.id ?? draft.masterId);
  const [name, setName] = useState(boot.me.first_name || "");
  const [phone, setPhone] = useState(boot.me.phone || "");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  async function fromTelegram() {
    const p = await tg.requestContact();
    if (p) { setPhone(p.startsWith("+") ? p : `+${p}`); tg.haptic("success"); return; }
    if (p === "") {
      // номер пришёл боту сообщением - забираем его с сервера
      for (let i = 0; i < 6; i++) {
        await new Promise((r) => setTimeout(r, 700));
        const me = await tg.tgApi<{ phone: string }>("/api/app/me");
        if (me.phone) { setPhone(me.phone); return; }
      }
    }
  }

  async function submit() {
    if (!s || !draft.date || !draft.time) return;
    if (!name.trim()) return toast("Как к вам обращаться?");
    if (boot.rules.require_phone && phone.replace(/\D/g, "").length < 10) return toast("Укажите телефон, чтобы мастер мог связаться с вами");
    setBusy(true);
    try {
      const b = await tg.tgApi<BookingT>("/api/app/bookings", {
        json: { service_id: s.id, master_id: typeof draft.masterId === "number" ? draft.masterId : null,
          start: `${draft.date}T${draft.time}`, name, phone, comment },
      });
      tg.haptic("success");
      await reload();
      setDraft({});
      reset({ name: "success", p: { id: b.id } });
    } catch (e) {
      toast((e as Error).message);
      if (e instanceof ApiError && e.status === 409) {
        setDraft((d) => ({ ...d, time: undefined }));
        back();
      }
    } finally {
      setBusy(false);
    }
  }

  useMainButton({ text: "Записаться", onClick: submit, progress: busy });
  if (!s || !draft.date || !draft.time) return null;
  const many = !m && o && "maxPrice" in o && o.maxPrice !== o.price;

  return (
    <div>
      <TopBar title="Подтверждение" onBack={back} />
      <div className="card divide-y line overflow-hidden">
        <Row icon={<Sparkles size={18} className="accent" />} label="Услуга" value={s.name} />
        <Row icon={m ? <Avatar name={m.name} photo={m.photo} size={36} /> : <UserRound size={18} className="accent" />}
          label="Мастер" value={m ? m.name : "Любой свободный мастер"} />
        <Row icon={<CalendarCheck size={18} className="accent" />} label="Дата и время"
          value={`${humanDate(draft.date, boot.today)}, ${draft.time}`} />
        <Row icon={<Clock size={18} className="accent" />} label="Длительность" value={o ? duration(o.duration) : ""} />
        <Row icon={<Wallet size={18} className="accent" />} label="Стоимость"
          value={o ? `${s.price_from || many ? "от " : ""}${rub(o.price)}` : ""} />
      </div>

      <h3 className="mb-2 mt-5 px-1 text-[15px] font-extrabold">Ваши данные</h3>
      <div className="card space-y-2.5 p-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Имя"
          className="h-12 w-full rounded-xl px-3.5 text-[15.5px] outline-none" autoComplete="given-name" />
        <div className="flex gap-2">
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+7 900 000-00-00" inputMode="tel"
            className="h-12 min-w-0 flex-1 rounded-xl px-3.5 text-[15.5px] outline-none tnum" autoComplete="tel" />
          <button onClick={fromTelegram} className="bg-accent-soft press flex h-12 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[13px] font-bold">
            <Phone size={15} /> Из Telegram
          </button>
        </div>
        <div className="relative">
          <MessageCircle size={16} className="hint absolute left-3.5 top-3.5" />
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Комментарий для мастера (необязательно)"
            rows={2} className="w-full resize-none rounded-xl py-3 pl-10 pr-3.5 text-[15px] outline-none" />
        </div>
      </div>
      <p className="hint mt-3 flex gap-2 px-1 text-[12.5px] leading-snug">
        <Info size={15} className="mt-0.5 shrink-0" />
        Перенести или отменить запись можно в приложении не позже чем за {boot.rules.cancel_deadline_h} ч до визита.
        {!boot.rules.auto_confirm && " Запись подтвердит администратор."} Напоминание придёт в этот чат.
      </p>
    </div>
  );
}

// ---------- готово ----------

export function SuccessScreen({ id, moved }: { id: number; moved?: boolean }) {
  const { boot, reset } = useApp();
  const [b, setB] = useState<BookingT | null>(null);
  useEffect(() => { tg.tgApi<BookingT>(`/api/app/bookings/${id}`).then(setB).catch(() => {}); }, [id]);
  useMainButton({ text: "Готово", onClick: () => (tg.inTelegram || tg.embedded ? tg.close() : reset({ name: "home" })) });
  if (!b) return <div className="grid h-[60vh] place-items-center"><Spinner className="accent" /></div>;
  const pending = b.status === "pending";
  return (
    <div className="pt-8 text-center">
      <div className="pop mx-auto grid h-24 w-24 place-items-center rounded-full text-white"
        style={{ background: pending ? "#f59e0b" : "var(--ma-accent)", boxShadow: "0 18px 40px -16px var(--ma-accent)" }}>
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none"><path className="draw" d="M5 12.5l4.2 4.2L19 7" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </div>
      <h1 className="mt-5 text-[25px] font-extrabold tracking-tight">
        {moved ? "Запись перенесена" : pending ? "Заявка отправлена" : "Вы записаны!"}
      </h1>
      <p className="hint mx-auto mt-1 max-w-[300px] text-[14px]">
        {pending ? "Администратор подтвердит запись, сообщение придёт в чат с ботом" : "Подтверждение уже в чате с ботом. Напомним накануне и за 2 часа"}
      </p>
      <div className="card mt-6 p-4 text-left">
        <div className="flex items-center gap-3">
          <Avatar name={b.master.name} photo={b.master.photo} color={b.master.color} size={54} />
          <div className="min-w-0">
            <p className="text-[19px] font-extrabold leading-tight">{humanDate(b.start, boot.today)}, {hm(b.start)}</p>
            <p className="hint text-[13.5px]">{b.service.name}</p>
            <p className="text-[13.5px] font-semibold">{b.master.name} · {rub(b.price)}</p>
          </div>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {b.ics && (
          <button onClick={() => tg.openLink(location.origin + b.ics)} className="card press flex items-center justify-center gap-2 py-3.5 text-[14px] font-bold">
            <CalendarPlus size={18} className="accent" /> В календарь
          </button>
        )}
        <button onClick={() => reset({ name: "my" })} className="card press flex items-center justify-center gap-2 py-3.5 text-[14px] font-bold">
          <CalendarDays size={18} className="accent" /> Мои записи
        </button>
      </div>
    </div>
  );
}
