"use client";

import { useCallback, useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button, Card, Field, formatDate, formatPriceCents, inputClass, Meter, Notice, PageHeader, Spinner, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

interface Plan { key: string; name: string; priceCents: number; blurb: string; features: string[]; limits: Record<string, number | null> }
interface Billing {
  plan: string;
  canManage: boolean;
  plans: Plan[];
  subscription: { cancelAtPeriodEnd: boolean; currentPeriodEnd: string };
  cards: Array<{ id: string; brand: string; last4: string; expMonth: number; expYear: number; isDefault: boolean }>;
  invoices: Array<{ id: string; number: string; description: string; amountCents: number; issuedAt: string }>;
  usage: Record<string, number>;
}

export default function BillingPage() {
  const [b, setB] = useState<Billing | null>(null);
  const [number, setNumber] = useState("");
  const [exp, setExp] = useState("");
  const a = useAsync();
  const load = useCallback(() => api<Billing>("/api/v1/billing").then(setB).catch(() => undefined), []);
  useEffect(() => { load(); }, [load]);
  if (!b) return <Spinner />;

  const current = b.plans.find((p) => p.key === b.plan)!;
  const act = (fn: () => Promise<unknown>) => a.run(async () => { await fn(); await load(); });

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Billing and subscription" subtitle="Billing is simulated. No card is charged and no money moves." />
      <Notice kind="info">Simulated billing: card numbers are checked and discarded, and invoices are records of what a real charge would have been.</Notice>
      {!b.canManage && <Notice kind="warn">Only owners and admins can change the plan or cards.</Notice>}
      {a.error && <Notice kind="error">{a.error}</Notice>}

      <Card title={`Current plan: ${current.name}`} description={b.subscription.cancelAtPeriodEnd ? `Ends ${formatDate(b.subscription.currentPeriodEnd)}, then moves to Free.` : b.plan === "free" ? "No charge." : `Renews ${formatDate(b.subscription.currentPeriodEnd)} (simulated).`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Meter label="Active products" used={b.usage.products} max={current.limits.products} />
          <Meter label="Orders this month" used={b.usage.orders} max={current.limits.orders} />
          <Meter label="Staff seats" used={b.usage.staff} max={current.limits.staff} />
          <Meter label="API keys" used={b.usage.apiKeys} max={current.limits.apiKeys} />
        </div>
        {b.canManage && b.plan !== "free" && (
          <div className="mt-4">
            {b.subscription.cancelAtPeriodEnd
              ? <Button variant="secondary" busy={a.busy} onClick={() => act(() => api("/api/v1/billing/resume", { body: {} }))}>Resume subscription</Button>
              : <Button variant="secondary" busy={a.busy} onClick={() => act(() => api("/api/v1/billing/cancel", { body: {} }))}>Cancel at period end</Button>}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {b.plans.map((p) => (
          <div key={p.key} className={`rounded-xl border p-5 ${p.key === b.plan ? "border-teal-500/50 bg-teal-500/5" : "border-slate-800/80 bg-slate-900/60"}`}>
            <h3 className="text-sm font-semibold text-white">{p.name}</h3>
            <p className="mt-1 text-2xl font-bold text-white">{formatPriceCents(p.priceCents)}<span className="text-xs font-normal text-slate-400"> /month</span></p>
            <p className="mt-1 text-xs text-slate-400">{p.blurb}</p>
            <ul className="mt-3 space-y-1 text-xs text-slate-300">{p.features.map((f) => <li key={f} className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-teal-400" />{f}</li>)}</ul>
            <div className="mt-4">
              {p.key === b.plan ? <span className="text-xs text-teal-400">Current plan</span> : (
                <Button variant={p.priceCents > current.priceCents ? "primary" : "secondary"} disabled={!b.canManage} busy={a.busy} onClick={() => act(() => api("/api/v1/billing/plan", { body: { plan: p.key } }))}>
                  {p.priceCents > current.priceCents ? "Upgrade" : "Downgrade"}
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Card title="Payment cards" description="Simulated. Try 4242 4242 4242 4242.">
        <ul className="divide-y divide-slate-800/80 text-sm">
          {b.cards.length === 0 && <li className="py-2 text-xs text-slate-400">No cards yet. A paid plan needs one.</li>}
          {b.cards.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2">
              <span className="text-slate-200">{c.brand} ending {c.last4} <span className="text-xs text-slate-500">exp {String(c.expMonth).padStart(2, "0")}/{c.expYear}</span> {c.isDefault && <span className="ml-1 text-xs text-teal-400">Default</span>}</span>
              {b.canManage && (
                <span className="flex gap-2">
                  {!c.isDefault && <Button variant="secondary" busy={a.busy} onClick={() => act(() => api(`/api/v1/billing/cards/${c.id}`, { method: "PATCH", body: {} }))}>Make default</Button>}
                  <Button variant="secondary" busy={a.busy} onClick={() => act(() => api(`/api/v1/billing/cards/${c.id}`, { method: "DELETE" }))}>Remove</Button>
                </span>
              )}
            </li>
          ))}
        </ul>
        {b.canManage && (
          <form className="mt-4 grid grid-cols-1 sm:grid-cols-[2fr_1fr_auto] items-end gap-3" onSubmit={(e) => {
            e.preventDefault();
            const [m, y] = exp.split("/").map((v) => parseInt(v, 10));
            act(async () => { await api("/api/v1/billing/cards", { body: { number, expMonth: m, expYear: y < 100 ? 2000 + y : y } }); setNumber(""); setExp(""); });
          }}>
            <Field label="Card number"><input className={inputClass} required inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="4242 4242 4242 4242" autoComplete="off" /></Field>
            <Field label="Expiry (MM/YY)"><input className={inputClass} required value={exp} onChange={(e) => setExp(e.target.value)} placeholder="12/30" autoComplete="off" /></Field>
            <Button type="submit" busy={a.busy}>Add card</Button>
          </form>
        )}
      </Card>

      <Card title="Invoices" description="Simulated records.">
        {b.invoices.length === 0 ? <p className="text-xs text-slate-400">No invoices yet.</p> : (
          <table className="w-full text-left text-xs">
            <thead className="text-slate-500"><tr><th className="py-1">Number</th><th>Date</th><th>Description</th><th className="text-right">Amount</th></tr></thead>
            <tbody className="divide-y divide-slate-800/80 text-slate-300">
              {b.invoices.map((i) => <tr key={i.id}><td className="py-2 font-mono">{i.number}</td><td>{formatDate(i.issuedAt)}</td><td>{i.description}</td><td className="text-right">{formatPriceCents(i.amountCents)}</td></tr>)}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
