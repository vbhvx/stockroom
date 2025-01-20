"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Card, Field, formatDateTime, inputClass, Notice, PageHeader, Spinner, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";

interface Thread { id: string; subject: string; status: string; updatedAt: string; preview: string }
interface Detail { id: string; subject: string; status: string; messages: Array<{ id: string; fromTeam: boolean; body: string; createdAt: string }> }

export default function MessagesPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Messages />
    </Suspense>
  );
}

function Messages() {
  const initial = useSearchParams().get("thread");
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [open, setOpen] = useState<string | null>(initial);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [reply, setReply] = useState("");
  const a = useAsync();

  const load = useCallback(() => api<{ threads: Thread[] }>("/api/v1/support/threads").then((d) => setThreads(d.threads)).catch(() => setThreads([])), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!open) { setDetail(null); return; }
    api<Detail>(`/api/v1/support/threads/${open}`).then(setDetail).catch(() => setDetail(null));
  }, [open]);

  if (!threads) return <Spinner />;
  const refresh = async () => { await load(); if (open) setDetail(await api<Detail>(`/api/v1/support/threads/${open}`)); };

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Messages" subtitle="Support conversations with the Stockroom team." />
      {a.error && <Notice kind="error">{a.error}</Notice>}
      <div className="grid grid-cols-1 md:grid-cols-[16rem_1fr] gap-4">
        <div className="space-y-2">
          <Button variant="secondary" className="w-full" onClick={() => setOpen(null)}>New conversation</Button>
          <ul className="space-y-1.5">
            {threads.map((t) => (
              <li key={t.id}>
                <button onClick={() => setOpen(t.id)} className={`w-full rounded-lg border p-2.5 text-left text-xs ${open === t.id ? "border-teal-500/40 bg-teal-500/10" : "border-slate-800/80 bg-slate-900/60"}`}>
                  <span className="block truncate font-semibold text-white">{t.subject}</span>
                  <span className="block truncate text-slate-400">{t.preview}</span>
                  <span className={`text-[10px] ${t.status === "open" ? "text-emerald-400" : "text-slate-500"}`}>{t.status}</span>
                </button>
              </li>
            ))}
            {threads.length === 0 && <li className="text-xs text-slate-500">No conversations yet.</li>}
          </ul>
        </div>

        {!open || !detail ? (
          <Card title="New conversation">
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); a.run(async () => { const r = await api<{ id: string }>("/api/v1/support/threads", { body: { subject, body } }); setSubject(""); setBody(""); await load(); setOpen(r.id); }); }}>
              <Field label="Subject"><input className={inputClass} required minLength={3} value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
              <Field label="Message"><textarea className={inputClass} required minLength={5} rows={5} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
              <Button type="submit" busy={a.busy}>Send</Button>
            </form>
          </Card>
        ) : (
          <Card title={detail.subject} description={`Status: ${detail.status}`}>
            <ul className="space-y-3">
              {detail.messages.map((m) => (
                <li key={m.id} className={`rounded-lg border p-3 text-xs ${m.fromTeam ? "border-teal-500/20 bg-teal-500/5 text-slate-200" : "border-slate-800 bg-slate-950/60 text-slate-300"}`}>
                  <p className="mb-1 text-[10px] text-slate-500">{m.fromTeam ? "Stockroom team" : "You"} - {formatDateTime(m.createdAt)}</p>
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </li>
              ))}
            </ul>
            <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api(`/api/v1/support/threads/${detail.id}`, { body: { body: reply } }); setReply(""); await refresh(); }); }}>
              <textarea className={inputClass} required rows={3} value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Write a reply" />
              <div className="flex gap-2">
                <Button type="submit" busy={a.busy}>Reply</Button>
                <Button type="button" variant="secondary" busy={a.busy} onClick={() => a.run(async () => { await api(`/api/v1/support/threads/${detail.id}`, { method: "PATCH", body: { status: detail.status === "open" ? "closed" : "open" } }); await refresh(); })}>
                  {detail.status === "open" ? "Close" : "Reopen"}
                </Button>
              </div>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}
