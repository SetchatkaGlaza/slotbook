import { CalendarDays, House, Sparkles, UsersRound } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Boot } from "../lib/types";
import * as tg from "../lib/tg";
import { BookingScreen, MyScreen } from "./Bookings";
import { MasterScreen, MastersScreen, ServicesScreen } from "./Catalog";
import { ConfirmScreen, PickMasterScreen, PickTimeScreen, SuccessScreen } from "./Flow";
import Home from "./Home";
import { AppCtx, type Ctx, type Draft, type Route } from "./store";
import { FakeMainButton, MBContext, Spinner, type MB } from "./ui";

const TABS = [
  { name: "home", label: "Главная", icon: House },
  { name: "services", label: "Услуги", icon: Sparkles },
  { name: "masters", label: "Мастера", icon: UsersRound },
  { name: "my", label: "Записи", icon: CalendarDays },
] as const;

function initialStack(): Route[] {
  const r = tg.startRoute();
  const m = r.match(/^booking\/(\d+)/);
  if (m) return [{ name: "my" }, { name: "booking", p: { id: Number(m[1]) } }];
  if (r === "my") return [{ name: "my" }];
  return [{ name: "home" }];
}

export default function MiniApp() {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [error, setError] = useState("");
  const [stack, setStack] = useState<Route[]>(initialStack);
  const [draft, setDraft] = useState<Draft>({});
  const [toastMsg, setToastMsg] = useState<{ text: string; kind: string } | null>(null);
  const [dialog, setDialog] = useState<{ message: string; res: (v: boolean) => void; alert?: boolean } | null>(null);
  const dark = useMemo(() => tg.isDark(), []);

  // главная кнопка: нативная в Telegram, своя в браузере
  const [mb, setMbVisual] = useState<MB>(null);
  const mbRef = useRef<MB>(null);
  const setMb = useCallback((s: MB) => {
    mbRef.current = s;
    setMbVisual((prev) => {
      if (!s) return null;
      if (prev && prev.text === s.text && prev.enabled === s.enabled && prev.progress === s.progress) return prev;
      return s;
    });
  }, []);
  const native = tg.supportsNativeButtons();

  useEffect(() => {
    tg.setup();
    document.title = "Запись онлайн";
    if (!native) return;
    const btn = tg.wa.MainButton;
    const back = tg.wa.BackButton;
    const onMain = () => mbRef.current?.onClick();
    const onBack = () => window.dispatchEvent(new Event("sb-back"));
    btn.onClick(onMain);
    back.onClick(onBack);
    return () => { btn.offClick(onMain); back.offClick(onBack); };
  }, [native]);

  useEffect(() => {
    if (!native) return;
    const btn = tg.wa.MainButton;
    if (!mb) { btn.hideProgress(); btn.hide(); return; }
    btn.setParams({ text: mb.text, color: dark ? "#2cc5ae" : "#0fa894", text_color: "#ffffff",
      is_active: mb.enabled !== false && !mb.progress, is_visible: true });
    if (mb.progress) btn.showProgress(false); else btn.hideProgress();
  }, [mb, native, dark]);

  useEffect(() => {
    if (!native) return;
    if (stack.length > 1) tg.wa.BackButton.show(); else tg.wa.BackButton.hide();
    // во время оформления записи Telegram спросит подтверждение перед закрытием
    if (stack.some((r) => r.name === "confirm")) tg.wa.enableClosingConfirmation?.();
    else tg.wa.disableClosingConfirmation?.();
  }, [stack, native]);

  useEffect(() => {
    tg.setColors(dark ? "#101418" : "#f3f4f7");
    const onConfirm = (e: Event) => setDialog((e as CustomEvent).detail);
    window.addEventListener("sb-confirm", onConfirm);
    return () => window.removeEventListener("sb-confirm", onConfirm);
  }, [dark]);

  const reload = useCallback(async () => {
    try {
      setBoot(await tg.tgApi<Boot>("/api/app/bootstrap"));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const toast = useCallback((text: string, kind: "error" | "ok" = "error") => {
    setToastMsg({ text, kind });
    tg.haptic(kind === "error" ? "error" : "success");
    setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const push = useCallback((r: Route) => { tg.haptic("light"); setStack((s) => [...s, r]); window.scrollTo(0, 0); }, []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const reset = useCallback((r: Route) => { setStack([r]); window.scrollTo(0, 0); }, []);
  useEffect(() => {
    const f = () => back();
    window.addEventListener("sb-back", f);
    return () => window.removeEventListener("sb-back", f);
  }, [back]);

  const ctx: Ctx | null = useMemo(() => boot && {
    boot, reload, push, back, reset, draft, setDraft, toast,
    service: (id) => boot.categories.flatMap((c) => c.services).find((s) => s.id === id),
    master: (id) => boot.masters.find((m) => m.id === id),
  }, [boot, reload, push, back, reset, draft, toast]);

  const route = stack[stack.length - 1];
  const isTab = stack.length === 1 && TABS.some((t) => t.name === route.name);

  if (!ctx) {
    return (
      <div className={`ma grid place-items-center px-8 text-center ${dark ? "dark" : ""}`}>
        {error ? (
          <div>
            <p className="text-lg font-bold">Не удалось загрузить</p>
            <p className="hint mt-1 text-sm">{error}</p>
            <button onClick={reload} className="bg-accent press mt-4 rounded-xl px-5 py-2.5 font-bold">Повторить</button>
          </div>
        ) : <Spinner className="accent" />}
      </div>
    );
  }

  const screens: Record<string, React.ReactNode> = {
    home: <Home />, services: <ServicesScreen cat={route.p?.cat as number | undefined} nested={stack.length > 1} />, masters: <MastersScreen />, my: <MyScreen />,
    master: <MasterScreen id={Number(route.p?.id)} />, pickMaster: <PickMasterScreen />, pickTime: <PickTimeScreen />,
    confirm: <ConfirmScreen />, success: <SuccessScreen id={Number(route.p?.id)} moved={!!route.p?.moved} />,
    booking: <BookingScreen id={Number(route.p?.id)} />,
  };

  return (
    <AppCtx.Provider value={ctx}>
      <MBContext.Provider value={setMb}>
        <div className={`ma ${dark ? "dark" : ""}`}>
          {ctx.boot.demo && !tg.embedded && (
            <div className="bg-amber-100 px-4 py-1.5 text-center text-[12px] font-semibold text-amber-800">
              Демо в браузере: тестовый клиент, в Telegram всё работает так же
            </div>
          )}
          <main key={stack.length + route.name} className={`page-in mx-auto max-w-[560px] px-4 ${isTab ? "pb-28" : "pb-32"}`}>
            {screens[route.name]}
          </main>
          {isTab && !mb && (
            <nav className="fixed inset-x-0 bottom-0 z-30 border-t line pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
              style={{ background: "color-mix(in srgb, var(--ma-card) 92%, transparent)" }}>
              <div className="mx-auto grid max-w-[560px] grid-cols-4">
                {TABS.map((t) => {
                  const active = route.name === t.name;
                  const I = t.icon;
                  const badge = t.name === "my" && ctx.boot.upcoming.length;
                  return (
                    <button key={t.name} onClick={() => { tg.haptic("select"); reset({ name: t.name }); }}
                      className={`relative flex flex-col items-center gap-0.5 pb-2 pt-2.5 text-[11px] font-semibold ${active ? "accent" : "hint"}`}>
                      <I size={23} strokeWidth={active ? 2.4 : 2} />
                      {t.label}
                      {!!badge && <span className="bg-accent absolute right-[calc(50%-20px)] top-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px]">{badge}</span>}
                    </button>
                  );
                })}
              </div>
            </nav>
          )}
          {!native && <FakeMainButton state={mb} onPress={() => mbRef.current?.onClick()} />}
          {toastMsg && (
            <div className="fade fixed inset-x-4 top-3 z-50 mx-auto max-w-[520px] rounded-2xl px-4 py-3 text-[14px] font-semibold text-white shadow-xl"
              style={{ background: toastMsg.kind === "error" ? "#e5484d" : "#0fa894" }}>{toastMsg.text}</div>
          )}
          {dialog && (
            <div className="fade fixed inset-0 z-50 grid place-items-center bg-black/40 px-8" onClick={() => { dialog.res(false); setDialog(null); }}>
              <div className="card w-full max-w-[320px] overflow-hidden text-center" onClick={(e) => e.stopPropagation()}>
                <p className="whitespace-pre-line px-5 py-5 text-[15px] font-semibold">{dialog.message}</p>
                <div className="flex border-t line">
                  {!dialog.alert && (
                    <button className="hint flex-1 py-3 font-semibold" onClick={() => { dialog.res(false); setDialog(null); }}>Отмена</button>
                  )}
                  <button className="accent flex-1 border-l line py-3 font-bold" onClick={() => { dialog.res(true); setDialog(null); }}>OK</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </MBContext.Provider>
    </AppCtx.Provider>
  );
}
