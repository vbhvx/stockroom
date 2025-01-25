"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Boxes, Check, Circle, ClipboardList, KeyRound, LifeBuoy, MessageSquare, PackagePlus, Plus, Store } from "lucide-react";
import { Card, Meter } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

interface Overview {
  plan: { key: string; name: string; limits: Record<string, number | null> };
  counts: { stores: number; products: number; openOrders: number; unreadNotifications: number; openConversations: number };
  usage: Record<string, number>;
  checklist: Array<{ id: string; label: string; done: boolean; href: string }>;
  activity: Array<{ id: string; action: string; detail: string | null; createdAt: string }>;
}

const QUICK = [
  { label: "New product", href: "/dashboard/catalog", icon: Plus },
  { label: "Receive stock", href: "/dashboard/inventory", icon: PackagePlus },
  { label: "Create order", href: "/dashboard/orders", icon: ClipboardList },
  { label: "Create API key", href: "/dashboard/security#api-keys", icon: KeyRound },
  { label: "Get help", href: "/dashboard/help", icon: LifeBuoy },
];

const readable = (a: string) => a.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** Account-level panels on the dashboard: counts, quick actions, Get started checklist, plan usage, activity. */
export default function AccountPanels() {
  const [data, setData] = useState<Overview | null>(null);
  useEffect(() => {
    api<Overview>("/api/v1/account/overview").then(setData).catch(() => undefined);
  }, []);
  if (!data) return null;

  const stats = [
    { label: "Stores", value: data.counts.stores, icon: Store, href: "/dashboard/settings" },
    { label: "Active products", value: data.counts.products, icon: Boxes, href: "/dashboard/catalog" },
    { label: "Open orders", value: data.counts.openOrders, icon: ClipboardList, href: "/dashboard/orders" },
    { label: "Unread notifications", value: data.counts.unreadNotifications, icon: Bell, href: "/dashboard/notifications" },
    { label: "Open conversations", value: data.counts.openConversations, icon: MessageSquare, href: "/dashboard/messages" },
  ];
  const done = data.checklist.filter((i) => i.done).length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="p-3 bg-slate-900/60 border border-slate-800/80 rounded-xl hover:border-teal-500/40">
            <div className="flex items-center justify-between text-[11px] text-slate-400"><span>{s.label}</span><s.icon className="h-3.5 w-3.5 text-teal-400" /></div>
            <div className="mt-1 text-xl font-bold text-white">{s.value}</div>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {QUICK.map((q) => (
          <Link key={q.label} href={q.href} className="inline-flex items-center gap-2 rounded-lg border border-slate-700/60 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700">
            <q.icon className="h-3.5 w-3.5 text-teal-400" />
            {q.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card title="Get started" description={`${done} of ${data.checklist.length} done`}>
          <ul className="space-y-2">
            {data.checklist.map((i) => (
              <li key={i.id}>
                <Link href={i.href} className="flex items-center gap-2 text-xs text-slate-200 hover:text-teal-300">
                  {i.done ? <Check className="h-4 w-4 text-emerald-400" /> : <Circle className="h-4 w-4 text-slate-600" />}
                  <span className={i.done ? "text-slate-500 line-through" : ""}>{i.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card title={`Plan usage - ${data.plan.name}`} description="Limits are usage limits only; every feature is on every plan.">
          <div className="space-y-3">
            <Meter label="Active products" used={data.usage.products} max={data.plan.limits.products} />
            <Meter label="Orders this month" used={data.usage.orders} max={data.plan.limits.orders} />
            <Meter label="Staff seats" used={data.usage.staff} max={data.plan.limits.staff} />
            <Meter label="API keys" used={data.usage.apiKeys} max={data.plan.limits.apiKeys} />
          </div>
          <Link href="/dashboard/billing" className="mt-3 inline-block text-xs text-teal-400 hover:text-teal-300">Manage plan</Link>
        </Card>

        <Card title="Recent account activity">
          {data.activity.length === 0 ? (
            <p className="text-xs text-slate-400">Nothing yet.</p>
          ) : (
            <ul className="space-y-2">
              {data.activity.map((a) => (
                <li key={a.id} className="text-xs text-slate-300">
                  {readable(a.action)}
                  <span className="block text-[10px] text-slate-500">{new Date(a.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
