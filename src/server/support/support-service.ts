import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { supportThreads, supportMessages } from "@/db/schema";
import { AppError } from "../errors/app-error";
import { rateLimit } from "../security/rate-limit";
import { newId } from "../security/crypto";
import { notify } from "../identity/events";

const ACK = "Thanks for writing in. Your message is with the Stockroom team. We reply in this thread, usually within one working day.";

export async function listThreads(userId: string) {
  const threads = await db.select().from(supportThreads).where(eq(supportThreads.userId, userId)).orderBy(desc(supportThreads.updatedAt));
  const out = [];
  for (const t of threads) {
    const [last] = await db.select().from(supportMessages).where(eq(supportMessages.threadId, t.id)).orderBy(desc(supportMessages.createdAt)).limit(1);
    out.push({ id: t.id, subject: t.subject, status: t.status, updatedAt: t.updatedAt.toISOString(), preview: last?.body.slice(0, 120) ?? "" });
  }
  return out;
}

export async function getThread(userId: string, id: string) {
  const [t] = await db.select().from(supportThreads).where(and(eq(supportThreads.id, id), eq(supportThreads.userId, userId))).limit(1);
  if (!t) throw new AppError("Conversation not found", 404, "NOT_FOUND");
  const messages = await db.select().from(supportMessages).where(eq(supportMessages.threadId, id)).orderBy(supportMessages.createdAt);
  return { id: t.id, subject: t.subject, status: t.status, messages: messages.map((m) => ({ id: m.id, fromTeam: m.fromTeam, body: m.body, createdAt: m.createdAt.toISOString() })) };
}

/** Opens a ticket. There is no live agent: the thread gets an automatic acknowledgement from the team. */
export async function createThread(userId: string, organizationId: string, subject: string, body: string) {
  rateLimit("support-new", userId, 5, 3600);
  const id = newId("thr");
  await db.transaction(async (tx) => {
    await tx.insert(supportThreads).values({ id, userId, organizationId, subject });
    const now = Date.now();
    await tx.insert(supportMessages).values([
      { id: newId("msg"), threadId: id, body, fromTeam: false, createdAt: new Date(now) },
      { id: newId("msg"), threadId: id, body: ACK, fromTeam: true, createdAt: new Date(now + 1) },
    ]);
  });
  await notify(userId, "Support request received", subject, "/dashboard/messages");
  return id;
}

export async function reply(userId: string, id: string, body: string) {
  rateLimit("support-reply", userId, 30, 3600);
  const [t] = await db.select().from(supportThreads).where(and(eq(supportThreads.id, id), eq(supportThreads.userId, userId))).limit(1);
  if (!t) throw new AppError("Conversation not found", 404, "NOT_FOUND");
  await db.insert(supportMessages).values({ id: newId("msg"), threadId: id, body });
  await db.update(supportThreads).set({ status: "open", updatedAt: new Date() }).where(eq(supportThreads.id, id));
}

export async function setStatus(userId: string, id: string, status: "open" | "closed") {
  const res = await db.update(supportThreads).set({ status, updatedAt: new Date() }).where(and(eq(supportThreads.id, id), eq(supportThreads.userId, userId))).returning({ id: supportThreads.id });
  if (res.length !== 1) throw new AppError("Conversation not found", 404, "NOT_FOUND");
}
