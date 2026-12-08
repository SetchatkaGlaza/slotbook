import { Bell, CalendarClock, ExternalLink, FastForward, LayoutDashboard, Send, Star } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import Logo, { LogoMark } from "../components/Logo";
import TelegramPhone from "../components/TelegramPhone";
import { request } from "../lib/api";
import { humanDT } from "../lib/format";
import { ensureDemoUser } from "../lib/tg";

type Latest = { id: number; status: string; start: string; service: string; master: string } | null;

const Salon = () => <img src="/media/cover.jpg" alt="" className="h-full w-full object-cover" />;

export default function Demo() {
  const [user, setUser] = useState<{ id: number; first_name: string } | null>(null);
  const [latest, setLatest] = useState<Latest>(null);
  const [botName, setBotName] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    document.title = "Демо: запись через Telegram Mini App";
    ensureDemoUser().then((d) => setUser(d.user));
    request<{ bot: { username: string } }>("/api/health").then((h) => setBotName(h.bot.username)).catch(() => {});
  }, []);

  const loadLatest = useCallback(() => {
    if (user) request<Latest>(`/api/demo/latest?user_id=${user.id}`).then(setLatest).catch(() => {});
  }, [user]);
  useEffect(() => {
    loadLatest();
    const t = setInterval(loadLatest, 3000);
    return () => clearInterval(t);
  }, [loadLatest]);

  async function sim(kind: string) {
    if (!latest || !user) return;
    await request("/api/demo/simulate", { json: { booking_id: latest.id, user_id: user.id, kind } });
    setNote(kind === "review" ? "Визит отмечен как состоявшийся, бот попросил оценку" : "Напоминание отправлено в чат клиента");
    setTimeout(() => setNote(""), 3000);
    loadLatest();
  }

  const active = latest && (latest.status === "confirmed" || latest.status === "pending");
  return (
    <div className="min-h-screen bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between px-5">
          <Link to="/"><Logo /></Link>
          <nav className="flex items-center gap-2 text-sm font-semibold">
            <Link to="/" className="hidden rounded-xl px-3 py-2 text-muted hover:bg-slate-100 sm:block">О проекте</Link>
            <a href="/app" target="_blank" className="hidden rounded-xl px-3 py-2 text-muted hover:bg-slate-100 sm:block">Mini App отдельно</a>
            <Link to="/admin" className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-white hover:bg-ink-2">
              <LayoutDashboard size={16} /> Админка
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[1240px] px-5 py-8">
        <div className="mb-8 max-w-[720px]">
          <p className="text-sm font-bold uppercase tracking-wider text-brand">Живое демо</p>
          <h1 className="mt-1 text-[32px] font-extrabold leading-tight tracking-tight">Запишитесь в салон, как клиент в Telegram</h1>
          <p className="mt-2 text-[15.5px] text-muted">
            Слева - Telegram клиента: запустите бота и нажмите «Записаться». Откроется Mini App. Справа - телефон администратора:
            туда сразу придёт уведомление. Всё работает по-настоящему, только вместо Telegram - эмулятор.
          </p>
        </div>

        <div className="grid items-start gap-8 lg:grid-cols-[360px_1fr_360px]">
          <div>
            <p className="mb-3 text-center text-sm font-bold text-muted">📱 Telegram клиента</p>
            {user && (
              <TelegramPhone chat={`demo:${user.id}`} userId={user.id} firstName={user.first_name} title="Студия красоты «Мята»"
                subtitle="бот" avatar={<Salon />} menuButton onAction={loadLatest} />
            )}
          </div>

          <div className="space-y-4 lg:pt-9">
            <div className="rounded-3xl border border-line bg-white p-5 shadow-card">
              <h2 className="flex items-center gap-2 text-[16px] font-extrabold"><FastForward size={18} className="text-brand" /> Промотать время</h2>
              <p className="mt-1 text-[13.5px] text-muted">
                Напоминания приходят за сутки и за 2 часа, запрос отзыва - после визита. Чтобы не ждать, отправьте их сейчас для вашей последней записи.
              </p>
              {latest ? (
                <div className="mt-3 rounded-2xl bg-canvas p-3 text-[13.5px]">
                  <p className="font-bold">#{latest.id} · {latest.service}</p>
                  <p className="text-muted">{humanDT(latest.start)} · {latest.master}</p>
                  {!active && <p className="mt-1 font-semibold text-muted">Статус: {latest.status === "cancelled" ? "отменена" : latest.status === "done" ? "визит состоялся" : latest.status}</p>}
                </div>
              ) : (
                <p className="mt-3 rounded-2xl bg-canvas p-3 text-[13.5px] text-muted">Сначала запишитесь через Mini App слева.</p>
              )}
              <div className="mt-3 grid gap-2">
                <button disabled={!active} onClick={() => sim("remind24")} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-left text-[14px] font-semibold hover:bg-slate-50 disabled:opacity-40">
                  <Bell size={16} className="text-brand" /> Напоминание за сутки
                </button>
                <button disabled={!active} onClick={() => sim("remind2")} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-left text-[14px] font-semibold hover:bg-slate-50 disabled:opacity-40">
                  <CalendarClock size={16} className="text-brand" /> Напоминание за 2 часа
                </button>
                <button disabled={!latest || latest.status === "cancelled"} onClick={() => sim("review")} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-left text-[14px] font-semibold hover:bg-slate-50 disabled:opacity-40">
                  <Star size={16} className="text-amber-500" /> Визит прошёл: попросить оценку
                </button>
              </div>
              {note && <p className="fade mt-2 text-[13px] font-semibold text-emerald-600">✓ {note}</p>}
            </div>

            <div className="rounded-3xl border border-line bg-white p-5 shadow-card">
              <h2 className="text-[16px] font-extrabold">Что попробовать</h2>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[13.5px] text-ink-2">
                <li>Запустите бота и откройте Mini App кнопкой «Записаться».</li>
                <li>Выберите услугу, мастера или «Любой мастер», дату и время.</li>
                <li>Посмотрите уведомление администратору справа и запись в <Link to="/admin/calendar" className="font-semibold text-brand">календаре админки</Link>.</li>
                <li>Перенесите запись из сообщения бота или отмените её кнопкой «Отменить».</li>
                <li>Промотайте время и ответьте «Приду» на напоминание.</li>
              </ol>
            </div>

            <div className="rounded-3xl bg-ink p-5 text-white">
              <div className="flex items-center gap-2"><LogoMark size={26} /><h2 className="text-[16px] font-extrabold">В настоящем Telegram</h2></div>
              {botName ? (
                <>
                  <p className="mt-2 text-[13.5px] text-white/75">Бот подключён: тот же сервис отвечает в Telegram, Mini App открывается по HTTPS.</p>
                  <a href={`https://t.me/${botName}`} target="_blank" rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#3a8bd6] px-4 py-2.5 text-[14px] font-bold hover:bg-[#2f7bc4]">
                    <Send size={16} /> @{botName} <ExternalLink size={14} />
                  </a>
                </>
              ) : (
                <p className="mt-2 text-[13.5px] text-white/75">
                  Подключается за 5 минут: токен от @BotFather и HTTPS-адрес (туннель или домен). Инструкция - в админке, раздел «Telegram-бот».
                </p>
              )}
            </div>
          </div>

          <div>
            <p className="mb-3 text-center text-sm font-bold text-muted">🔔 Telegram администратора</p>
            <TelegramPhone chat="demo:admin" title="Студия красоты «Мята»" subtitle="уведомления о записях" avatar={<Salon />} input={false} onAction={loadLatest} />
          </div>
        </div>
      </main>
    </div>
  );
}
