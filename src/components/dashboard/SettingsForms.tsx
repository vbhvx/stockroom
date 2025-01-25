"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Field, inputClass, Notice, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

interface Profile {
  name: string;
  jobTitle: string | null;
  locale: string;
  timezone: string;
  theme: string;
  preferences: { notifyLowStock?: boolean; notifyOrders?: boolean; notifyProduct?: boolean };
  role: string;
  organization: { id: string; name: string; slug: string; plan: string; region: string; environment: string };
  organizations: Array<{ organizationId: string; name: string; slug: string; role: string }>;
}

const TIMEZONES = ["UTC", "America/New_York", "America/Chicago", "America/Los_Angeles", "Europe/London", "Europe/Berlin", "Asia/Kolkata", "Asia/Singapore", "Australia/Sydney"];

/** Editable account settings: name, language, time zone, theme, notifications and the organization. */
export function SettingsForms() {
  const router = useRouter();
  const [p, setP] = useState<Profile | null>(null);
  const [name, setName] = useState("");
  const [locale, setLocale] = useState("en");
  const [timezone, setTimezone] = useState("UTC");
  const [theme, setTheme] = useState("dark");
  const [low, setLow] = useState(true);
  const [orders, setOrders] = useState(true);
  const [product, setProduct] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [region, setRegion] = useState("us");
  const [environment, setEnvironment] = useState("production");
  const [saved, setSaved] = useState<string | null>(null);
  const me = useAsync();
  const org = useAsync();
  const sw = useAsync();

  const apply = (d: Profile) => {
    setP(d);
    setName(d.name);
    setLocale(d.locale);
    setTimezone(d.timezone);
    setTheme(d.theme);
    setLow(d.preferences.notifyLowStock ?? true);
    setOrders(d.preferences.notifyOrders ?? true);
    setProduct(d.preferences.notifyProduct ?? false);
    setOrgName(d.organization.name);
    setRegion(d.organization.region);
    setEnvironment(d.organization.environment);
  };

  useEffect(() => {
    api<Profile>("/api/v1/account/profile").then(apply).catch(() => undefined);
  }, []);

  if (!p) return null;
  const canManage = ["owner", "admin"].includes(p.role);

  return (
    <>
      <Card title="Your preferences" description="Name, language, time zone, theme and notification choices.">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            me.run(async () => {
              apply(await api<Profile>("/api/v1/account/profile", { method: "PATCH", body: { name, locale, timezone, theme, preferences: { notifyLowStock: low, notifyOrders: orders, notifyProduct: product } } }));
              setSaved("Preferences saved.");
              router.refresh();
            });
          }}
        >
          {me.error && <Notice kind="error">{me.error}</Notice>}
          {saved && <Notice kind="success">{saved}</Notice>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Name"><input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Language">
              <select className={inputClass} value={locale} onChange={(e) => setLocale(e.target.value)}>
                <option value="en">English</option><option value="es">Spanish</option><option value="de">German</option><option value="fr">French</option>
              </select>
            </Field>
            <Field label="Time zone">
              <input className={inputClass} list="tz-settings" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
              <datalist id="tz-settings">{TIMEZONES.map((t) => <option key={t} value={t} />)}</datalist>
            </Field>
            <Field label="Theme" hint="Saved to your account. The console is dark for now.">
              <select className={inputClass} value={theme} onChange={(e) => setTheme(e.target.value)}>
                <option value="dark">Dark</option><option value="light">Light</option><option value="system">System</option>
              </select>
            </Field>
          </div>
          <fieldset className="space-y-2 text-xs text-slate-300">
            <legend className="font-medium">Email me about</legend>
            <label className="flex items-center gap-2"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> Low stock alerts</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={orders} onChange={(e) => setOrders(e.target.checked)} /> Order and payment problems</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={product} onChange={(e) => setProduct(e.target.checked)} /> Product news</label>
          </fieldset>
          <Button type="submit" busy={me.busy}>Save preferences</Button>
        </form>
      </Card>

      <Card title="Organization" description={canManage ? "Name, data region and environment." : "Only owners and admins can change these."}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            org.run(async () => {
              apply(await api<Profile>("/api/v1/account/organization", { method: "PATCH", body: { name: orgName, region, environment } }));
              setSaved("Organization saved.");
              router.refresh();
            });
          }}
        >
          {org.error && <Notice kind="error">{org.error}</Notice>}
          <Field label="Organization name"><input className={inputClass} required disabled={!canManage} value={orgName} onChange={(e) => setOrgName(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Region">
              <select className={inputClass} disabled={!canManage} value={region} onChange={(e) => setRegion(e.target.value)}>
                <option value="us">United States</option><option value="eu">European Union</option><option value="uk">United Kingdom</option><option value="apac">Asia Pacific</option>
              </select>
            </Field>
            <Field label="Environment">
              <select className={inputClass} disabled={!canManage} value={environment} onChange={(e) => setEnvironment(e.target.value)}>
                <option value="production">Production</option><option value="staging">Staging</option><option value="sandbox">Sandbox</option>
              </select>
            </Field>
          </div>
          {canManage && <Button type="submit" busy={org.busy}>Save organization</Button>}
        </form>
      </Card>

      {p.organizations.length > 1 && (
        <Card title="Your organizations" description="Switch the organization this browser session works in.">
          {sw.error && <Notice kind="error">{sw.error}</Notice>}
          <ul className="divide-y divide-slate-800/80 text-sm">
            {p.organizations.map((o) => (
              <li key={o.organizationId} className="flex items-center justify-between py-2">
                <span className="text-slate-200">{o.name} <span className="text-xs text-slate-500">({o.role.replace(/_/g, " ")})</span></span>
                {o.organizationId === p.organization.id ? (
                  <span className="text-xs text-teal-400">Current</span>
                ) : (
                  <Button variant="secondary" busy={sw.busy} onClick={() => sw.run(async () => { await api("/api/v1/account/switch-org", { body: { organizationSlug: o.slug } }); window.location.href = "/dashboard"; })}>Switch</Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
