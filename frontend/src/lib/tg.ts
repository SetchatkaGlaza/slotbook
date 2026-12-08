/* Обёртка над Telegram WebApp.
 *
 * В Telegram используются настоящие MainButton, BackButton, вибрация, тема и подписанный initData.
 * В обычном браузере (демо-режим) те же функции рисуются самим приложением, а initData
 * подписывает сервер для тестового пользователя - проверка на бэкенде идёт тем же кодом. */
import { request } from "./api";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WA = any;
declare global {
  interface Window { Telegram?: { WebApp?: WA } }
}

export const wa: WA | undefined = window.Telegram?.WebApp;
export const inTelegram = !!wa?.initData;
export const embedded = window.parent !== window;   // открыт внутри эмулятора на странице /demo

const DEMO_KEY = "sb_demo_user";
type DemoUser = { init_data: string; user: { id: number; first_name: string }; ts: number };

export function demoUser(): DemoUser | null {
  try {
    const d = JSON.parse(localStorage.getItem(DEMO_KEY) ?? "null") as DemoUser | null;
    return d && Date.now() - d.ts < 20 * 3600 * 1000 ? d : null;
  } catch {
    return null;
  }
}

export async function ensureDemoUser(firstName = "Гость"): Promise<DemoUser> {
  const cur = demoUser();
  if (cur) return cur;
  let prevId: number | undefined;
  try { prevId = JSON.parse(localStorage.getItem(DEMO_KEY) ?? "null")?.user?.id; } catch { /* пусто */ }
  const r = await request<{ init_data: string; user: { id: number; first_name: string } }>("/api/demo/init", {
    json: { user_id: prevId, first_name: firstName },
  });
  const d = { ...r, ts: Date.now() };
  localStorage.setItem(DEMO_KEY, JSON.stringify(d));
  return d;
}

let initData = "";
export async function getInitData(): Promise<string> {
  if (initData) return initData;
  if (inTelegram) initData = wa.initData;
  else initData = (await ensureDemoUser()).init_data;
  return initData;
}

export async function tgApi<T>(url: string, opts: { method?: string; json?: unknown } = {}): Promise<T> {
  const data = await getInitData();
  return request<T>(url, { ...opts, headers: { "X-Telegram-Init-Data": data } });
}

export function setup() {
  if (!inTelegram) return;
  wa.ready();
  wa.expand();
  try { wa.disableVerticalSwipes?.(); } catch { /* старые клиенты */ }
}

export const isDark = () => (inTelegram ? wa.colorScheme === "dark" : window.matchMedia?.("(prefers-color-scheme: dark)").matches && !embedded);

export function setColors(bg: string) {
  if (!inTelegram) return;
  try {
    wa.setHeaderColor?.(bg);
    wa.setBackgroundColor?.(bg);
    wa.setBottomBarColor?.(bg);
  } catch { /* старые версии */ }
}

export function haptic(kind: "light" | "medium" | "success" | "error" | "warning" | "select" = "light") {
  const h = wa?.HapticFeedback;
  if (!inTelegram || !h) return;
  if (kind === "select") h.selectionChanged();
  else if (kind === "success" || kind === "error" || kind === "warning") h.notificationOccurred(kind);
  else h.impactOccurred(kind);
}

export function close() {
  if (inTelegram) wa.close();
  else if (embedded) window.parent.postMessage({ type: "sb-close" }, "*");
}

export function openLink(url: string) {
  if (inTelegram) wa.openLink(url);
  else window.open(url, "_blank", "noopener");
}

/** Подтверждение: в Telegram - нативный диалог, в браузере - свой (через событие для приложения). */
export function confirmDialog(message: string): Promise<boolean> {
  if (inTelegram && wa.isVersionAtLeast?.("6.2")) {
    return new Promise((res) => wa.showConfirm(message, (ok: boolean) => res(ok)));
  }
  return new Promise((res) => window.dispatchEvent(new CustomEvent("sb-confirm", { detail: { message, res } })));
}

export function alertDialog(message: string): Promise<void> {
  if (inTelegram && wa.isVersionAtLeast?.("6.2")) {
    return new Promise((res) => wa.showAlert(message, () => res()));
  }
  return new Promise((res) => window.dispatchEvent(new CustomEvent("sb-confirm", { detail: { message, res, alert: true } })));
}

/** Запрос номера телефона из Telegram. Возвращает номер, если клиент согласился и Telegram его вернул. */
export function requestContact(): Promise<string | null> {
  if (inTelegram && wa.isVersionAtLeast?.("6.9")) {
    return new Promise((res) => {
      wa.requestContact((ok: boolean, resp: { responseUnsafe?: { contact?: { phone_number?: string } } }) => {
        if (!ok) return res(null);
        res(resp?.responseUnsafe?.contact?.phone_number ?? "");
      });
    });
  }
  return confirmDialog("Поделиться номером телефона из Telegram?\n\nДемо: подставим тестовый номер").then((ok) =>
    ok ? "+7 999 123-45-67" : null);
}

export const supportsNativeButtons = () => inTelegram && wa.isVersionAtLeast?.("6.1");

/** Параметр маршрута при открытии: /app?r=booking/12 */
export function startRoute(): string {
  const q = new URLSearchParams(location.search).get("r");
  const sp = wa?.initDataUnsafe?.start_param as string | undefined;   // t.me/bot/app?startapp=booking-12
  return q || (sp ? sp.replace(/-/g, "/") : "");
}
