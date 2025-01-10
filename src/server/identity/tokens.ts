import { randomInt } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db/client";
import { authTokens } from "@/db/schema";
import { hashToken, newId, randomToken } from "../security/crypto";

export type TokenType = "email_verify" | "password_reset" | "email_otp";

const TTL_SECONDS: Record<TokenType, number> = {
  email_verify: 60 * 60 * 24,
  password_reset: 60 * 60,
  email_otp: 60 * 10,
};

const markUsed = (userId: string, type: TokenType) =>
  db
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(authTokens.userId, userId), eq(authTokens.type, type), isNull(authTokens.usedAt)));

/** Issues a single-use link token. Older unused tokens of the same type are invalidated. */
export async function issueToken(userId: string, type: TokenType): Promise<string> {
  const raw = randomToken(32);
  await markUsed(userId, type);
  await db.insert(authTokens).values({
    id: newId("tok"),
    userId,
    type,
    tokenHash: hashToken(`${type}:${raw}`),
    expiresAt: new Date(Date.now() + TTL_SECONDS[type] * 1000),
  });
  return raw;
}

/** Consumes a link token exactly once. Returns the user id, or null if unknown, used or expired. */
export async function consumeToken(raw: string, type: TokenType): Promise<string | null> {
  if (!raw || raw.length > 200) return null;
  const [claimed] = await db
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.tokenHash, hashToken(`${type}:${raw}`)),
        eq(authTokens.type, type),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, new Date())
      )
    )
    .returning({ userId: authTokens.userId });
  return claimed?.userId ?? null;
}

/** Emailed 6-digit code, stored hashed and bound to the user. */
export async function issueOtp(userId: string): Promise<string> {
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  await markUsed(userId, "email_otp");
  await db.insert(authTokens).values({
    id: newId("tok"),
    userId,
    type: "email_otp",
    tokenHash: hashToken(`otp:${userId}:${code}`),
    expiresAt: new Date(Date.now() + TTL_SECONDS.email_otp * 1000),
  });
  return code;
}

export async function verifyOtp(userId: string, code: string): Promise<boolean> {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const claimed = await db
    .update(authTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(authTokens.userId, userId),
        eq(authTokens.type, "email_otp"),
        eq(authTokens.tokenHash, hashToken(`otp:${userId}:${clean}`)),
        isNull(authTokens.usedAt),
        gt(authTokens.expiresAt, new Date())
      )
    )
    .returning({ id: authTokens.id });
  return claimed.length === 1;
}
