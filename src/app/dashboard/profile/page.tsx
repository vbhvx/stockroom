"use client";

import { useEffect, useState } from "react";
import { Check, Mail } from "lucide-react";
import { Button, Card, formatDate, formatDateTime, Notice, PageHeader, Spinner, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

interface Profile {
  name: string; email: string; jobTitle: string | null; role: string; emailVerified: boolean; totpEnabled: boolean; emailOtpEnabled: boolean; createdAt: string;
  organization: { name: string; plan: string; region: string; environment: string };
  organizations: Array<{ organizationId: string; name: string; role: string }>;
}
interface Event { id: string; action: string; detail: string | null; ip: string | null; createdAt: string }
const readable = (a: string) => a.replace(/[._]/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export default function ProfilePage() {
  const [p, setP] = useState<Profile | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [sent, setSent] = useState(false);
  const a = useAsync();
  useEffect(() => {
    api<Profile>("/api/v1/account/profile").then(setP).catch(() => undefined);
    api<{ events: Event[] }>("/api/v1/account/activity").then((d) => setEvents(d.events)).catch(() => undefined);
  }, []);
  if (!p) return <Spinner />;

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Profile" subtitle="Your personal details, how you sign in, and what you did lately." />
      <Card title="Personal information">
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">
          <div><dt className="text-slate-500">Name</dt><dd className="font-medium text-slate-100">{p.name}</dd></div>
          <div><dt className="text-slate-500">Email</dt><dd className="font-medium text-slate-100">{p.email} {p.emailVerified ? <span className="ml-1 text-xs text-emerald-400">Verified</span> : <span className="ml-1 text-xs text-amber-400">Not verified</span>}</dd></div>
          <div><dt className="text-slate-500">Job title</dt><dd className="font-medium text-slate-100">{p.jobTitle || "Not set"}</dd></div>
          <div><dt className="text-slate-500">Access role</dt><dd className="font-medium capitalize text-slate-100">{p.role.replace(/_/g, " ")}</dd></div>
          <div><dt className="text-slate-500">Organization</dt><dd className="font-medium text-slate-100">{p.organization.name}</dd></div>
          <div><dt className="text-slate-500">Member since</dt><dd className="font-medium text-slate-100">{formatDate(p.createdAt)}</dd></div>
        </dl>
        {!p.emailVerified && (
          <div className="mt-4 space-y-2">
            {a.error && <Notice kind="error">{a.error}</Notice>}
            {sent ? <Notice kind="success">Verification link sent. Check the dev mail outbox at /dev/mail when running locally.</Notice> : (
              <Button variant="secondary" busy={a.busy} onClick={() => a.run(async () => { await api("/api/v1/auth/resend-verification", { body: {} }); setSent(true); })}><Mail className="h-4 w-4" />Resend verification email</Button>
            )}
          </div>
        )}
      </Card>

      <Card title="Sign-in and connected accounts" description="Social sign-in appears here once it is configured for this deployment.">
        <ul className="space-y-1.5 text-sm text-slate-300">
          <li className="flex items-center gap-2"><Check className="h-4 w-4 text-teal-400" />Password</li>
          <li className="flex items-center gap-2">{p.totpEnabled ? <Check className="h-4 w-4 text-teal-400" /> : <span className="h-4 w-4" />}Authenticator app {p.totpEnabled ? "on" : "off"}</li>
          <li className="flex items-center gap-2">{p.emailOtpEnabled ? <Check className="h-4 w-4 text-teal-400" /> : <span className="h-4 w-4" />}Emailed codes {p.emailOtpEnabled ? "on" : "off"}</li>
        </ul>
        <p className="mt-3 text-xs text-slate-500">Manage these in Security. Your memberships: {p.organizations.map((o) => `${o.name} (${o.role.replace(/_/g, " ")})`).join(", ")}.</p>
      </Card>

      <Card title="Activity history">
        {events.length === 0 ? <p className="text-xs text-slate-400">Nothing yet.</p> : (
          <ul className="divide-y divide-slate-800/80 text-xs">
            {events.map((e) => (
              <li key={e.id} className="flex justify-between gap-3 py-2 text-slate-300">
                <span>{readable(e.action)}{e.detail ? <span className="text-slate-500"> - {e.detail}</span> : null}</span>
                <span className="shrink-0 text-slate-500">{formatDateTime(e.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
