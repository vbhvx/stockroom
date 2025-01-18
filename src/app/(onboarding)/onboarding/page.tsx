"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Circle, Layers } from "lucide-react";
import { Button, Card, Field, inputClass, Notice, Spinner, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

interface State {
  step: number;
  canConfigure: boolean;
  profile: { name: string; jobTitle: string | null; role: string; organizationName?: string };
  preferences: { theme?: string; channels?: string[]; notifyLowStock?: boolean; notifyOrders?: boolean; notifyProduct?: boolean };
  config: { organizationName?: string; region?: string; environment?: string; storeName?: string; currency?: string; timezone?: string; warehouseName?: string };
  checklist: Array<{ id: string; label: string; done: boolean }>;
}

const STEPS = ["Profile", "Preferences", "Initial setup", "Launch checklist"];
const CHANNELS = [
  ["storefront", "Online storefront"],
  ["marketplace", "Marketplaces"],
  ["pos", "In-store / POS"],
  ["wholesale", "Wholesale"],
  ["other", "Other"],
];
const CURRENCIES = ["USD", "EUR", "GBP", "CAD", "AUD", "INR", "JPY"];
const TIMEZONES = ["UTC", "America/New_York", "America/Chicago", "America/Los_Angeles", "Europe/London", "Europe/Berlin", "Asia/Kolkata", "Asia/Singapore", "Australia/Sydney"];

export default function OnboardingPage() {
  const router = useRouter();
  const [state, setState] = useState<State | null>(null);
  const [view, setView] = useState(1);
  const { busy, error, setError, run } = useAsync();

  const [name, setName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [orgName, setOrgName] = useState("");
  const [theme, setTheme] = useState("dark");
  const [channels, setChannels] = useState<string[]>([]);
  const [notifyLowStock, setLow] = useState(true);
  const [notifyOrders, setOrders] = useState(true);
  const [notifyProduct, setProduct] = useState(false);
  const [region, setRegion] = useState("us");
  const [environment, setEnvironment] = useState("production");
  const [storeName, setStoreName] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [timezone, setTimezone] = useState("UTC");
  const [warehouseName, setWarehouse] = useState("");

  const load = async () => {
    const s = await api<State>("/api/v1/account/onboarding");
    setState(s);
    setView(Math.min(s.step, 4));
    setName(s.profile.name);
    setJobTitle(s.profile.jobTitle ?? "");
    setOrgName(s.config.organizationName ?? "");
    setTheme(s.preferences.theme ?? "dark");
    setChannels(s.preferences.channels ?? []);
    setLow(s.preferences.notifyLowStock ?? true);
    setOrders(s.preferences.notifyOrders ?? true);
    setProduct(s.preferences.notifyProduct ?? false);
    setRegion(s.config.region ?? "us");
    setEnvironment(s.config.environment ?? "production");
    setStoreName(s.config.storeName ?? "");
    setCurrency(s.config.currency ?? "USD");
    setTimezone(s.config.timezone ?? "UTC");
    setWarehouse(s.config.warehouseName ?? "");
  };

  useEffect(() => {
    load().catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async (body: Record<string, unknown>) => {
    await run(async () => {
      const r = await api<{ step: number }>("/api/v1/account/onboarding", { method: "PUT", body });
      await load();
      setView(Math.min(r.step, 4));
    });
  };

  const finish = async () => {
    await run(async () => {
      await api("/api/v1/account/onboarding/finish", { method: "POST", body: {} });
      router.push("/dashboard");
      router.refresh();
    });
  };

  if (!state) return <div className="min-h-screen bg-slate-950">{error ? <div className="p-6"><Notice kind="error">{error}</Notice></div> : <Spinner />}</div>;

  const toggle = (arr: string[], v: string) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-2xl space-y-6 p-4 py-10">
        <div className="flex items-center gap-3">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-teal-500/30 bg-teal-500/10 text-teal-400"><Layers className="h-5 w-5" /></div>
          <div>
            <h1 className="text-xl font-bold text-white">Set up Stockroom</h1>
            <p className="text-xs text-slate-400">Four short steps. You can change everything later in Settings.</p>
          </div>
        </div>

        <ol className="grid grid-cols-4 gap-2">
          {STEPS.map((label, i) => {
            const n = i + 1;
            const open = n <= state.step;
            return (
              <li key={label}>
                <button type="button" disabled={!open} onClick={() => setView(n)} className={`w-full rounded-lg border px-2 py-2 text-left text-[11px] ${view === n ? "border-teal-500/40 bg-teal-500/15 text-teal-300" : open ? "border-slate-700/60 bg-slate-800/60 text-slate-300" : "border-slate-800 bg-slate-900/40 text-slate-600"}`}>
                  <span className="block font-semibold">Step {n}</span>
                  {label}
                </button>
              </li>
            );
          })}
        </ol>

        {error && <Notice kind="error">{error}</Notice>}

        {view === 1 && (
          <Card title="Profile" description="Tell us who you are.">
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save({ step: 1, name, jobTitle: jobTitle || undefined, organizationName: state.canConfigure ? orgName : undefined }); }}>
              <Field label="Your name"><input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} /></Field>
              <Field label="Your role at the company" hint={`Access role in Stockroom: ${state.profile.role.replace(/_/g, " ")}`}>
                <input className={inputClass} value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} placeholder="Operations lead" />
              </Field>
              <Field label="Organization">
                <input className={inputClass} required value={orgName} onChange={(e) => setOrgName(e.target.value)} disabled={!state.canConfigure} />
              </Field>
              <Button type="submit" busy={busy}>Save and continue</Button>
            </form>
          </Card>
        )}

        {view === 2 && (
          <Card title="Preferences" description="Pick how you sell and what we should tell you about.">
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save({ step: 2, theme, channels, notifyLowStock, notifyOrders, notifyProduct }); }}>
              <fieldset className="space-y-2">
                <legend className="text-xs font-medium text-slate-300">Sales channels</legend>
                <div className="flex flex-wrap gap-2">
                  {CHANNELS.map(([k, label]) => (
                    <label key={k} className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs ${channels.includes(k) ? "border-teal-500/40 bg-teal-500/15 text-teal-300" : "border-slate-700/60 bg-slate-800/60 text-slate-300"}`}>
                      <input type="checkbox" className="sr-only" checked={channels.includes(k)} onChange={() => setChannels(toggle(channels, k))} />
                      {label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Field label="Theme" hint="Saved to your account. The console is dark for now.">
                <select className={inputClass} value={theme} onChange={(e) => setTheme(e.target.value)}>
                  <option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option>
                </select>
              </Field>
              <fieldset className="space-y-2 text-xs text-slate-300">
                <legend className="font-medium">Email me about</legend>
                <label className="flex items-center gap-2"><input type="checkbox" checked={notifyLowStock} onChange={(e) => setLow(e.target.checked)} /> Low stock alerts</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={notifyOrders} onChange={(e) => setOrders(e.target.checked)} /> Order and payment problems</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={notifyProduct} onChange={(e) => setProduct(e.target.checked)} /> Product news</label>
              </fieldset>
              <Button type="submit" busy={busy}>Save and continue</Button>
            </form>
          </Card>
        )}

        {view === 3 && (
          <Card title="Initial setup" description="Name your first store and warehouse. Stock, orders and prices use these.">
            {!state.canConfigure && <Notice kind="info">Your role cannot change organization settings. Continue to the next step.</Notice>}
            <form className="mt-3 space-y-4" onSubmit={(e) => { e.preventDefault(); save({ step: 3, organizationName: orgName, region, environment, storeName, currency, timezone, warehouseName }); }}>
              <Field label="Organization name"><input className={inputClass} required value={orgName} onChange={(e) => setOrgName(e.target.value)} disabled={!state.canConfigure} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Region">
                  <select className={inputClass} value={region} onChange={(e) => setRegion(e.target.value)} disabled={!state.canConfigure}>
                    <option value="us">United States</option><option value="eu">European Union</option><option value="uk">United Kingdom</option><option value="apac">Asia Pacific</option>
                  </select>
                </Field>
                <Field label="Environment">
                  <select className={inputClass} value={environment} onChange={(e) => setEnvironment(e.target.value)} disabled={!state.canConfigure}>
                    <option value="production">Production</option><option value="staging">Staging</option><option value="sandbox">Sandbox</option>
                  </select>
                </Field>
              </div>
              <Field label="First store"><input className={inputClass} required value={storeName} onChange={(e) => setStoreName(e.target.value)} disabled={!state.canConfigure} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Currency">
                  <select className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value)} disabled={!state.canConfigure}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
                </Field>
                <Field label="Time zone">
                  <input className={inputClass} list="tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} disabled={!state.canConfigure} />
                  <datalist id="tz">{TIMEZONES.map((t) => <option key={t} value={t} />)}</datalist>
                </Field>
              </div>
              <Field label="First warehouse"><input className={inputClass} required value={warehouseName} onChange={(e) => setWarehouse(e.target.value)} disabled={!state.canConfigure} /></Field>
              <Button type="submit" busy={busy}>Save and continue</Button>
            </form>
          </Card>
        )}

        {view === 4 && (
          <Card title="Launch checklist" description="Your first week in Stockroom. You can do these from the dashboard once onboarding is done.">
            <ul className="space-y-2">
              {state.checklist.map((i) => (
                <li key={i.id} className="flex items-center gap-2 text-sm text-slate-200">
                  {i.done ? <Check className="h-4 w-4 text-emerald-400" /> : <Circle className="h-4 w-4 text-slate-600" />}
                  <span className={i.done ? "text-slate-500 line-through" : ""}>{i.label}</span>
                </li>
              ))}
            </ul>
            <div className="mt-5"><Button onClick={finish} busy={busy}>Finish onboarding</Button></div>
          </Card>
        )}
      </div>
    </div>
  );
}
