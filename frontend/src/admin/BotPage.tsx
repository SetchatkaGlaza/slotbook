import { Bot, CheckCircle2, Copy, ExternalLink, Send, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import TelegramPhone from "../components/TelegramPhone";
import { api } from "../lib/api";
import { Btn, Card, Field, inputCls, PageHead, useToast } from "./ui";

type Conf = {
  settings: Record<string, string | number | boolean>; app_url: string; public_url: string; token_from_env: boolean; demo_mode: boolean;
  bot: { enabled: boolean; username: string; error: string; polling: boolean; menu_button: boolean };
};
type Msg = { id: number; chat: string; direction: string; text: string; kind: string; delivered: boolean; error: string; created_at: string };

const KIND: Record<string, string> = {
  created: "Запись создана", admin_created: "Админу: новая запись", reminder24: "Напоминание за сутки", reminder2: "Напоминание за 2 ч",
  cancelled: "Отмена", admin_cancelled: "Админу: отмена", moved: "Перенос", admin_moved: "Админу: перенос", review: "Запрос отзыва",
  thanks: "Спасибо за отзыв", admin_rating: "Админу: низкая оценка", admin_attend: "Админу: клиент придёт", start: "/start", my: "/my",
  confirmed: "Подтверждение", test: "Тест", master: "Мастеру", ask_cancel: "Вопрос об отмене",
};

export default function BotPage() {
  const [c, setC] = useState<Conf | null>(null);
  const [token, setToken] = useState("");
  const [chats, setChats] = useState("");
  const [appUrl, setAppUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Msg[]>([]);
  const toast = useToast();

  const load = useCallback(() => api<Conf>("/api/admin/settings").then((r) => {
    setC(r);
    setToken(String(r.settings.tg_bot_token ?? ""));
    setChats(String(r.settings.tg_admin_chat_ids ?? ""));
    setAppUrl(String(r.settings.mini_app_url ?? ""));
  }), []);
  const loadLog = useCallback(() => api<Msg[]>("/api/admin/bot/messages?limit=60").then(setLog), []);
  useEffect(() => { load(); loadLog(); const t = setInterval(loadLog, 5000); return () => clearInterval(t); }, [load, loadLog]);

  async function save() {
    setBusy(true);
    try {
      const r = await api<{ bot: Conf["bot"] }>("/api/admin/settings", { method: "PATCH", json: { tg_bot_token: token, tg_admin_chat_ids: chats, mini_app_url: appUrl } });
      toast(r.bot.error ? r.bot.error : r.bot.enabled ? `Бот подключён${r.bot.username ? `: @${r.bot.username}` : ""}` : "Сохранено", r.bot.error ? "error" : "ok");
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  async function test() {
    const r = await api<{ sent: number; real: number }>("/api/admin/bot/test", { method: "POST" });
    toast(r.real ? `Тест отправлен в ${r.real} чат(а) Telegram` : "Тест отправлен в демо-чат. Добавьте chat_id, чтобы получать в Telegram");
    loadLog();
  }

  const b = c?.bot;
  const https = (c?.app_url ?? "").startsWith("https://");
  return (
    <div>
      <PageHead title="Telegram-бот" sub="Подключение бота, уведомления администратору и журнал сообщений" />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card>
            <div className="flex items-start gap-4">
              <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${b?.enabled && !b.error ? "bg-emerald-100 text-emerald-600" : "bg-amber-100 text-amber-600"}`}><Bot size={24} /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[17px] font-extrabold">
                  {b?.enabled ? (b.username ? <>Подключён <a href={`https://t.me/${b.username}`} target="_blank" rel="noreferrer" className="text-brand">@{b.username}</a></> : "Токен задан") : "Бот не подключён - работает эмулятор"}
                </p>
                {b?.error ? <p className="mt-0.5 flex items-center gap-1.5 text-[13.5px] font-semibold text-rose-600"><TriangleAlert size={15} />{b.error}</p> : (
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
                    <span className="inline-flex items-center gap-1">{b?.polling ? <CheckCircle2 size={14} className="text-emerald-500" /> : "○"} приём сообщений</span>
                    <span className="inline-flex items-center gap-1">{b?.menu_button ? <CheckCircle2 size={14} className="text-emerald-500" /> : "○"} кнопка «Записаться» в меню</span>
                    <span className="inline-flex items-center gap-1">{https ? <CheckCircle2 size={14} className="text-emerald-500" /> : <TriangleAlert size={14} className="text-amber-500" />} HTTPS для Mini App</span>
                  </div>
                )}
              </div>
            </div>
            <div className="mt-5 grid gap-4">
              <Field label="Токен бота" hint={c?.token_from_env ? "Сейчас токен берётся из .env. Значение здесь важнее" : "Выдаёт @BotFather командой /newbot"}>
                <input className={`${inputCls} font-mono`} value={token} onChange={(e) => setToken(e.target.value)} placeholder="123456789:AA..." />
              </Field>
              <Field label="Chat ID администраторов" hint="Через запятую. Напишите боту /id - он ответит вашим chat_id. Для группы добавьте бота в группу и отправьте /id там">
                <input className={inputCls} value={chats} onChange={(e) => setChats(e.target.value)} placeholder="123456789, -1001234567890" />
              </Field>
              <Field label="Адрес Mini App" hint={<>По умолчанию: <code className="rounded bg-canvas px-1">{c?.public_url}/app</code>. Telegram открывает Mini App только по HTTPS</>}>
                <input className={inputCls} value={appUrl} onChange={(e) => setAppUrl(e.target.value)} placeholder={`${c?.public_url ?? ""}/app`} />
              </Field>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              <Btn kind="primary" busy={busy} onClick={save}>Сохранить и перезапустить бота</Btn>
              <Btn onClick={test}><Send size={15} /> Тестовое уведомление</Btn>
            </div>
          </Card>

          <Card>
            <h2 className="text-[16px] font-extrabold">Как подключить за 5 минут</h2>
            <ol className="mt-3 space-y-3 text-[14px]">
              {[
                <>В Telegram откройте <a className="font-semibold text-brand" href="https://t.me/BotFather" target="_blank" rel="noreferrer">@BotFather</a>, отправьте <code className="rounded bg-canvas px-1">/newbot</code>, задайте имя. Скопируйте токен в поле выше.</>,
                <>Нужен HTTPS-адрес. Для проверки подойдёт временный туннель: <code className="rounded bg-canvas px-1">cloudflared tunnel --url http://localhost:8060</code> выдаст адрес вида <code className="rounded bg-canvas px-1">https://…trycloudflare.com</code>. Укажите его в <code className="rounded bg-canvas px-1">PUBLIC_URL</code> или в поле «Адрес Mini App» с <code className="rounded bg-canvas px-1">/app</code> на конце.</>,
                <>Нажмите «Сохранить». Бот сам настроит команды и кнопку «Записаться» в меню чата.</>,
                <>Напишите боту <code className="rounded bg-canvas px-1">/id</code>, вставьте свой chat_id в поле администраторов, отправьте тестовое уведомление.</>,
                <>Для постоянной работы: свой домен с SSL и <code className="rounded bg-canvas px-1">docker compose up -d</code> на VPS.</>,
              ].map((t, i) => (
                <li key={i} className="flex gap-3"><span className="brand-grad grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[12px] font-bold text-white">{i + 1}</span><span className="leading-relaxed">{t}</span></li>
              ))}
            </ol>
            <div className="mt-4 flex items-center gap-2 rounded-2xl bg-canvas p-3 text-[13px]">
              <span className="text-muted">Текущий адрес Mini App:</span>
              <code className="min-w-0 flex-1 truncate font-semibold">{c?.app_url}</code>
              <button onClick={() => { navigator.clipboard?.writeText(c?.app_url ?? ""); toast("Скопировано"); }} className="text-muted hover:text-ink"><Copy size={15} /></button>
              <a href={c?.app_url} target="_blank" rel="noreferrer" className="text-muted hover:text-ink"><ExternalLink size={15} /></a>
            </div>
          </Card>

          <Card pad={false}>
            <div className="flex items-center justify-between px-5 pb-2 pt-5">
              <h2 className="text-[16px] font-extrabold">Журнал сообщений бота</h2>
              <span className="text-[12.5px] text-muted">последние 60</span>
            </div>
            <div className="scroll-thin max-h-[480px] divide-y divide-line overflow-y-auto">
              {[...log].reverse().map((m) => (
                <div key={m.id} className="flex items-start gap-3 px-5 py-2.5 text-[13px]">
                  <span className="w-12 shrink-0 text-muted tnum">{m.created_at.slice(11, 16)}</span>
                  <span className={`w-36 shrink-0 font-semibold ${m.direction === "in" ? "text-brand" : ""}`}>{m.direction === "in" ? "← от пользователя" : KIND[m.kind] ?? "Сообщение"}</span>
                  <span className="min-w-0 flex-1 truncate text-ink-2">{m.text.replace(/<[^>]+>/g, "").replace(/\n/g, " ")}</span>
                  <span className="w-28 shrink-0 truncate text-right text-[12px] text-muted" title={m.chat}>
                    {m.chat === "demo:admin" ? "демо-админ" : m.chat.startsWith("demo:") ? "демо-клиент" : `tg ${m.chat.slice(3)}`}
                  </span>
                  <span className="w-4 shrink-0" title={m.error || "доставлено"}>{m.error ? <TriangleAlert size={14} className="text-rose-500" /> : <CheckCircle2 size={14} className="text-emerald-500" />}</span>
                </div>
              ))}
              {!log.length && <p className="px-5 py-6 text-[13.5px] text-muted">Пока пусто</p>}
            </div>
          </Card>
        </div>
        <div>
          <p className="mb-3 text-center text-[13px] font-bold text-muted">Демо-чат администратора</p>
          <TelegramPhone chat="demo:admin" title="Студия красоты «Мята»" subtitle="уведомления о записях"
            avatar={<img src="/media/cover.jpg" alt="" className="h-full w-full object-cover" />} input={false} onAction={loadLog} />
        </div>
      </div>
    </div>
  );
}
