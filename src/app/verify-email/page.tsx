"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { Notice } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <Verify />
    </Suspense>
  );
}

function Verify() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<"working" | "ok" | "error">(token ? "working" : "error");
  const [message, setMessage] = useState(token ? "" : "This link is missing its token.");
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // the link works once; React strict mode must not spend it twice
    api("/api/v1/auth/verify-email", { body: { token } })
      .then(() => setState("ok"))
      .catch((e) => {
        setState("error");
        setMessage(e.message);
      });
  }, [token]);

  return (
    <AuthShell title="Email verification" footer={<Link href="/dashboard" className="text-teal-400 hover:text-teal-300">Go to the dashboard</Link>}>
      {state === "working" && <Notice kind="info">Checking your link...</Notice>}
      {state === "ok" && <Notice kind="success">Your email is verified. You can now create API keys and turn on emailed codes.</Notice>}
      {state === "error" && <Notice kind="error">{message || "This link is invalid or has expired."} Sign in and use Resend on the banner to get a new one.</Notice>}
    </AuthShell>
  );
}
