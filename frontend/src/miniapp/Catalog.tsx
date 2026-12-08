import { Award, ChevronRight, Clock, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { duration, plural, rub } from "../lib/format";
import type { ServiceT } from "../lib/types";
import { useApp } from "./store";
import { Avatar, CatIcon, Rating, TopBar, useMainButton } from "./ui";

function priceLabel(s: ServiceT, masterId?: number) {
  const o = masterId ? s.offers.find((x) => x.master_id === masterId) : undefined;
  const p = o ? o.price : s.min_price;
  const many = !o && new Set(s.offers.map((x) => x.price)).size > 1;
  return `${s.price_from || many ? "от " : ""}${rub(p)}`;
}

export function ServicesScreen({ cat, nested }: { cat?: number; nested?: boolean }) {
  const { boot, push, back, draft, setDraft, master } = useApp();
  const [q, setQ] = useState("");
  const [active, setActive] = useState<number | null>(null);
  const refs = useRef<Record<number, HTMLElement | null>>({});
  const fixed = draft.fixedMaster;
  const fm = master(fixed);

  const cats = useMemo(() => boot.categories.map((c) => ({
    ...c,
    services: c.services.filter((s) => (!fixed || s.offers.some((o) => o.master_id === fixed))
      && (!q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase()))),
  })).filter((c) => c.services.length), [boot, fixed, q]);

  useEffect(() => {
    if (cat) setTimeout(() => jump(cat), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat]);

  function pick(s: ServiceT) {
    const only = s.offers.length === 1 ? s.offers[0].master_id : undefined;
    const mid = fixed ?? only;
    setDraft((d) => ({ ...d, serviceId: s.id, masterId: mid, date: undefined, time: undefined }));
    push({ name: mid ? "pickTime" : "pickMaster" });
  }

  function jump(id: number) {
    setActive(id);
    const el = refs.current[id];
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 110, behavior: "smooth" });
  }

  return (
    <div>
      <TopBar title={fm ? `Услуги: ${fm.name.split(" ")[0]}` : "Выберите услугу"} subtitle={fm ? fm.title : undefined}
        onBack={nested ? back : undefined} />
      <div className="relative mb-3">
        <Search size={18} className="hint absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Поиск услуги"
          className="card h-11 w-full rounded-2xl !bg-[var(--ma-card)] pl-10 pr-4 text-[15px] outline-none" />
      </div>
      {!q && (
        <div className="no-scrollbar sticky top-[52px] z-10 -mx-4 mb-1 flex gap-2 overflow-x-auto px-4 py-2"
          style={{ background: "var(--ma-bg)" }}>
          {cats.map((c) => (
            <button key={c.id} onClick={() => jump(c.id)}
              className={`press shrink-0 rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold ${active === c.id ? "bg-accent" : "card"}`}>
              {c.name}
            </button>
          ))}
        </div>
      )}
      {cats.map((c) => (
        <section key={c.id} ref={(el) => { refs.current[c.id] = el; }} className="mt-3">
          <div className="mb-2 flex items-center gap-2 px-1">
            <CatIcon icon={c.icon} size={30} />
            <h2 className="text-[17px] font-extrabold">{c.name}</h2>
          </div>
          <div className="card divide-y line overflow-hidden">
            {c.services.map((s) => {
              const o = fixed ? s.offers.find((x) => x.master_id === fixed) : undefined;
              return (
                <button key={s.id} onClick={() => pick(s)} className="press flex w-full items-center gap-3 px-4 py-3.5 text-left">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15.5px] font-bold leading-snug">{s.name}</p>
                    {s.description && <p className="hint mt-0.5 line-clamp-2 text-[13px] leading-snug">{s.description}</p>}
                    <p className="mt-1.5 flex items-center gap-3 text-[13px]">
                      <span className="hint inline-flex items-center gap-1"><Clock size={13} />{duration(o?.duration ?? s.duration)}</span>
                      <span className="font-bold">{priceLabel(s, fixed)}</span>
                    </p>
                  </div>
                  <ChevronRight size={18} className="hint shrink-0" />
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {!cats.length && <p className="hint py-10 text-center">Ничего не нашлось</p>}
    </div>
  );
}

export function MastersScreen() {
  const { boot, push } = useApp();
  return (
    <div>
      <TopBar title="Мастера" subtitle={`${boot.masters.length} ${plural(boot.masters.length, "специалист", "специалиста", "специалистов")}`} />
      <div className="stagger space-y-2.5">
        {boot.masters.map((m) => (
          <button key={m.id} onClick={() => push({ name: "master", p: { id: m.id } })}
            className="card press flex w-full items-center gap-3.5 p-3.5 text-left">
            <Avatar name={m.name} photo={m.photo} color={m.color} size={64} />
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-bold">{m.name}</p>
              <p className="hint text-[13px]">{m.title}</p>
              <div className="mt-1 flex items-center gap-3">
                <Rating value={m.rating} count={m.reviews} small />
                <span className="hint text-xs">стаж {m.experience} {plural(m.experience, "год", "года", "лет")}</span>
              </div>
            </div>
            <ChevronRight size={18} className="hint" />
          </button>
        ))}
      </div>
    </div>
  );
}

export function MasterScreen({ id }: { id: number }) {
  const { boot, back, push, master, setDraft } = useApp();
  const m = master(id);
  const services = useMemo(() => boot.categories.flatMap((c) => c.services).filter((s) => m && s.offers.some((o) => o.master_id === m.id)), [boot, m]);
  useMainButton(m ? { text: `Записаться к ${m.name.split(" ")[0]}`, onClick: () => {
    setDraft({ fixedMaster: m.id, masterId: m.id });
    push({ name: "services", p: { flow: true } });
  } } : null);
  if (!m) return null;
  return (
    <div>
      <TopBar title={m.name} onBack={back} />
      <div className="card overflow-hidden">
        <img src={m.photo} alt={m.name} className="aspect-[4/3] w-full object-cover object-top" />
        <div className="p-4">
          <h2 className="text-[21px] font-extrabold">{m.name}</h2>
          <p className="hint text-[14px]">{m.title}</p>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl py-2" style={{ background: "var(--ma-bg)" }}>
              <Rating value={m.rating} />
              <p className="hint text-[11.5px]">рейтинг</p>
            </div>
            <div className="rounded-2xl py-2" style={{ background: "var(--ma-bg)" }}>
              <p className="text-sm font-bold">{m.reviews}</p>
              <p className="hint text-[11.5px]">{plural(m.reviews, "отзыв", "отзыва", "отзывов")}</p>
            </div>
            <div className="rounded-2xl py-2" style={{ background: "var(--ma-bg)" }}>
              <p className="inline-flex items-center gap-1 text-sm font-bold"><Award size={14} className="accent" />{m.experience} {plural(m.experience, "год", "года", "лет")}</p>
              <p className="hint text-[11.5px]">стаж</p>
            </div>
          </div>
          {m.bio && <p className="mt-3 text-[14.5px] leading-relaxed">{m.bio}</p>}
        </div>
      </div>
      <h3 className="mb-2 mt-5 px-1 text-[17px] font-extrabold">Услуги и цены</h3>
      <div className="card divide-y line overflow-hidden">
        {services.map((s) => {
          const o = s.offers.find((x) => x.master_id === m.id)!;
          return (
            <button key={s.id} className="press flex w-full items-center gap-3 px-4 py-3 text-left"
              onClick={() => { setDraft({ fixedMaster: m.id, masterId: m.id, serviceId: s.id }); push({ name: "pickTime" }); }}>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold">{s.name}</p>
                <p className="hint text-[12.5px]">{duration(o.duration)}</p>
              </div>
              <span className="text-[14.5px] font-bold">{s.price_from ? "от " : ""}{rub(o.price)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
