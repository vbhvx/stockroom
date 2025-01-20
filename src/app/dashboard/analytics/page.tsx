"use client";

import { useEffect, useState } from "react";
import { Card, PageHeader, Spinner } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

interface Activity {
  days: number;
  daily: Array<{ day: string; orders: number; revenueMinor: number }>;
  ordersByStatus: Array<{ status: string; count: number }>;
  paymentsByStatus: Array<{ status: string; count: number }>;
  movementsByType: Array<{ type: string; count: number }>;
}

const RANGES = [7, 14, 30, 90];
const readable = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function Breakdown({ title, rows }: { title: string; rows: Array<{ label: string; count: number }> }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <Card title={title}>
      {rows.length === 0 ? <p className="text-xs text-slate-400">No activity in this range.</p> : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.label} className="text-xs">
              <div className="flex justify-between text-slate-300"><span>{readable(r.label)}</span><span>{r.count}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-slate-800"><div className="h-full rounded-full bg-teal-500" style={{ width: `${(r.count / max) * 100}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Activity | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    setData(null);
    api<Activity>(`/api/v1/analytics?days=${days}`).then(setData).catch(() => setError(true));
  }, [days]);

  const totalOrders = data?.daily.reduce((n, d) => n + d.orders, 0) ?? 0;
  const maxOrders = Math.max(1, ...(data?.daily.map((d) => d.orders) ?? [1]));

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Analytics"
        subtitle="Orders, payments and stock movements for your organization."
        action={
          <div className="flex gap-1" role="group" aria-label="Range">
            {RANGES.map((r) => (
              <button key={r} onClick={() => setDays(r)} className={`rounded-lg border px-3 py-1.5 text-xs ${days === r ? "border-teal-500/40 bg-teal-500/15 text-teal-300" : "border-slate-700/60 bg-slate-800/60 text-slate-400"}`}>{r} days</button>
            ))}
          </div>
        }
      />
      {error && <p className="text-sm text-rose-400">Analytics could not load. You may not have permission to view orders.</p>}
      {!data && !error && <Spinner />}
      {data && (
        <>
          <Card title={`Orders per day (${totalOrders} in ${data.days} days)`}>
            {data.daily.length === 0 ? <p className="text-xs text-slate-400">No orders in this range.</p> : (
              <div className="flex h-32 items-end gap-1" role="img" aria-label="Orders per day">
                {data.daily.map((d) => (
                  <div key={d.day} title={`${d.day}: ${d.orders} orders`} className="flex-1 rounded-t bg-teal-500/70" style={{ height: `${Math.max(6, (d.orders / maxOrders) * 100)}%` }} />
                ))}
              </div>
            )}
          </Card>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Breakdown title="Orders by status" rows={data.ordersByStatus.map((r) => ({ label: r.status, count: r.count }))} />
            <Breakdown title="Payments by status" rows={data.paymentsByStatus.map((r) => ({ label: r.status, count: r.count }))} />
            <Breakdown title="Stock movements" rows={data.movementsByType.map((r) => ({ label: r.type, count: r.count }))} />
          </div>
        </>
      )}
    </div>
  );
}
