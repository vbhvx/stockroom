"use client";

import { useEffect, useState } from "react";

/** "Continue with" buttons, shown only for providers whose credentials are configured on the server. */
export function OAuthButtons({ next }: { next?: string }) {
  const [providers, setProviders] = useState<string[]>([]);
  useEffect(() => {
    fetch("/api/v1/auth/providers")
      .then((r) => r.json())
      .then((j) => setProviders(j.data?.providers ?? []))
      .catch(() => undefined);
  }, []);
  if (providers.length === 0) return null;
  const qs = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {providers.map((p) => (
          <a key={p} href={`/api/v1/auth/oauth/${p}/start${qs}`} className="rounded-lg border border-slate-700/60 bg-slate-800/80 px-3 py-2 text-center text-sm text-slate-200 hover:bg-slate-700">
            Continue with {p === "google" ? "Google" : "GitHub"}
          </a>
        ))}
      </div>
      <div className="flex items-center gap-3 text-[11px] text-slate-500"><span className="h-px flex-1 bg-slate-800" />or<span className="h-px flex-1 bg-slate-800" /></div>
    </div>
  );
}
