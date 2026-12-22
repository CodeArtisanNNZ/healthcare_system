import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

export function PageContainer({ className = "", children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`container section hc-page-container ${className}`.trim()} {...props}>{children}</div>;
}

export function PageHeader({ eyebrow = "HEALTHCARE CENTRAL", title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return <header className="page-heading hc-page-header">
    <p className="eyebrow">{eyebrow}</p><h1>{title}</h1>
    {children && <div className="muted">{children}</div>}
  </header>;
}

export function Card({ as: Element = "div", className = "", children, ...props }: HTMLAttributes<HTMLElement> & { as?: "div" | "article" | "section" }) {
  return <Element className={`card hc-card ${className}`.trim()} {...props}>{children}</Element>;
}

export type ButtonVariant = "primary" | "secondary" | "outline" | "icon" | "emergency" | "destructive";
export function Button({ variant = "primary", className = "", children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button className={`hc-button hc-button--${variant} ${className}`.trim()} {...props}>{children}</button>;
}
export function Badge({ children }: { children: ReactNode }) {
  return <span className="hc-badge">{children}</span>;
}

export type IconKind = "assistant" | "doctor" | "medicine" | "hospital" | "file" | "profile" | "appointment" | "care" | "lab" | "emergency" | "menu" | "home" | "grid" | "settings" | "search" | "arrow";
const paths: Record<IconKind, ReactNode> = {
  assistant: <><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/></>,
  doctor: <><circle cx="10" cy="7" r="3"/><path d="M4 20c.5-4.1 2.5-6 6-6s5.5 1.9 6 6M18 5v6m-3-3h6"/></>,
  medicine: <><rect x="4" y="8" width="16" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="m9.2 9.2 5.6 5.6"/></>,
  hospital: <><path d="M5 21V5h14v16M10 21v-4h4v4M9 9h6M12 6v6M8 14h2M14 14h2"/></>,
  file: <><path d="M6.5 3h8L19 7.5V21H6.5Z"/><path d="M14.5 3v5H19M9.5 12h6m-6 4h6"/></>,
  profile: <><circle cx="12" cy="7.5" r="3.5"/><path d="M4.5 21c.5-4.7 3-7 7.5-7s7 2.3 7.5 7"/></>,
  appointment: <><rect x="4" y="5.5" width="16" height="15" rx="2"/><path d="M8 3v5m8-5v5M4 11h16m-12 4h3m2.5 0h3"/></>,
  care: <><path d="M12 20S3 15 3 8.7a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1C21 15 12 20 12 20Z"/></>,
  lab: <><path d="M9 3h6m-5 0v7L5 18a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-8V3M8 15h8"/></>,
  emergency: <path d="M3 12h5l2-5 4 10 2-5h5"/>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  home: <path d="M3 11 12 3l9 8M5 10v11h14V10M9 21v-7h6v7"/>,
  grid: <><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="M12 3v4m0 10v4M3 12h4m10 0h4M5.6 5.6l2.8 2.8m7.2 7.2 2.8 2.8M5.6 18.4l2.8-2.8m7.2-7.2 2.8-2.8"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></>,
  arrow: <path d="M4 12h15m-5-5 5 5-5 5"/>,
};
export function GlassIcon({ kind, className = "" }: { kind: IconKind; className?: string }) {
  return <span className={`hc-glass-icon ${className}`.trim()} aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg></span>;
}
