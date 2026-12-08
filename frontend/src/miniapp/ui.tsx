import { ChevronLeft, Eye, Footprints, Hand, LoaderCircle, Scissors, Sparkles, Star } from "lucide-react";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { initials } from "../lib/format";
import { supportsNativeButtons } from "../lib/tg";

export const ICONS: Record<string, typeof Hand> = { hand: Hand, footprints: Footprints, eye: Eye, scissors: Scissors, sparkles: Sparkles };
export const CAT_TINT: Record<string, string> = {
  hand: "#f472b6", footprints: "#a78bfa", eye: "#fb923c", scissors: "#38bdf8", sparkles: "#34d399",
};

export function CatIcon({ icon, size = 44 }: { icon: string; size?: number }) {
  const I = ICONS[icon] ?? Sparkles;
  const c = CAT_TINT[icon] ?? "#0fa894";
  return (
    <span className="grid shrink-0 place-items-center rounded-2xl" style={{ width: size, height: size, background: `${c}22`, color: c }}>
      <I size={size * 0.46} strokeWidth={2.1} />
    </span>
  );
}

export function Avatar({ name, photo, color, size = 48, ring = false }: { name: string; photo?: string; color?: string; size?: number; ring?: boolean }) {
  const style = { width: size, height: size, boxShadow: ring ? `0 0 0 2px var(--ma-card), 0 0 0 4px ${color ?? "#0fa894"}` : undefined };
  if (photo) return <img src={photo} alt={name} className="shrink-0 rounded-full object-cover" style={style} loading="lazy" />;
  return (
    <span className="grid shrink-0 place-items-center rounded-full font-bold text-white" style={{ ...style, background: color ?? "#0fa894", fontSize: size * 0.36 }}>
      {initials(name)}
    </span>
  );
}

export function Rating({ value, count, small }: { value: number | null; count?: number; small?: boolean }) {
  if (!value) return <span className="hint text-xs">новый мастер</span>;
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${small ? "text-xs" : "text-sm"}`}>
      <Star size={small ? 12 : 14} className="fill-amber-400 text-amber-400" />
      {value.toFixed(1).replace(".", ",")}
      {count !== undefined && <span className="hint font-medium">· {count}</span>}
    </span>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return <LoaderCircle className={`animate-spin ${className}`} size={22} />;
}

export function Section({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-5">
      {title && (
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-[17px] font-extrabold tracking-tight">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Заголовок экрана. Стрелка «назад» рисуется, только если нет нативной BackButton Telegram. */
export function TopBar({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack?: () => void }) {
  const showArrow = onBack && !supportsNativeButtons();
  return (
    <div className="sticky top-0 z-20 -mx-4 mb-3 flex min-h-[52px] items-center gap-2 px-4 py-2 backdrop-blur-xl"
      style={{ background: "color-mix(in srgb, var(--ma-bg) 86%, transparent)" }}>
      {showArrow && (
        <button onClick={onBack} className="press -ml-2 grid h-9 w-9 place-items-center rounded-full" aria-label="Назад">
          <ChevronLeft size={26} className="accent" />
        </button>
      )}
      <div className="min-w-0">
        <h1 className="truncate text-[19px] font-extrabold tracking-tight">{title}</h1>
        {subtitle && <p className="hint truncate text-[13px]">{subtitle}</p>}
      </div>
    </div>
  );
}

// ---------- MainButton ----------
export type MB = { text: string; onClick: () => void; enabled?: boolean; progress?: boolean; secondary?: boolean } | null;
export const MBContext = createContext<(s: MB) => void>(() => {});

/** Главная кнопка экрана: нативная в Telegram, своя в браузере. */
export function useMainButton(state: MB) {
  const set = useContext(MBContext);
  const ref = useRef(state);
  ref.current = state;
  useEffect(() => { set(state); });
  useEffect(() => () => set(null), [set]);
}

export function FakeMainButton({ state, onPress }: { state: MB; onPress: () => void }) {
  if (!state) return null;
  const off = state.enabled === false || state.progress;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3"
      style={{ background: "linear-gradient(to top, var(--ma-bg) 70%, transparent)" }}>
      <button onClick={() => !off && onPress()} disabled={off}
        className={`press flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-[16px] font-bold text-white shadow-lg transition ${off && !state.progress ? "opacity-45" : ""}`}
        style={{ background: "var(--ma-accent)", boxShadow: "0 10px 24px -10px var(--ma-accent)" }}>
        {state.progress ? <Spinner /> : state.text}
      </button>
    </div>
  );
}

export function Empty({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <div className="bg-accent-soft mb-3 grid h-16 w-16 place-items-center rounded-full">{icon}</div>
      <p className="text-[16px] font-bold">{title}</p>
      {text && <p className="hint mt-1 text-sm">{text}</p>}
      {children}
    </div>
  );
}

export function Row({ icon, label, value, onClick, right }: { icon: ReactNode; label: string; value?: ReactNode; onClick?: () => void; right?: ReactNode }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={`flex w-full items-center gap-3 px-4 py-3 text-left ${onClick ? "press" : ""}`}>
      <span className="bg-accent-soft grid h-9 w-9 shrink-0 place-items-center rounded-xl">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="hint block text-[12px] font-medium">{label}</span>
        <span className="block truncate text-[15px] font-semibold">{value}</span>
      </span>
      {right}
    </Tag>
  );
}
