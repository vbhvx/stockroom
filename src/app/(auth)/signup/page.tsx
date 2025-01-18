"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { AuthShell } from "@/components/auth/AuthShell";
import { OAuthButtons } from "@/components/auth/OAuthButtons";
import { Button, Field, inputClass, Notice } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";
import { PLANS, isPlanKey, formatPrice } from "@/server/billing/plans";

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <SignupForm />
    </Suspense>
  );
}

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const planParam = params.get("plan");
  const plan = isPlanKey(planParam) ? PLANS[planParam] : null;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let timezone: string | undefined;
      try {
        timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        timezone = undefined;
      }
      await api("/api/v1/auth/register", { body: { name: name || undefined, email, password, plan: plan?.key, timezone } });
      router.push("/onboarding");
      router.refresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Create your Stockroom account"
      subtitle="Set up an organization, add stock and start taking orders."
      footer={<>Already have an account? <Link href="/login" className="text-teal-400 hover:text-teal-300">Log in</Link></>}
    >
      {plan && (
        <Notice kind="info">
          You chose the <strong>{plan.name}</strong> plan ({formatPrice(plan.priceCents)}/month, simulated). You can change it later in Billing.
        </Notice>
      )}
      {error && (
        <div role="alert" className="flex items-center gap-2 p-3 text-xs bg-red-500/10 border border-red-500/20 rounded-lg text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      <OAuthButtons />
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name (optional)">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </Field>
        <Field label="Work email">
          <input className={inputClass} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@company.com" />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <input className={inputClass} type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </Field>
        <Button type="submit" busy={busy} className="w-full">Create account</Button>
      </form>
      <p className="text-[11px] text-slate-500">We send a verification email. It does not block you from using the app.</p>
    </AuthShell>
  );
}
