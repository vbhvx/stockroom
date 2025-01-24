import React from "react";
import Link from "next/link";
import { Layers, ShieldCheck } from "lucide-react";

/** Centred card used by login, signup, recovery and verification pages (matches the console login look). */
export function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-slate-950 text-slate-100">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <Link href="/" aria-label="Stockroom home" className="inline-flex items-center justify-center h-12 w-12 rounded-xl bg-teal-500/10 border border-teal-500/30 text-teal-400 mb-2 shadow-lg shadow-teal-500/10">
            <Layers className="h-6 w-6" />
          </Link>
          <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
          {subtitle && <p className="text-sm text-slate-400">{subtitle}</p>}
        </div>
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-2xl backdrop-blur-xl space-y-5">{children}</div>
        {footer && <div className="text-center text-xs text-slate-400">{footer}</div>}
        <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          <span>Tenant Isolated &bull; RBAC Protected &bull; Traceable Ledger</span>
        </div>
      </div>
    </div>
  );
}
