"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button, Card, Field, inputClass, Notice, PageHeader, useAsync } from "@/components/ui/kit";
import { api } from "@/components/ui/api-client";
import { searchArticles } from "@/server/support/help-articles";

export default function HelpPage() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const a = useAsync();
  const articles = useMemo(() => searchArticles(q), [q]);
  const categories = Array.from(new Set(articles.map((x) => x.category)));

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Help and support" subtitle="Search the help articles or send a support request." />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
        <input className={`${inputClass} pl-9`} placeholder="Search help articles" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search help articles" />
      </div>
      {articles.length === 0 && <p className="text-sm text-slate-400">No article matches. Send us a request below.</p>}
      {categories.map((c) => (
        <section key={c} className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-teal-400">{c}</h2>
          {articles.filter((x) => x.category === c).map((x) => (
            <details key={x.id} className="rounded-xl border border-slate-800/80 bg-slate-900/60 p-4">
              <summary className="cursor-pointer text-sm font-medium text-white">{x.title}</summary>
              <p className="mt-2 text-xs leading-relaxed text-slate-300">{x.body}</p>
            </details>
          ))}
        </section>
      ))}

      <Card title="Contact support" description="Opens a conversation in Messages. We usually reply within one working day.">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); a.run(async () => { const r = await api<{ id: string }>("/api/v1/support/threads", { body: { subject, body } }); router.push(`/dashboard/messages?thread=${r.id}`); }); }}>
          {a.error && <Notice kind="error">{a.error}</Notice>}
          <Field label="Subject"><input className={inputClass} required minLength={3} value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
          <Field label="How can we help?"><textarea className={inputClass} required minLength={5} rows={4} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
          <Button type="submit" busy={a.busy}>Send request</Button>
        </form>
      </Card>
    </div>
  );
}
