const base = {
  width: 16,
  height: 16,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
}

export const ArrowUp = (p) => (
  <svg {...base} {...p}><path d="M12 19V5M5 12l7-7 7 7" /></svg>
)

export const ArrowDown = (p) => (
  <svg {...base} {...p}><path d="M12 5v14M19 12l-7 7-7-7" /></svg>
)

export const Stop = (p) => (
  <svg {...base} {...p}><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" /></svg>
)

export const Chevron = (p) => (
  <svg {...base} width={14} height={14} {...p}><path d="M6 9l6 6 6-6" /></svg>
)

export const External = (p) => (
  <svg {...base} {...p}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
)

export const Plus = (p) => (
  <svg {...base} {...p}><path d="M12 5v14M5 12h14" /></svg>
)

export const Film = (p) => (
  <svg {...base} width={22} height={22} strokeWidth={1.6} {...p}>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="M10 9.5v5l4.5-2.5z" fill="currentColor" stroke="none" />
  </svg>
)

export const Mark = (p) => (
  <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" className="brand-mark" {...p}>
    <circle cx="9" cy="12" r="6.5" fill="var(--a)" opacity="0.9" />
    <circle cx="15" cy="12" r="6.5" fill="var(--b)" opacity="0.75" style={{ mixBlendMode: "screen" }} />
  </svg>
)
