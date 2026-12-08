import { LoaderCircle, X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { initials, STATUS } from "../lib/format";

export function Card({ children, className = "", pad = true }: { children: ReactNode; className?: string; pad?: boolean }) {
  return <div className={`rounded-3xl border border-line bg-white shadow-card ${pad ? "p-5" : ""} ${className}`}>{children}</div>;
}

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-[26px] font-extrabold tracking-tight">{title}</h1>
        {sub && <p className="mt-0.5 text-[14px] text-muted">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

type BtnProps = { children: ReactNode; onClick?: () => void; kind?: "primary" | "ghost" | "danger" | "soft" | "dark"; disabled?: boolean; busy?: boolean; className?: string; type?: "button" | "submit"; title?: string };
export function Btn({ children, onClick, kind = "ghost", disabled, busy, className = "", type = "button", title }: BtnProps) {
  const cls = {
    primary: "bg-brand text-white hover:bg-brand-2 shadow-sm shadow-brand/20",
    dark: "bg-ink text-white hover:bg-ink-2",
    ghost: "border border-line bg-white hover:bg-slate-50",
    danger: "border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100",
    soft: "bg-brand-soft text-brand hover:bg-[#e6e2ff]",
  }[kind];
  return (
    <button type={type} title={title} onClick={onClick} disabled={disabled || busy}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-semibold transition disabled:opacity-50 ${cls} ${className}`}>
      {busy && <LoaderCircle size={16} className="animate-spin" />}
      {children}
    </button>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-[13px] font-semibold text-ink-2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-muted">{hint}</span>}
    </label>
  );
}

export const inputBase = "rounded-xl border border-line bg-white px-3 text-[14px] outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10";
export const inputCls = `${inputBase} h-10 w-full`;

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-start gap-3 text-left">
      <span className={`mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${checked ? "bg-brand" : "bg-slate-200"}`}>
        <span className={`h-5 w-5 rounded-full bg-white shadow transition ${checked ? "translate-x-5" : ""}`} />
      </span>
      <span>
        <span className="block text-[14px] font-semibold">{label}</span>
        {hint && <span className="block text-[12.5px] text-muted">{hint}</span>}
      </span>
    </button>
  );
}

export function StatusPill({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, cls: "bg-slate-100 text-slate-600 ring-slate-200" };
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset ${s.cls}`}>{s.label}</span>;
}

export function MAvatar({ name, photo, color, size = 32 }: { name: string; photo?: string; color?: string; size?: number }) {
  if (photo) return <img src={photo} alt={name} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return <span className="grid shrink-0 place-items-center rounded-full text-[12px] font-bold text-white" style={{ width: size, height: size, background: color ?? "#6d5efc" }}>{initials(name)}</span>;
}

export function Modal({ title, onClose, children, footer, width = 520 }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onClose]);
  return (
    <div className="fade fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className="page-in flex max-h-[92vh] w-full flex-col rounded-3xl bg-white shadow-pop" style={{ maxWidth: width }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="text-[18px] font-extrabold">{title}</h2>
          <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="scroll-thin overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ title, onClose, children, footer, width = 460 }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", f);
    return () => window.removeEventListener("keydown", f);
  }, [onClose]);
  return (
    <div className="fade fixed inset-0 z-50 flex justify-end bg-slate-900/30" onMouseDown={onClose}>
      <div className="flex h-full w-full flex-col bg-white shadow-pop" style={{ maxWidth: width, animation: "page-in .25s ease-out" }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0 text-[18px] font-extrabold">{title}</div>
          <button onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function Kpi({ label, value, sub, delta, icon }: { label: string; value: ReactNode; sub?: ReactNode; delta?: number | null; icon?: ReactNode }) {
  return (
    <Card>
      <div className="flex items-start justify-between">
        <p className="text-[13px] font-semibold text-muted">{label}</p>
        {icon && <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-soft text-brand">{icon}</span>}
      </div>
      <p className="mt-1 text-[28px] font-extrabold tracking-tight tnum">{value}</p>
      <div className="mt-0.5 flex items-center gap-2 text-[12.5px]">
        {delta !== undefined && delta !== null && (
          <span className={`font-bold ${delta > 0 ? "text-emerald-600" : delta < 0 ? "text-rose-600" : "text-slate-400"}`}>{delta > 0 ? "▲" : delta < 0 ? "▼" : "="} {Math.abs(delta)}%</span>
        )}
        {sub && <span className="text-muted">{sub}</span>}
      </div>
    </Card>
  );
}

export function Skeleton({ h = 120, className = "" }: { h?: number; className?: string }) {
  return <div className={`skeleton ${className}`} style={{ height: h }} />;
}

export function useToast() {
  return (text: string, kind: "ok" | "error" = "ok") => window.dispatchEvent(new CustomEvent("sb-toast", { detail: { text, kind } }));
}

/** Выбор времени в 24-часовом формате. Нативный input[type=time] в англоязычном браузере показывает AM/PM. */
export function TimeSelect({ value, onChange, step = 15, from = 7, to = 23, empty, className = "" }: {
  value: string; onChange: (v: string) => void; step?: number; from?: number; to?: number; empty?: string; className?: string;
}) {
  const opts: string[] = [];
  for (let m = from * 60; m <= to * 60; m += step) opts.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  if (value && !opts.includes(value)) opts.push(value);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputBase} tnum ${className}`}>
      {empty !== undefined && <option value="">{empty}</option>}
      {opts.map((t) => <option key={t} value={t}>{t}</option>)}
    </select>
  );
}
