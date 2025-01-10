import { db } from "@/db/client";
import { activityEvents, notifications } from "@/db/schema";
import { newId } from "../security/crypto";

/** Appends to the account activity feed (Profile, dashboard). Never throws: logging must not break the action. */
export async function recordActivity(userId: string, action: string, detail?: string, ip?: string | null) {
  await db
    .insert(activityEvents)
    .values({ id: newId("act"), userId, action, detail: detail ?? null, ip: ip ?? null })
    .catch(() => undefined);
}

export async function notify(userId: string, title: string, body: string, href?: string) {
  await db
    .insert(notifications)
    .values({ id: newId("ntf"), userId, title, body, href: href ?? null })
    .catch(() => undefined);
}
