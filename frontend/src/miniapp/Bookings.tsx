import { CalendarDays, CalendarPlus, ChevronRight, Clock, Navigation, Phone, RotateCcw, Star, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { duration, hm, humanDate, MONTHS, parse, rub, WD } from "../lib/format";
import type { BookingT } from "../lib/types";
import * as tg from "../lib/tg";
import { useApp } from "./store";
import { Avatar, Empty, Row, Spinner, TopBar, useMainButton } from "./ui";

const BADGE: Record<string, [string, string]> = {
  pending: ["Ждёт подтверждения", "#f59e0b"],
  confirmed: ["Подтверждена", "#0fa894"],
  done: ["Визит состоялся", "#8a8f98"],
  no_show: ["Пропущен", "#e5484d"],
  cancelled: ["Отменена", "#8a8f98"],
};

function Badge({ status }: { status: string }) {
  const [t, c] = BADGE[status] ?? [status, "#888"];
  return <span className="rounded-full px-2 py-0.5 text-[11.5px] font-bold" style={{ background: `${c}1f`, color: c }}>{t}</span>;
}

function DateTile({ s, dim }: { s: string; dim?: boolean }) {
  const d = parse(s);
  return (
    <div className={`flex w-[54px] shrink-0 flex-col items-center rounded-2xl py-2 ${dim ? "" : "bg-accent-soft"}`} style={dim ? { background: "var(--ma-bg)" } : undefined}>
      <span className={`text-[11px] font-bold uppercase ${dim ? "hint" : ""}`}>{MONTHS[d.getMonth()].slice(0, 3)}</span>
      <span className={`text-[21px] font-extrabold leading-none ${dim ? "hint" : ""}`}>{d.getDate()}</span>
      <span className={`text-[11px] font-semibold ${dim ? "hint" : ""}`}>{WD[d.getDay()]}</span>
    </div>
  );
}

export function MyScreen() {
  const { push, setDraft, toast } = useApp();
  const [data, setData] = useState<{ upcoming: BookingT[]; history: BookingT[] } | null>(null);
  const [tab, setTab] = useState<"up" | "hist">("up");
  useEffect(() => { tg.tgApi<{ upcoming: BookingT[]; history: BookingT[] }>("/api/app/bookings").then(setData).catch((e) => toast(e.message)); }, [toast]);
  const list = tab === "up" ? data?.upcoming : data?.history;

  function repeat(b: BookingT) {
    setDraft({ serviceId: b.service.id, masterId: b.master.id });
    push({ name: "pickTime" });
  }

  return (
    <div>
      <TopBar title="Мои записи" />
      <div className="card mb-3 grid grid-cols-2 gap-1 p-1">
        {(["up", "hist"] as const).map((t) => (
          <button key={t} onClick={() => { tg.haptic("select"); setTab(t); }}
            className={`rounded-[14px] py-2 text-[14px] font-bold transition ${tab === t ? "bg-accent" : "hint"}`}>
            {t === "up" ? `Предстоящие${data?.upcoming.length ? ` · ${data.upcoming.length}` : ""}` : "История"}
          </button>
        ))}
      </div>
      {!data && <div className="space-y-2.5">{[0, 1].map((i) => <div key={i} className="skeleton h-24" />)}</div>}
      {list && !list.length && (
        <Empty icon={<CalendarDays size={28} />} title={tab === "up" ? "Записей пока нет" : "История пустая"}
          text={tab === "up" ? "Выберите услугу и удобное время - это займёт минуту" : "Здесь появятся прошедшие визиты"}>
          {tab === "up" && (
            <button onClick={() => { setDraft({}); push({ name: "services", p: { flow: true } }); }} className="bg-accent press mt-4 rounded-xl px-5 py-2.5 text-[14px] font-bold">
              Записаться
            </button>
          )}
        </Empty>
      )}
      <div className="stagger space-y-2.5">
        {list?.map((b) => {
          const dim = tab === "hist";
          return (
            <div key={b.id} className="card overflow-hidden">
              <button onClick={() => push({ name: "booking", p: { id: b.id } })} className="press flex w-full items-center gap-3 p-3 text-left">
                <DateTile s={b.start} dim={dim} />
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-[15.5px] font-bold ${b.status === "cancelled" ? "line-through opacity-60" : ""}`}>{b.service.name}</p>
                  <p className="hint truncate text-[13px]">{hm(b.start)}-{hm(b.end)} · {b.master.name}</p>
                  <div className="mt-1"><Badge status={b.status} /></div>
                </div>
                <ChevronRight size={18} className="hint" />
              </button>
              {dim && b.status !== "cancelled" && (
                <div className="flex border-t line">
                  <button onClick={() => repeat(b)} className="accent press flex flex-1 items-center justify-center gap-1.5 py-2.5 text-[13.5px] font-bold">
                    <RotateCcw size={15} /> Повторить
                  </button>
                  {b.status === "done" && (
                    b.review ? (
                      <span className="flex flex-1 items-center justify-center gap-0.5 border-l line text-amber-400">
                        {Array.from({ length: b.review.rating }).map((_, i) => <Star key={i} size={14} className="fill-amber-400" />)}
                      </span>
                    ) : (
                      <button onClick={() => push({ name: "booking", p: { id: b.id } })} className="press flex flex-1 items-center justify-center gap-1.5 border-l line py-2.5 text-[13.5px] font-bold text-amber-500">
                        <Star size={15} /> Оценить
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BookingScreen({ id }: { id: number }) {
  const { boot, back, push, setDraft, reload, toast } = useApp();
  const [b, setB] = useState<BookingT | null>(null);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);

  const load = useCallback(() => tg.tgApi<BookingT>(`/api/app/bookings/${id}`).then(setB).catch((e) => toast(e.message)), [id, toast]);
  useEffect(() => { load(); }, [load]);

  async function cancel() {
    if (!b) return;
    const ok = await tg.confirmDialog(`Отменить запись на ${humanDate(b.start, boot.today)}, ${hm(b.start)}?`);
    if (!ok) return;
    setBusy(true);
    try {
      await tg.tgApi(`/api/app/bookings/${b.id}/cancel`, { json: { reason: "" } });
      tg.haptic("success");
      toast("Запись отменена", "ok");
      await Promise.all([load(), reload()]);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function move() {
    if (!b) return;
    setDraft({ serviceId: b.service.id, masterId: b.master.id, moveId: b.id, date: b.start.slice(0, 10) });
    push({ name: "pickTime" });
  }

  async function sendReview() {
    if (!b || !rating) return;
    setBusy(true);
    try {
      await tg.tgApi(`/api/app/bookings/${b.id}/review`, { json: { rating, text } });
      tg.haptic("success");
      setSent(true);
      load();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const active = b && (b.status === "pending" || b.status === "confirmed");
  const canReview = b?.status === "done" && !b.review && !sent;
  useMainButton(b && active && b.can_change ? { text: "Перенести запись", onClick: move } :
    canReview && rating ? { text: "Отправить оценку", onClick: sendReview, progress: busy } : null);

  if (!b) return <div><TopBar title="Запись" onBack={back} /><div className="skeleton h-64" /></div>;
  const mins = (parse(b.end).getTime() - parse(b.start).getTime()) / 60000;

  return (
    <div>
      <TopBar title={`Запись №${b.id}`} onBack={back} />
      <div className="card p-4">
        <div className="flex items-center justify-between">
          <Badge status={b.status} />
          {b.client_confirmed && active && <span className="accent text-[12px] font-bold">✓ Вы подтвердили визит</span>}
        </div>
        <p className={`mt-3 text-[26px] font-extrabold leading-tight tracking-tight ${b.status === "cancelled" ? "line-through opacity-50" : ""}`}>
          {humanDate(b.start, boot.today)}, {hm(b.start)}
        </p>
        <p className="hint text-[14px]">до {hm(b.end)} · {duration(mins)}</p>
        <div className="mt-4 flex items-center gap-3 rounded-2xl p-3" style={{ background: "var(--ma-bg)" }}>
          <Avatar name={b.master.name} photo={b.master.photo} color={b.master.color} size={48} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold">{b.service.name}</p>
            <p className="hint truncate text-[13px]">{b.master.name} · {b.master.title}</p>
          </div>
          <span className="text-[15px] font-extrabold">{rub(b.price)}</span>
        </div>
        {b.comment && <p className="hint mt-3 text-[13.5px]">💬 {b.comment}</p>}
      </div>

      {canReview && (
        <div className="card mt-3 p-4 text-center">
          <p className="text-[16px] font-bold">Как прошёл визит?</p>
          <div className="mt-2 flex justify-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} onClick={() => { tg.haptic("select"); setRating(n); }} className="press p-1" aria-label={`${n}`}>
                <Star size={34} className={n <= rating ? "fill-amber-400 text-amber-400" : "hint"} />
              </button>
            ))}
          </div>
          {rating > 0 && (
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Пара слов о визите (необязательно)"
              className="mt-3 w-full resize-none rounded-xl px-3.5 py-3 text-[14.5px] outline-none" />
          )}
        </div>
      )}
      {(sent || b.review) && b.status === "done" && (
        <div className="card mt-3 p-4 text-center">
          <p className="font-bold">Спасибо за оценку!</p>
          <div className="mt-1 flex justify-center gap-0.5">{Array.from({ length: b.review?.rating ?? rating }).map((_, i) => <Star key={i} size={18} className="fill-amber-400 text-amber-400" />)}</div>
        </div>
      )}

      <div className="card mt-3 divide-y line overflow-hidden">
        {active && b.ics && (
          <Row icon={<CalendarPlus size={18} className="accent" />} label="Не забыть" value="Добавить в календарь"
            onClick={() => tg.openLink(location.origin + b.ics)} />
        )}
        <Row icon={<Navigation size={18} className="accent" />} label="Адрес" value={boot.salon.salon_address}
          onClick={() => tg.openLink(`https://yandex.ru/maps/?text=${encodeURIComponent(boot.salon.salon_address)}`)}
          right={<span className="accent text-[13px] font-semibold">Маршрут</span>} />
        <Row icon={<Phone size={18} className="accent" />} label="Телефон салона" value={boot.salon.salon_phone}
          onClick={() => tg.openLink(`tel:${boot.salon.salon_phone.replace(/[^\d+]/g, "")}`)} />
      </div>

      {active && !b.can_change && (
        <p className="hint mt-3 flex gap-2 px-1 text-[13px]">
          <Clock size={15} className="mt-0.5 shrink-0" />
          До визита меньше {boot.rules.cancel_deadline_h} ч: перенести или отменить запись можно только по телефону.
        </p>
      )}
      {active && b.can_change && (
        <button onClick={cancel} disabled={busy} className="press mt-3 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-bold"
          style={{ color: "var(--ma-danger)", background: "var(--ma-card)" }}>
          {busy ? <Spinner /> : <><X size={18} /> Отменить запись</>}
        </button>
      )}
      {!active && (
        <button onClick={() => { setDraft({ serviceId: b.service.id, masterId: b.master.id }); push({ name: "pickTime" }); }}
          className="card press accent mt-3 flex w-full items-center justify-center gap-2 py-3.5 text-[15px] font-bold">
          <RotateCcw size={17} /> Записаться снова
        </button>
      )}
    </div>
  );
}
