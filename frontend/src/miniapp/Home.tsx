import { CalendarPlus, ChevronRight, Clock, MapPin, Navigation, Phone, Star } from "lucide-react";
import { humanDate, hm, rub } from "../lib/format";
import * as tg from "../lib/tg";
import { useApp } from "./store";
import { Avatar, CatIcon, Rating, Row, Section } from "./ui";

export default function Home() {
  const { boot, push, setDraft } = useApp();
  const { salon, masters, categories, upcoming } = boot;
  const rated = masters.filter((m) => m.rating);
  const reviews = rated.reduce((a, m) => a + m.reviews, 0);
  const avg = reviews ? rated.reduce((a, m) => a + (m.rating ?? 0) * m.reviews, 0) / reviews : 0;
  const next = upcoming[0];

  function start() {
    setDraft({});
    push({ name: "services", p: { flow: true } });
  }

  return (
    <div className="stagger -mx-4">
      <div className="relative h-[230px] overflow-hidden">
        <img src="/media/cover.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 px-5 pb-5 text-white">
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-[12px] font-bold backdrop-blur">
            <Star size={13} className="fill-amber-300 text-amber-300" />
            {avg ? avg.toFixed(1).replace(".", ",") : "5,0"} · {reviews} отзывов
          </div>
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">{salon.salon_name}</h1>
          <p className="mt-0.5 flex items-center gap-1 text-[13px] text-white/85"><MapPin size={13} /> {salon.salon_address}</p>
        </div>
      </div>

      <div className="px-4">
        {next && (
          <button onClick={() => push({ name: "booking", p: { id: next.id } })}
            className="card press mt-4 flex w-full items-center gap-3 p-4 text-left">
            <Avatar name={next.master.name} photo={next.master.photo} color={next.master.color} size={52} ring />
            <div className="min-w-0 flex-1">
              <p className="accent text-[12px] font-bold uppercase tracking-wide">
                {next.status === "pending" ? "Ждёт подтверждения" : "Ваша запись"}
              </p>
              <p className="text-[18px] font-extrabold leading-tight">{humanDate(next.start, boot.today)}, {hm(next.start)}</p>
              <p className="hint truncate text-[13px]">{next.service.name} · {next.master.name.split(" ")[0]}</p>
            </div>
            <ChevronRight className="hint" size={20} />
          </button>
        )}

        <button onClick={start} className="press mt-4 flex w-full items-center gap-4 rounded-[22px] p-4 text-left text-white"
          style={{ background: "linear-gradient(135deg, var(--ma-accent) 0%, #12b8a0 55%, #3fc9b4 100%)", boxShadow: "0 14px 30px -14px var(--ma-accent)" }}>
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white/20"><CalendarPlus size={24} /></span>
          <span className="flex-1">
            <span className="block text-[18px] font-extrabold">Записаться онлайн</span>
            <span className="block text-[13px] text-white/85">Услуга, мастер и время за минуту</span>
          </span>
          <ChevronRight size={22} />
        </button>

        <Section title="Услуги" action={<button className="accent text-sm font-semibold" onClick={start}>Все</button>}>
          <div className="grid grid-cols-2 gap-2.5">
            {categories.map((c) => (
              <button key={c.id} onClick={() => { setDraft({}); push({ name: "services", p: { flow: true, cat: c.id } }); }}
                className="card press flex flex-col items-start gap-3 p-3.5 text-left">
                <CatIcon icon={c.icon} />
                <span>
                  <span className="block text-[15px] font-bold leading-tight">{c.name}</span>
                  <span className="hint text-[12.5px]">от {rub(Math.min(...c.services.map((s) => s.min_price)))}</span>
                </span>
              </button>
            ))}
          </div>
        </Section>

        <Section title="Мастера" action={<button className="accent text-sm font-semibold" onClick={() => push({ name: "masters" })}>Все</button>}>
          <div className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
            {masters.map((m) => (
              <button key={m.id} onClick={() => push({ name: "master", p: { id: m.id } })}
                className="card press w-[138px] shrink-0 overflow-hidden text-left">
                <img src={m.photo} alt={m.name} className="aspect-square w-full object-cover" loading="lazy" />
                <div className="p-2.5">
                  <p className="truncate text-[14px] font-bold">{m.name.split(" ")[0]}</p>
                  <p className="hint line-clamp-1 text-[12px]">{m.title}</p>
                  <div className="mt-1"><Rating value={m.rating} small /></div>
                </div>
              </button>
            ))}
          </div>
        </Section>

        <Section title="Контакты">
          <div className="card divide-y line overflow-hidden">
            <Row icon={<Navigation size={18} className="accent" />} label="Адрес" value={salon.salon_address}
              onClick={() => tg.openLink(`https://yandex.ru/maps/?text=${encodeURIComponent(salon.salon_address)}`)}
              right={<span className="accent text-[13px] font-semibold">Маршрут</span>} />
            <Row icon={<Phone size={18} className="accent" />} label="Телефон" value={salon.salon_phone}
              onClick={() => tg.openLink(`tel:${salon.salon_phone.replace(/[^\d+]/g, "")}`)} />
            <Row icon={<Clock size={18} className="accent" />} label="Часы работы" value="Ежедневно 9:00-21:00" />
          </div>
          {salon.salon_about && <p className="hint mt-3 px-1 text-[13px] leading-relaxed">{salon.salon_about}</p>}
        </Section>
      </div>
    </div>
  );
}
