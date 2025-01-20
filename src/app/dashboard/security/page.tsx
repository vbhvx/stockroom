"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, Field, formatDateTime, inputClass, Notice, PageHeader, Spinner, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

interface Mfa { totp: boolean; emailOtp: boolean; recoveryRemaining: number }
interface SessionRow { id: string; userAgent: string | null; ip: string | null; lastSeenAt: string; current: boolean }
interface KeyRow { id: string; name: string; prefix: string; mine: boolean; lastUsedAt: string | null; createdAt: string }

export default function SecurityPage() {
  const [mfa, setMfa] = useState<Mfa | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, s, k] = await Promise.all([
        api<Mfa>("/api/v1/account/mfa"),
        api<{ sessions: SessionRow[] }>("/api/v1/account/sessions"),
        api<{ keys: KeyRow[] }>("/api/v1/account/api-keys"),
      ]);
      setMfa(m);
      setSessions(s.sessions);
      setKeys(k.keys);
    } catch (e: any) {
      setLoadError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!mfa) return loadError ? <Notice kind="error">{loadError}</Notice> : <Spinner />;

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Security" subtitle="Two-factor sign-in, your password, devices and API keys." />
      <TwoFactor mfa={mfa} reload={load} />
      <ChangePassword reload={load} />
      <Sessions sessions={sessions} reload={load} />
      <ApiKeys keys={keys} reload={load} />
    </div>
  );
}

function TwoFactor({ mfa, reload }: { mfa: Mfa; reload: () => Promise<void> }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [password, setPassword] = useState("");
  const [action, setAction] = useState<"off" | "regen" | "emailoff" | null>(null);
  const a = useAsync();

  return (
    <Card id="two-factor" title="Two-factor authentication" description="Asked for after your password. Optional; turn it on here, not at signup.">
      {a.error && <Notice kind="error">{a.error}</Notice>}
      {codes && (
        <div className="mb-4 space-y-2">
          <Notice kind="warn">Save these recovery codes now. Each works once and they are not shown again.</Notice>
          <pre className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-teal-300 grid grid-cols-2 gap-1">{codes.map((c) => <span key={c}>{c}</span>)}</pre>
          <Button variant="secondary" onClick={() => setCodes(null)}>I saved them</Button>
        </div>
      )}

      <div className="space-y-5">
        <div>
          <p className="text-xs font-semibold text-white">Authenticator app {mfa.totp && <span className="ml-2 text-emerald-400">On</span>}</p>
          {!mfa.totp && !setup && (
            <Button className="mt-2" busy={a.busy} onClick={() => a.run(async () => setSetup(await api("/api/v1/account/mfa/totp", { method: "POST", body: {} })))}>Set up authenticator</Button>
          )}
          {setup && (
            <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); a.run(async () => { const r = await api<{ recoveryCodes: string[] }>("/api/v1/account/mfa/totp", { method: "PUT", body: { code } }); setCodes(r.recoveryCodes); setSetup(null); setCode(""); await reload(); }); }}>
              <p className="text-xs text-slate-400">Add this key to your authenticator app (type the key, or open the link on your phone), then enter the 6-digit code.</p>
              <code className="block break-all rounded-lg border border-slate-800 bg-slate-950 p-2 text-xs text-teal-300">{setup.secret}</code>
              <a className="text-xs text-teal-400 underline" href={setup.uri}>Open in authenticator app</a>
              <Field label="6-digit code"><input className={inputClass} required inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
              <Button type="submit" busy={a.busy}>Confirm and turn on</Button>
            </form>
          )}
          {mfa.totp && (
            <p className="mt-1 text-xs text-slate-400">{mfa.recoveryRemaining} recovery codes left.</p>
          )}
        </div>

        <div>
          <p className="text-xs font-semibold text-white">Emailed codes {mfa.emailOtp && <span className="ml-2 text-emerald-400">On</span>}</p>
          <p className="text-xs text-slate-400">Needs a verified email.</p>
          {!mfa.emailOtp ? (
            <Button className="mt-2" variant="secondary" busy={a.busy} onClick={() => a.run(async () => { await api("/api/v1/account/mfa/email", { method: "PUT", body: { enabled: true } }); await reload(); })}>Turn on emailed codes</Button>
          ) : (
            <Button className="mt-2" variant="secondary" onClick={() => setAction("emailoff")}>Turn off</Button>
          )}
        </div>

        {mfa.totp && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setAction("regen")}>Regenerate recovery codes</Button>
            <Button variant="danger" onClick={() => setAction("off")}>Turn off authenticator</Button>
          </div>
        )}

        {action && (
          <form
            className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              a.run(async () => {
                if (action === "regen") {
                  const r = await api<{ recoveryCodes: string[] }>("/api/v1/account/mfa/recovery", { body: { password } });
                  setCodes(r.recoveryCodes);
                } else if (action === "off") {
                  await api("/api/v1/account/mfa/totp", { method: "DELETE", body: { password } });
                } else {
                  await api("/api/v1/account/mfa/email", { method: "PUT", body: { enabled: false, password } });
                }
                setAction(null);
                setPassword("");
                await reload();
              });
            }}
          >
            <Field label="Confirm with your password"><input className={inputClass} type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
            <div className="flex gap-2"><Button type="submit" busy={a.busy}>Confirm</Button><Button type="button" variant="secondary" onClick={() => { setAction(null); setPassword(""); }}>Cancel</Button></div>
          </form>
        )}
      </div>
    </Card>
  );
}

