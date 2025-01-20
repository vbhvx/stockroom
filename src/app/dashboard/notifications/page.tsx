"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button, formatDateTime, PageHeader, Spinner } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

interface N { id: string; title: string; body: string; href: string | null; read: boolean; createdAt: string }

export default function NotificationsPage() {
  const [items, setItems] = useState<N[] | null>(null);
  const load = useCallback(() => api<{ notifications: N[] }>("/api/v1/notifications").then((d) => setItems(d.notifications)).catch(() => setItems([])), []);
  useEffect(() => { load(); }, [load]);
  if (!items) return <Spinner />;
  const unread = items.filter((n) => !n.read).length;

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Notifications" subtitle={`${unread} unread`} action={unread > 0 ? <Button variant="secondary" onClick={async () => { await api("/api/v1/notifications", { body: {} }); await load(); }}>Mark all read</Button> : undefined} />
      {items.length === 0 && <p className="text-sm text-slate-400">You are all caught up.</p>}
      <ul className="space-y-2">
        {items.map((n) => (
          <li key={n.id} className={`rounded-xl border p-4 ${n.read ? "border-slate-800/80 bg-slate-900/40" : "border-teal-500/30 bg-teal-500/5"}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-white">{n.title}</p>
                <p className="text-xs text-slate-400">{n.body}</p>
                <p className="mt-1 text-[11px] text-slate-500">{formatDateTime(n.createdAt)}</p>
              </div>
              {n.href && <Link href={n.href} className="shrink-0 text-xs text-teal-400 hover:text-teal-300">Open</Link>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
