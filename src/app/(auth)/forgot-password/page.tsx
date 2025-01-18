"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button, Field, inputClass, Notice, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { busy, error, run } = useAsync();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await run(async () => {
      await api("/api/v1/auth/forgot-password", { body: { email } });
      setSent(true);
    });
  };

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter your email and we will send a reset link."
      footer={<Link href="/login" className="text-teal-400 hover:text-teal-300">Back to log in</Link>}
    >
      {sent ? (
        <Notice kind="success">If that email has an account, a reset link is on its way. It works once and expires in an hour.</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <Notice kind="error">{error}</Notice>}
          <Field label="Email">
            <input className={inputClass} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Button type="submit" busy={busy} className="w-full">Send reset link</Button>
        </form>
      )}
    </AuthShell>
  );
}