function ChangePassword({ reload }: { reload: () => Promise<void> }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [done, setDone] = useState(false);
  const a = useAsync();
  return (
    <Card title="Change password" description="Other devices are signed out when you change it.">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api("/api/v1/account/password", { body: { currentPassword: current, newPassword: next } }); setDone(true); setCurrent(""); setNext(""); await reload(); }); }}>
        {a.error && <Notice kind="error">{a.error}</Notice>}
        {done && <Notice kind="success">Password changed. Other devices were signed out.</Notice>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Current password"><input className={inputClass} type="password" required value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="New password" hint="At least 8 characters."><input className={inputClass} type="password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></Field>
        </div>
        <Button type="submit" busy={a.busy}>Change password</Button>
      </form>
    </Card>
  );
}

function Sessions({ sessions, reload }: { sessions: SessionRow[]; reload: () => Promise<void> }) {
  const a = useAsync();
  return (
    <Card title="Devices and sessions" description="Where you are signed in. Revoke any you do not recognise.">
      {a.error && <Notice kind="error">{a.error}</Notice>}
      <ul className="divide-y divide-slate-800/80 text-sm">
        {sessions.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="truncate text-slate-200">{(s.userAgent || "Unknown device").slice(0, 70)} {s.current && <span className="ml-1 text-xs text-teal-400">This device</span>}</p>
              <p className="text-[11px] text-slate-500">{s.ip || "unknown IP"} - last active {formatDateTime(s.lastSeenAt)}</p>
            </div>
            {!s.current && <Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => { await api(`/api/v1/account/sessions/${s.id}`, { method: "DELETE" }); await reload(); })}>Revoke</Button>}
          </li>
        ))}
      </ul>
      {sessions.length > 1 && (
        <Button className="mt-3" variant="secondary" busy={a.busy} onClick={() => a.run(async () => { await api("/api/v1/account/sessions", { method: "DELETE" }); await reload(); })}>Sign out all other devices</Button>
      )}
    </Card>
  );
}

function ApiKeys({ keys, reload }: { keys: KeyRow[]; reload: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const a = useAsync();
  return (
    <Card id="api-keys" title="API keys" description="Use as Authorization: Bearer <key> on /api/v1 data endpoints. A key acts as you in this organization. Needs a verified email.">
      {a.error && <Notice kind="error">{a.error}</Notice>}
      {created && (
        <div className="mb-3 space-y-2">
          <Notice kind="warn">Copy this key now. It is not shown again.</Notice>
          <code className="block break-all rounded-lg border border-slate-800 bg-slate-950 p-2 text-xs text-teal-300">{created}</code>
        </div>
      )}
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); a.run(async () => { const r = await api<{ key: string }>("/api/v1/account/api-keys", { body: { name } }); setCreated(r.key); setName(""); await reload(); }); }}>
        <div className="min-w-[12rem] flex-1"><Field label="Key name"><input className={inputClass} required value={name} onChange={(e) => setName(e.target.value)} placeholder="Storefront sync" /></Field></div>
        <Button type="submit" busy={a.busy}>Create key</Button>
      </form>
      <ul className="mt-4 divide-y divide-slate-800/80 text-sm">
        {keys.length === 0 && <li className="py-2 text-xs text-slate-400">No active keys.</li>}
        {keys.map((k) => (
          <li key={k.id} className="flex items-center justify-between gap-3 py-2">
            <div>
              <p className="text-slate-200">{k.name} <code className="text-xs text-slate-500">{k.prefix}...</code></p>
              <p className="text-[11px] text-slate-500">Created {formatDateTime(k.createdAt)} - {k.lastUsedAt ? `used ${formatDateTime(k.lastUsedAt)}` : "never used"}{k.mine ? "" : " - created by a teammate"}</p>
            </div>
            <Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => { await api(`/api/v1/account/api-keys/${k.id}`, { method: "DELETE" }); await reload(); })}>Revoke</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
