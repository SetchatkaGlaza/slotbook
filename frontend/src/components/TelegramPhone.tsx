import { ArrowLeft, Check, CheckCheck, Mic, MoreVertical, Paperclip, Send, Smile, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { request } from "../lib/api";
import { tgHtml } from "../lib/format";

type Btn = { text: string; callback_data?: string; url?: string; web_app?: { url: string } };
type Msg = { id: number; direction: "in" | "out"; text: string; buttons: Btn[][]; created_at: string; kind: string };

type Props = {
  chat: string;
  userId?: number;
  firstName?: string;
  title: string;
  subtitle: string;
  avatar: React.ReactNode;
  input?: boolean;
  menuButton?: boolean;
  onAction?: () => void;
};

/** Чат Telegram в браузере. Сообщения, кнопки и Mini App работают через тот же код, что и настоящий бот. */
export default function TelegramPhone({ chat, userId, firstName, title, subtitle, avatar, input = true, menuButton, onAction }: Props) {
  const [msgs, setMsgs] = useState<Msg[] | null>(null);
  const [text, setText] = useState("");
  const [toast, setToast] = useState("");
  const [app, setApp] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const q = `chat=${encodeURIComponent(chat)}${userId ? `&user_id=${userId}` : ""}`;

  const load = useCallback(() => request<Msg[]>(`/api/demo/chat?${q}`).then(setMsgs).catch(() => {}), [q]);
  useEffect(() => {
    load();
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    const id = msgs?.length ? msgs[msgs.length - 1].id : 0;
    if (id !== last.current) {
      last.current = id;
      requestAnimationFrame(() => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" }));
    }
  }, [msgs]);
  useEffect(() => {
    const f = (e: MessageEvent) => { if (e.data?.type === "sb-close") { setApp(null); load(); onAction?.(); } };
    window.addEventListener("message", f);
    return () => window.removeEventListener("message", f);
  }, [load, onAction]);

  function flash(t: string) {
    if (!t) return;
    setToast(t);
    setTimeout(() => setToast(""), 2400);
  }

  async function send(t: string) {
    if (!t.trim()) return;
    setText("");
    await request("/api/demo/chat/send", { json: { chat, user_id: userId, first_name: firstName, text: t } });
    load();
  }

  async function press(m: Msg, b: Btn) {
    if (b.web_app) {
      const u = new URL(b.web_app.url, location.origin);
      setApp(u.pathname + u.search);
      return;
    }
    if (b.url) { window.open(b.url, "_blank", "noopener"); return; }
    if (!b.callback_data) return;
    const r = await request<{ toast: string }>("/api/demo/chat/press", { json: { chat, user_id: userId, message_id: m.id, data: b.callback_data } });
    flash(r.toast);
    load();
    onAction?.();
  }

  const empty = msgs !== null && msgs.length === 0;
  return (
    <div className="relative mx-auto h-[720px] w-[360px] shrink-0 rounded-[46px] border-[10px] border-[#1b1d22] bg-[#1b1d22] shadow-[0_30px_80px_-30px_rgba(15,23,42,.55)]">
      <div className="absolute left-1/2 top-2 z-30 h-[22px] w-[96px] -translate-x-1/2 rounded-full bg-black" />
      <div className="relative flex h-full flex-col overflow-hidden rounded-[36px] bg-white">
        <div className="flex h-9 shrink-0 items-end justify-between bg-[#517da2] px-6 pb-1 text-[12px] font-semibold text-white">
          <span>9:41</span><span>●●● 5G</span>
        </div>
        <div className="flex shrink-0 items-center gap-3 bg-[#517da2] px-3 pb-2.5 text-white">
          <ArrowLeft size={20} />
          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full">{avatar}</div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-bold leading-tight">{title}</p>
            <p className="truncate text-[12px] text-white/75">{subtitle}</p>
          </div>
          <MoreVertical size={20} />
        </div>

        <div ref={box} className="tg-bg scroll-thin flex-1 space-y-1.5 overflow-y-auto px-2.5 py-3">
          {msgs === null && <p className="mt-20 text-center text-sm text-white/80">Загрузка…</p>}
          {empty && (
            <div className="mx-auto mt-16 max-w-[260px] rounded-2xl bg-black/25 p-4 text-center text-[13px] text-white backdrop-blur">
              {input ? <>Это бот салона. Нажмите <b>«Запустить»</b>, как при первом открытии бота в Telegram.</> :
                <>Сюда придут уведомления о новых записях, переносах и отменах.</>}
            </div>
          )}
          {msgs?.map((m) => (
            <div key={m.id} className={`flex flex-col ${m.direction === "in" ? "items-end" : "items-start"}`}>
              <div className={`relative max-w-[86%] rounded-2xl px-3 py-2 text-[13.5px] leading-[1.38] shadow-sm ${m.direction === "in" ? "rounded-br-md bg-[#e1fec6]" : "rounded-bl-md bg-white"}`}>
                <span className="[&_b]:font-bold [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_s]:opacity-60" dangerouslySetInnerHTML={{ __html: tgHtml(m.text) }} />
                <span className="ml-2 inline-flex translate-y-1 items-center gap-0.5 float-right text-[10.5px] text-slate-400">
                  {m.created_at.slice(11, 16)}
                  {m.direction === "in" && <CheckCheck size={13} className="text-emerald-500" />}
                </span>
              </div>
              {m.buttons?.length > 0 && (
                <div className="mt-1 w-[86%] space-y-1">
                  {m.buttons.map((row, i) => (
                    <div key={i} className="flex gap-1">
                      {row.map((b, j) => (
                        <button key={j} onClick={() => press(m, b)}
                          className="relative flex-1 truncate rounded-xl bg-black/20 px-2 py-2 text-center text-[12.5px] font-semibold text-white backdrop-blur transition hover:bg-black/30">
                          {b.text}
                          {(b.web_app || b.url) && <span className="absolute right-1.5 top-1 text-[9px] opacity-80">↗</span>}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>

        {input && (empty ? (
          <button onClick={() => send("/start")} className="h-14 shrink-0 bg-white text-[15px] font-bold uppercase tracking-wide text-[#3a8bd6] hover:bg-slate-50">
            Запустить
          </button>
        ) : (
          <div className="flex shrink-0 items-center gap-2 border-t border-slate-200 bg-white px-2 py-2">
            {menuButton && (
              <button onClick={() => setApp("/app")} className="shrink-0 rounded-lg bg-[#3a8bd6] px-2.5 py-1.5 text-[12.5px] font-bold text-white">
                Записаться
              </button>
            )}
            <Smile size={22} className="shrink-0 text-slate-400" />
            <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send(text)}
              placeholder="Сообщение" className="min-w-0 flex-1 bg-transparent text-[14px] outline-none" />
            {text ? <button onClick={() => send(text)}><Send size={21} className="text-[#3a8bd6]" /></button>
              : <><Paperclip size={21} className="shrink-0 text-slate-400" /><Mic size={21} className="shrink-0 text-slate-400" /></>}
          </div>
        ))}
        {!input && <div className="h-3 shrink-0 bg-white" />}

        {toast && (
          <div className="fade absolute inset-x-6 top-28 z-30 flex items-center gap-2 rounded-xl bg-black/80 px-3 py-2.5 text-[13px] font-medium text-white">
            <Check size={16} className="shrink-0 text-emerald-400" /> {toast}
          </div>
        )}

        {app && (
          <div className="sheet-up absolute inset-0 z-40 flex flex-col bg-white">
            <div className="flex h-9 shrink-0 items-end justify-between bg-white px-6 pb-1 text-[12px] font-semibold text-slate-900">
              <span>9:41</span><span>●●● 5G</span>
            </div>
            <div className="flex shrink-0 items-center gap-2 border-b border-slate-100 px-3 pb-2">
              <button onClick={() => { setApp(null); load(); }} className="flex items-center gap-1 text-[14px] font-semibold text-[#3a8bd6]">
                <X size={18} /> Закрыть
              </button>
              <div className="flex-1 text-center">
                <p className="text-[14px] font-bold leading-tight">{title}</p>
                <p className="text-[11px] text-slate-400">мини-приложение</p>
              </div>
              <MoreVertical size={18} className="text-slate-400" />
            </div>
            <iframe src={app} title="Mini App" className="w-full flex-1 border-0" />
          </div>
        )}
      </div>
    </div>
  );
}
