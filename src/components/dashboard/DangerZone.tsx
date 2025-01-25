"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Field, inputClass, Notice, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

/** Deactivate (data kept, reactivate by logging in) or delete (permanent). Both need the password. */
export function DangerZone() {
  const router = useRouter();
  const [mode, setMode] = useState<"deactivate" | "delete" | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState(false);
  const { busy, error, run } = useAsync();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    await run(async () => {
      await api(mode === "delete" ? "/api/v1/account/delete" : "/api/v1/account/deactivate", { body: { password } });
      router.push("/login");
      router.refresh();
    });
  };

  return (
    <Card id="danger" title="Deactivate or delete account" description="Both ask for your password." tone="danger">
      {!mode ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setMode("deactivate")}>Deactivate account</Button>
          <Button variant="danger" onClick={() => setMode("delete")}>Delete account</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Notice kind="warn">
            {mode === "deactivate"
              ? "Deactivating signs you out everywhere and stops your API keys. Your data is kept. Log in again to reactivate."
              : "Deleting permanently removes your account and every organization where you are the only member, with its catalog, inventory, orders, audit trail and API keys. This cannot be undone."}
          </Notice>
          {error && <Notice kind="error">{error}</Notice>}
          <Field label="Confirm with your password">
            <input className={inputClass} type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </Field>
          {mode === "delete" && (
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I understand this is permanent.
            </label>
          )}
          <div className="flex gap-2">
            <Button type="submit" variant={mode === "delete" ? "danger" : "primary"} busy={busy} disabled={mode === "delete" && !confirm}>
              {mode === "delete" ? "Delete my account" : "Deactivate my account"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => { setMode(null); setPassword(""); setConfirm(false); }}>Cancel</Button>
          </div>
        </form>
      )}
    </Card>
  );
}
