"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button, Field, inputClass, Notice, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

type Method = "totp" | "email" | "recovery";
const LABEL: Record<Method, string> = { totp: "Authenticator app", email: "Emailed code", recovery: "Recovery code" };

export default function VerifyOtpPage() {
  return (
    <Suspense fallback={null}>
      <OtpForm />
    </Suspense>
  );
}

function OtpForm() {
  const router = useRouter();
  const nextParam = useSearchParams().get("next");
  const next = nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : null;
  const [methods, setMethods] = useState<Method[]>([]);
  const [method, setMethod] = useState<Method>("totp");
  const [code, setCode] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const { busy, error, setError, run } = useAsync();

  useEffect(() => {
    api<{ methods: Method[] }>("/api/v1/auth/mfa/methods")
      .then((d) => {
        setMethods(d.methods);
        setMethod(d.methods[0]);
      })
      .catch(() => setError("Your sign-in expired. Log in again."));
  }, [setError]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await run(async () => {
      const d = await api<{ next: string }>("/api/v1/auth/mfa/verify", { body: { method, code } });
      router.push(d.next === "/onboarding" ? "/onboarding" : next || d.next);
      router.refresh();
    });
  };

  const sendEmail = async () => {
    await run(async () => {
      await api("/api/v1/auth/mfa/send-code", { method: "POST", body: {} });
      setInfo("A code is on its way. It expires in 10 minutes.");
    });
  };

  return (
    <AuthShell title="Two-factor check" subtitle="Enter a code to finish logging in." footer={<Link href="/login" className="text-teal-400 hover:text-teal-300">Start over</Link>}>
      <div className="flex gap-1.5">
        {methods.map((m) => (
          <button key={m} type="button" onClick={() => { setMethod(m); setCode(""); setInfo(null); }} className={`flex-1 rounded-lg border px-2 py-1.5 text-xs ${method === m ? "border-teal-500/40 bg-teal-500/15 text-teal-300" : "border-slate-700/60 bg-slate-800/60 text-slate-400"}`}>
            {LABEL[m]}
          </button>
        ))}
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {info && <Notice kind="success">{info}</Notice>}
      <form onSubmit={submit} className="space-y-4">
        <Field label={method === "recovery" ? "Recovery code" : "6-digit code"}>
          <input className={inputClass} required autoFocus inputMode={method === "recovery" ? "text" : "numeric"} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
        </Field>
        {method === "email" && (
          <button type="button" onClick={sendEmail} className="text-xs text-teal-400 hover:text-teal-300">Send me a code</button>
        )}
        <Button type="submit" busy={busy} className="w-full">Verify and log in</Button>
      </form>
    </AuthShell>
  );
}
