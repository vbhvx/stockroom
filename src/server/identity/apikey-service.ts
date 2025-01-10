import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { apiKeys } from "@/db/schema";
import { AppError } from "../errors/app-error";
import { API_KEY_PREFIX } from "../auth/session";
import { hashToken, newId, randomToken } from "../security/crypto";
import { assertWithinLimit } from "../billing/limits";
import { recordActivity } from "./events";
import { requireVerifiedEmail } from "./identity-service";

/** Keys belong to one organization and act as their creator there. Listed per organization for admins, per user otherwise. */
export async function listApiKeys(organizationId: string, userId: string, seeAll: boolean) {
  const keys = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.organizationId, organizationId), isNull(apiKeys.revokedAt), seeAll ? undefined : eq(apiKeys.userId, userId)))
    .orderBy(desc(apiKeys.createdAt));
  return keys.map((k) => ({
    id: k.id,
    name: k.name,
    prefix: k.prefix,
    mine: k.userId === userId,
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    createdAt: k.createdAt.toISOString(),
  }));
}

/** Rule: creating a key needs a verified email. The plaintext key is returned once; only its hash is kept. */
export async function createApiKey(organizationId: string, userId: string, name: string) {
  await requireVerifiedEmail(userId, "create API keys");
  await assertWithinLimit(organizationId, "apiKeys");
  const raw = `${API_KEY_PREFIX}${randomToken(24)}`;
  const [key] = await db
    .insert(apiKeys)
    .values({ id: newId("key"), userId, organizationId, name, prefix: raw.slice(0, 10), keyHash: hashToken(raw) })
    .returning();
  await recordActivity(userId, "apikey.created", name);
  return { id: key.id, name: key.name, prefix: key.prefix, key: raw };
}

export async function revokeApiKey(organizationId: string, userId: string, id: string, isAdmin: boolean) {
  const res = await db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.organizationId, organizationId), isNull(apiKeys.revokedAt), isAdmin ? undefined : eq(apiKeys.userId, userId)))
    .returning({ id: apiKeys.id });
  if (res.length !== 1) throw new AppError("API key not found", 404, "NOT_FOUND");
  await recordActivity(userId, "apikey.revoked");
}
