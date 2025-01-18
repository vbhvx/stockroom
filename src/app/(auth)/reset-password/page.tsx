"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button, Field, inputClass, Notice, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ResetForm />
    </Suspense>
  );
}

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const { busy, error, run } = useAsync();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await run(async () => {
      await api("/api/v1/auth/reset-password", { body: { token, password } });
      setDone(true);
      setTimeout(() => router.push("/login"), 1500);
    });
  };

  return (
    <AuthShell title="Choose a new password" subtitle="You will be signed out everywhere." footer={<Link href="/login" className="text-teal-400 hover:text-teal-300">Back to log in</Link>}>
      {!token ? (
        <Notice kind="error">This link is missing its token. Request a new reset link.</Notice>
      ) : done ? (
        <Notice kind="success">Password updated. Taking you to log in.</Notice>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <Notice kind="error">{error}</Notice>}
          <Field label="New password" hint="At least 8 characters.">
            <input className={inputClass} type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </Field>
          <Button type="submit" busy={busy} className="w-full">Set password</Button>
        </form>
      )}
    </AuthShell>
  );
}
