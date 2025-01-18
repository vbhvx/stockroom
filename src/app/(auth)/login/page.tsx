"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldCheck, ArrowRight, Layers, KeyRound, AlertCircle } from "lucide-react";
import { OAuthButtons } from "@/components/auth/OAuthButtons";

/** Only same-site relative paths are allowed as a post-login destination. */
const safeNext = (next: string | null) => (next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : null);

const OAUTH_ERRORS: Record<string, string> = {
  oauth_unavailable: "That sign-in provider is not available.",
  oauth_state: "The sign-in attempt expired. Try again.",
  oauth_failed: "Could not complete sign-in with that provider.",
};

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [organizationSlug, setOrganizationSlug] = useState("");
  const [loading, setLoading] = useState(false);
  const [deactivated, setDeactivated] = useState(false);
  const [error, setError] = useState<string | null>(OAUTH_ERRORS[params.get("error") ?? ""] ?? null);

  const submit = async (reactivate = false) => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, organizationSlug: organizationSlug || undefined, reactivate: reactivate || undefined }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Authentication failed");
      }
      const data = json.data;
      if (data.status === "deactivated") {
        setDeactivated(true);
        return;
      }
      if (data.status === "mfa") {
        router.push(`/verify-otp${next ? `?next=${encodeURIComponent(next)}` : ""}`);
        router.refresh();
        return;
      }
      // Unfinished onboarding always wins over the page the user first asked for.
      router.push(data.next === "/onboarding" ? "/onboarding" : next || data.next || "/dashboard");
      router.refresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setDeactivated(false);
    submit();
  };

  const quickSwitch = (roleEmail: string, orgSlug = "stockroom-global") => {
    setDeactivated(false);
    setEmail(roleEmail);
    setPassword("Password123!");
    setOrganizationSlug(orgSlug);
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-slate-950 text-slate-100">
      <div className="w-full max-w-md space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center h-12 w-12 rounded-xl bg-teal-500/10 border border-teal-500/30 text-teal-400 mb-2 shadow-lg shadow-teal-500/10">
            <Layers className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Log in to Stockroom</h1>
          <p className="text-sm text-slate-400">
            Operations and inventory control for your team
          </p>
        </div>

        {/* Login Card */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-2xl backdrop-blur-xl space-y-5">
          {error && (
            <div className="flex items-center gap-2 p-3 text-xs bg-red-500/10 border border-red-500/20 rounded-lg text-red-400">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {deactivated && (
            <div className="space-y-2 p-3 text-xs bg-amber-500/10 border border-amber-500/20 rounded-lg text-amber-300">
              <p>This account is deactivated. Your data is kept. You can reactivate it and log in.</p>
              <button type="button" onClick={() => submit(true)} disabled={loading} className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-semibold">
                Reactivate and log in
              </button>
            </div>
          )}

          <OAuthButtons next={next ?? undefined} />

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Staff Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500"
                placeholder="staff@stockroom.internal"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-300">Password</label>
                <Link href="/forgot-password" className="text-[11px] text-teal-400 hover:text-teal-300">Forgot password?</Link>
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500"
                placeholder="••••••••••••"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Organization slug <span className="text-slate-500">(optional)</span>
              </label>
              <input
                type="text"
                value={organizationSlug}
                onChange={(e) => setOrganizationSlug(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500"
                placeholder="stockroom-global"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-teal-500 hover:bg-teal-400 text-slate-950 font-semibold rounded-lg text-sm transition-all shadow-md shadow-teal-500/20 flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {loading ? (
                "Signing In..."
              ) : (
                <>
                  <span>Log in</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          {/* Demo Role Switcher */}
          <div className="pt-4 border-t border-slate-800/80">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
              <KeyRound className="h-3 w-3 text-teal-400" />
              Quick Demo Personas
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => quickSwitch("owner@stockroom.internal")}
                className="px-2 py-1 text-xs rounded bg-slate-800/80 hover:bg-slate-700 text-teal-300 border border-slate-700/60"
              >
                Owner
              </button>
              <button
                type="button"
                onClick={() => quickSwitch("inventory@stockroom.internal")}
                className="px-2 py-1 text-xs rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/60"
              >
                Inventory Mgr
              </button>
              <button
                type="button"
                onClick={() => quickSwitch("order@stockroom.internal")}
                className="px-2 py-1 text-xs rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/60"
              >
                Order Mgr
              </button>
              <button
                type="button"
                onClick={() => quickSwitch("finance@stockroom.internal")}
                className="px-2 py-1 text-xs rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/60"
              >
                Finance
              </button>
              <button
                type="button"
                onClick={() => quickSwitch("fulfillment@stockroom.internal")}
                className="px-2 py-1 text-xs rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/60"
              >
                Fulfillment
              </button>
              <button
                type="button"
                onClick={() => quickSwitch("viewer@stockroom.internal")}
                className="px-2 py-1 text-xs rounded bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700/60"
              >
                Viewer
              </button>
              <button
                type="button"
                onClick={() => quickSwitch("admin@acme.internal", "acme-retail")}
                className="px-2 py-1 text-xs rounded bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30"
              >
                Tenant B (Acme)
              </button>
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-slate-400">
          New to Stockroom? <Link href="/signup" className="text-teal-400 hover:text-teal-300">Sign up</Link>
        </p>

        {/* Security Footer Notice */}
        <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="h-4 w-4 text-emerald-500" />
          <span>Tenant Isolated &bull; RBAC Protected &bull; Traceable Ledger</span>
        </div>
      </div>
    </div>
  );
}

