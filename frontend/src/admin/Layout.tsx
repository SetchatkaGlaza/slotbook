import { Bot, CalendarDays, ChartColumn, ExternalLink, LayoutDashboard, ListChecks, LogOut, Menu, Scissors, Settings, Smartphone, UsersRound, UserRoundCog } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import Logo from "../components/Logo";

const NAV = [
  { to: "/admin", label: "Сводка", icon: LayoutDashboard, end: true },
  { to: "/admin/calendar", label: "Календарь", icon: CalendarDays },
  { to: "/admin/bookings", label: "Записи", icon: ListChecks },
  { to: "/admin/clients", label: "Клиенты", icon: UsersRound },
  { to: "/admin/services", label: "Услуги и цены", icon: Scissors },
  { to: "/admin/masters", label: "Мастера и графики", icon: UserRoundCog },
  { to: "/admin/stats", label: "Статистика", icon: ChartColumn },
  { to: "/admin/bot", label: "Telegram-бот", icon: Bot },
  { to: "/admin/settings", label: "Настройки", icon: Settings },
];

export default function Layout({ children, onLogout }: { children: ReactNode; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: string } | null>(null);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const f = (e: Event) => {
      setToast((e as CustomEvent).detail);
      clearTimeout(t);
      t = setTimeout(() => setToast(null), 3000);
    };
    window.addEventListener("sb-toast", f);
    return () => window.removeEventListener("sb-toast", f);
  }, []);

  const side = (
    <aside className="flex h-full w-[248px] flex-col border-r border-line bg-white">
      <div className="flex h-16 items-center px-5"><Link to="/"><Logo /></Link></div>
      <div className="mx-4 mb-3 rounded-2xl bg-canvas px-3 py-2.5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Салон</p>
        <p className="truncate text-[14px] font-bold">Студия красоты «Мята»</p>
      </div>
      <nav className="flex-1 space-y-0.5 px-3">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}
            className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-semibold transition ${isActive ? "bg-brand-soft text-brand" : "text-ink-2 hover:bg-slate-50"}`}>
            <n.icon size={18} /> {n.label}
          </NavLink>
        ))}
      </nav>
      <div className="space-y-0.5 border-t border-line p-3">
        <Link to="/demo" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-semibold text-ink-2 hover:bg-slate-50">
          <Smartphone size={18} /> Демо клиента <ExternalLink size={13} className="ml-auto text-muted" />
        </Link>
        <button onClick={onLogout} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-semibold text-ink-2 hover:bg-slate-50">
          <LogOut size={18} /> Выйти
        </button>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen bg-canvas">
      <div className="fixed inset-y-0 left-0 z-40 hidden lg:block">{side}</div>
      {open && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 lg:hidden" onClick={() => setOpen(false)}>
          <div className="h-full w-[248px]" onClick={(e) => e.stopPropagation()}>{side}</div>
        </div>
      )}
      <div className="lg:pl-[248px]">
        <div className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-white/90 px-4 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} className="grid h-9 w-9 place-items-center rounded-lg hover:bg-slate-100"><Menu size={20} /></button>
          <Logo size={26} />
        </div>
        <main key={loc.pathname} className="page-in mx-auto max-w-[1320px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
      {toast && (
        <div className={`fade fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-2xl px-4 py-3 text-[14px] font-semibold text-white shadow-pop ${toast.kind === "error" ? "bg-rose-600" : "bg-ink"}`}>
          {toast.text}
        </div>
      )}
    </div>
  );
}
