"use client";

import React from "react";
import { Loader2 } from "lucide-react";

/** Shared dark building blocks for the account pages. They reuse the console's slate and teal look. */

export const inputClass =
  "w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500 disabled:opacity-60";

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold text-white tracking-tight">{title}</h1>
        {subtitle && <p className="text-xs text-slate-400 mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ title, description, children, id, tone = "default" }: { title?: string; description?: string; children: React.ReactNode; id?: string; tone?: "default" | "danger" }) {
  return (
    <section id={id} className={`scroll-mt-6 p-5 bg-slate-900/60 border rounded-xl ${tone === "danger" ? "border-rose-500/30" : "border-slate-800/80"}`}>
      {title && <h2 className={`text-sm font-semibold ${tone === "danger" ? "text-rose-300" : "text-white"}`}>{title}</h2>}
      {description && <p className="text-xs text-slate-400 mt-1">{description}</p>}
      <div className={title ? "mt-4" : ""}>{children}</div>
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-slate-300">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger"; busy?: boolean };

export function Button({ variant = "primary", busy, children, className = "", disabled, ...rest }: ButtonProps) {
  const styles = {
    primary: "bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold shadow-md shadow-teal-500/20",
    secondary: "bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700/60",
    danger: "bg-rose-600 hover:bg-rose-500 text-white font-semibold",
  }[variant];
  return (
    <button {...rest} disabled={disabled || busy} className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm disabled:opacity-50 ${styles} ${className}`}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "error" | "success" | "warn"; children: React.ReactNode }) {
  const tone = {
    info: "border-sky-500/20 bg-sky-500/10 text-sky-300",
    error: "border-red-500/20 bg-red-500/10 text-red-400",
    success: "border-emerald-500/20 bg-emerald-500/10 text-emerald-300",
    warn: "border-amber-500/20 bg-amber-500/10 text-amber-300",
  }[kind];
  return <div role={kind === "error" ? "alert" : "status"} className={`rounded-lg border px-3 py-2.5 text-xs ${tone}`}>{children}</div>;
}

export function Meter({ label, used, max }: { label: string; used: number; max: number | null }) {
  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
  return (
    <div>
      <div className="flex justify-between text-xs">
        <span className="font-medium text-slate-300">{label}</span>
        <span className="text-slate-400">{used}{max === null ? " (unlimited)" : ` of ${max}`}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full rounded-full ${pct >= 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-teal-500"}`} style={{ width: `${max === null ? 4 : pct}%` }} />
      </div>
    </div>
  );
}

export const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
export const formatDateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
export const formatPriceCents = (cents: number) => (cents === 0 ? "$0" : `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`);

export function useAsync() {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e: any) {
      setError(e.message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

export function Spinner() {
  return (
    <div className="flex h-40 items-center justify-center text-slate-400">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-teal-500 border-t-transparent" />
    </div>
  );
}
