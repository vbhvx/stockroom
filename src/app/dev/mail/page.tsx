import { notFound } from "next/navigation";
import { desc } from "drizzle-orm";
import { db } from "@/db/client";
import { devEmails } from "@/db/schema";

export const dynamic = "force-dynamic";

/** Development mail outbox. No provider is configured, so this is where verification and reset links show up. */
export default async function DevMailPage() {
  if (process.env.NODE_ENV === "production" && process.env.MAIL_DEV_OUTBOX !== "1") notFound();
  const mails = await db.select().from(devEmails).orderBy(desc(devEmails.createdAt)).limit(50);
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <h1 className="text-xl font-bold text-white">Dev mail outbox</h1>
      <p className="text-xs text-slate-400">Nothing is sent. These are the messages the app would have emailed.</p>
      {mails.length === 0 && <p className="text-sm text-slate-400">No messages yet.</p>}
      {mails.map((m) => (
        <article key={m.id} className="space-y-1 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <p className="text-xs text-slate-500">To {m.toEmail} - {m.createdAt.toISOString()}</p>
          <h2 className="text-sm font-semibold text-white">{m.subject}</h2>
          <pre className="whitespace-pre-wrap text-xs text-slate-300">{m.body}</pre>
          {m.link && <a className="text-xs text-teal-400 underline" href={m.link}>{m.link}</a>}
        </article>
      ))}
    </main>
  );
}
