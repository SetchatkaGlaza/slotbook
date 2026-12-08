import { ArrowRight, Bell, CalendarClock, ChartColumn, Clock3, LayoutDashboard, MousePointerClick, RefreshCcw, ShieldCheck, Smartphone, Star, UsersRound } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import Logo from "../components/Logo";

const FEATURES = [
  { icon: MousePointerClick, title: "Запись за 4 касания", text: "Услуга, мастер или «любой», дата и время, подтверждение. Имя и телефон подставляются из Telegram." },
  { icon: CalendarClock, title: "Честные свободные окна", text: "График мастеров, перерывы, отпуска и длительность услуги. Два клиента не займут одно время." },
  { icon: Bell, title: "Напоминания в чат", text: "За сутки с кнопками «Приду / Перенести / Отменить» и за 2 часа. Меньше неявок без SMS." },
  { icon: RefreshCcw, title: "Перенос и отмена", text: "Клиент сам меняет запись до дедлайна, окно сразу освобождается, администратор получает уведомление." },
  { icon: Star, title: "Отзывы после визита", text: "Через 2 часа бот просит оценку. Низкая оценка сразу приходит администратору." },
  { icon: LayoutDashboard, title: "Календарь салона", text: "День по мастерам, запись по телефону в пару кликов, статусы «пришёл / не пришёл»." },
  { icon: UsersRound, title: "Мастера и услуги", text: "Разные цены и длительность у топ-мастера, недельный график, выходные и отпуск на даты." },
  { icon: ChartColumn, title: "Статистика", text: "Выручка, загрузка мастеров, отмены и неявки, популярные услуги, тепловая карта по часам." },
];

const STEPS = [
  ["Клиент открывает бота", "Кнопка «Записаться» в меню чата открывает Mini App прямо в Telegram, без установки приложений."],
  ["Выбирает время", "Видит только реально свободные окна, с учётом графика мастера и уже занятых записей."],
  ["Салон получает запись", "Администратору и мастеру приходит уведомление, запись появляется в календаре."],
  ["Бот напоминает", "Накануне и за 2 часа. Клиент подтверждает визит или переносит запись в одно касание."],
];

export default function Home() {
  useEffect(() => { document.title = "SlotBook - онлайн-запись в салон через Telegram Mini App"; }, []);
  const [frameKey, setFrameKey] = useState(0);
  useEffect(() => {
    const f = (e: MessageEvent) => e.data?.type === "sb-close" && setFrameKey((k) => k + 1);
    window.addEventListener("message", f);
    return () => window.removeEventListener("message", f);
  }, []);
  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between px-5">
          <Logo />
          <nav className="flex items-center gap-2 text-sm font-semibold">
            <Link to="/admin" className="hidden rounded-xl px-3 py-2 text-muted hover:bg-slate-100 sm:block">Админка</Link>
            <Link to="/demo" className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-4 py-2 text-white hover:bg-ink-2">Открыть демо <ArrowRight size={15} /></Link>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="grid-bg absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="relative mx-auto grid max-w-[1180px] items-center gap-10 px-5 py-14 lg:grid-cols-[1fr_400px]">
          <div className="page-in">
            <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1 text-[13px] font-semibold text-muted">
              <Smartphone size={14} className="text-brand" /> Telegram Mini App + бот + админка
            </span>
            <h1 className="mt-4 text-[44px] font-extrabold leading-[1.05] tracking-tight sm:text-[54px]">
              Онлайн-запись в салон <span className="brand-text">прямо в Telegram</span>
            </h1>
            <p className="mt-5 max-w-[560px] text-[17px] leading-relaxed text-muted">
              Клиент записывается за минуту, не выходя из мессенджера. Салон видит записи в календаре,
              а бот сам напоминает о визите и собирает отзывы. Без звонков, SMS и сторонних агрегаторов.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link to="/demo" className="inline-flex items-center gap-2 rounded-2xl bg-brand px-6 py-3.5 text-[15px] font-bold text-white shadow-lg shadow-brand/25 hover:bg-brand-2">
                Попробовать как клиент <ArrowRight size={17} />
              </Link>
              <Link to="/admin" className="inline-flex items-center gap-2 rounded-2xl border border-line bg-white px-6 py-3.5 text-[15px] font-bold hover:bg-slate-50">
                <LayoutDashboard size={17} /> Админка салона
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-7 gap-y-2 text-[13.5px] font-semibold text-muted">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck size={16} className="text-emerald-500" /> Подпись initData проверяется на сервере</span>
              <span className="inline-flex items-center gap-1.5"><Clock3 size={16} className="text-emerald-500" /> Напоминания за 24 ч и 2 ч</span>
              <span className="inline-flex items-center gap-1.5"><Star size={16} className="text-emerald-500" /> Светлая и тёмная тема Telegram</span>
            </div>
            <p className="mt-6 text-[13px] text-muted">Вход в админку: <b className="text-ink">admin</b> / <b className="text-ink">admin123</b></p>
          </div>
          <div className="mx-auto">
            <div className="relative h-[700px] w-[350px] rounded-[46px] border-[10px] border-[#1b1d22] bg-[#1b1d22] shadow-[0_40px_90px_-30px_rgba(15,23,42,.5)]">
              <div className="absolute left-1/2 top-2 z-10 h-[22px] w-[96px] -translate-x-1/2 rounded-full bg-black" />
              <iframe key={frameKey} src="/app" title="Mini App" className="h-full w-full rounded-[36px] border-0 bg-white" />
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-line bg-canvas py-16">
        <div className="mx-auto max-w-[1180px] px-5">
          <h2 className="text-[30px] font-extrabold tracking-tight">Как это работает</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-4">
            {STEPS.map(([t, d], i) => (
              <div key={t} className="rounded-3xl border border-line bg-white p-5 shadow-card">
                <span className="brand-grad grid h-9 w-9 place-items-center rounded-xl text-[15px] font-extrabold text-white">{i + 1}</span>
                <p className="mt-4 text-[16px] font-bold">{t}</p>
                <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16">
        <div className="mx-auto max-w-[1180px] px-5">
          <h2 className="text-[30px] font-extrabold tracking-tight">Что внутри</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-3xl border border-line p-5 transition hover:-translate-y-0.5 hover:shadow-card">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand"><f.icon size={20} /></span>
                <p className="mt-4 text-[15.5px] font-bold">{f.title}</p>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{f.text}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-2 text-[13px] font-semibold text-muted">
            {["Python 3.11+", "FastAPI", "SQLAlchemy 2", "SQLite / PostgreSQL", "Telegram Bot API", "Telegram WebApp", "React 19", "TypeScript", "Tailwind CSS 4", "Docker"].map((t) => (
              <span key={t} className="rounded-full border border-line bg-canvas px-3 py-1">{t}</span>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-line py-8">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3 px-5 text-[13px] text-muted">
          <Logo size={26} />
          <span>Демо-проект: салон, мастера и клиенты вымышленные. Фото мастеров сгенерированы.</span>
        </div>
      </footer>
    </div>
  );
}
