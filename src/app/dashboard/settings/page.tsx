"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Check, LifeBuoy, LogOut, Store, UserCircle } from "lucide-react";
import { SettingsForms } from "@/components/dashboard/SettingsForms";
import { DangerZone } from "@/components/dashboard/DangerZone";

interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
  organization: { id: string; name: string; slug: string };
  stores: Array<{ id: string; name: string; currency: string }>;
}

// "canApproveRefund" -> "Approve refund"
const readablePermission = (p: string) =>
  p.replace(/^can/, "").replace(/([A-Z])/g, " $1").trim().replace(/^\w/, (c) => c.toUpperCase()).replace(/ (\w)/g, (_, c) => " " + c.toLowerCase());
const readableRole = (r: string) => r.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

export default function SettingsPage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    fetch("/api/v1/auth/me")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((json) => setUser(json.data.user))
      .catch(() => setError(true));
  }, []);

  const handleLogout = async () => {
    setSigningOut(true);
    await fetch("/api/v1/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white tracking-tight">Settings</h1>
        <p className="text-sm text-slate-400 mt-1">Your account, your organization and what your role lets you do.</p>
      </div>

      {error && <p className="text-sm text-rose-400">Your account could not load. Refresh the page to try again.</p>}

      <section className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-6 space-y-4">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><UserCircle className="h-4 w-4 text-teal-400" />Account</h2>
        {user ? (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">
            <div><dt className="text-slate-500">Name</dt><dd className="text-slate-100 font-medium">{user.name}</dd></div>
            <div><dt className="text-slate-500">Email</dt><dd className="text-slate-100 font-medium">{user.email}</dd></div>
            <div><dt className="text-slate-500">Role</dt><dd className="text-slate-100 font-medium">{readableRole(user.role)}</dd></div>
            <div><dt className="text-slate-500 flex items-center gap-1"><Building2 className="h-3.5 w-3.5" />Organization</dt><dd className="text-slate-100 font-medium">{user.organization.name}</dd></div>
          </dl>
        ) : (
          !error && <p className="text-sm text-slate-500">Loading your account…</p>
        )}
        <p className="text-xs text-slate-500">An owner or admin changes names and roles in Staff &amp; RBAC.</p>
      </section>

      <SettingsForms />

      {user && (
        <section className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-6 space-y-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Store className="h-4 w-4 text-teal-400" />Stores</h2>
          <ul className="divide-y divide-slate-800/80 text-sm">
            {user.stores.map((s) => (
              <li key={s.id} className="flex justify-between py-2"><span className="text-slate-200">{s.name}</span><span className="text-slate-500">{s.currency}</span></li>
            ))}
          </ul>
        </section>
      )}

      {user && (
        <section className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-6 space-y-4">
          <h2 className="text-sm font-semibold text-white">What your role can do</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
            {user.permissions.map((p) => (
              <li key={p} className="flex items-center gap-2 text-slate-300"><Check className="h-4 w-4 text-teal-400" />{readablePermission(p)}</li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <a href="/dashboard/help" className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-5 hover:border-teal-500/40 transition-colors">
          <LifeBuoy className="h-5 w-5 text-teal-400" />
          <h3 className="mt-3 text-sm font-semibold text-white">Help and support</h3>
          <p className="mt-1 text-sm text-slate-400">Search help articles or open a support request.</p>
        </a>
        <button
          type="button"
          onClick={handleLogout}
          disabled={signingOut}
          className="text-left rounded-xl border border-slate-800/80 bg-slate-900/60 p-5 hover:border-rose-500/40 transition-colors disabled:opacity-60"
        >
          <LogOut className="h-5 w-5 text-rose-400" />
          <h3 className="mt-3 text-sm font-semibold text-white">{signingOut ? "Signing out…" : "Sign out"}</h3>
          <p className="mt-1 text-sm text-slate-400">End this session on this device.</p>
        </button>
      </section>

      <DangerZone />
    </div>
  );
}
