export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="sbg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" /><stop offset=".5" stopColor="#3b82f6" /><stop offset="1" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#sbg)" />
      <rect x="15" y="18" width="34" height="31" rx="7" fill="none" stroke="#fff" strokeWidth="4" />
      <path d="M15 28h34M25 13v9M39 13v9" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path d="m25 38 5 5 9-10" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Logo({ size = 32, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} />
      <span className={`text-[19px] font-extrabold tracking-tight ${dark ? "text-white" : "text-ink"}`}>
        Slot<span className="brand-text">Book</span>
      </span>
    </span>
  );
}
