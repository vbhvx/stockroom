import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { db } from "@/db/client";
import { staffMemberships, sessions, users, apiKeys } from "@/db/schema";
import { eq, and, isNull } from "drizzle-orm";
import { UnauthorizedError, ForbiddenError } from "../errors/app-error";
import { Role } from "../authorization/roles";
import { getSigningSecretString } from "./secret";
import { hashToken, newId } from "../security/crypto";

const signingKey = () => new TextEncoder().encode(getSigningSecretString());

export const COOKIE_NAME = "stockroom_session";
/** Short-lived cookie that proves the password step passed while two-factor is still pending. */
export const MFA_COOKIE_NAME = "stockroom_mfa";
export const API_KEY_PREFIX = "sk_";
export const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MFA_WINDOW_SECONDS = 10 * 60;

export interface SessionPayload {
  userId: string;
  email: string;
  name: string;
  organizationId: string;
  storeId?: string;
  role: Role;
  /** Server-side session row id; absent when the caller authenticated with an API key. */
  sid?: string;
  via?: "cookie" | "apikey";
}

export interface ClientInfo {
  userAgent?: string | null;
  ip?: string | null;
}

export function clientInfo(req: Request): ClientInfo {
  return {
    userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
    ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null,
  };
}

export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(12);
  return bcrypt.hash(password, salt);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Signs the cookie/Bearer token that points at a server-side session row. */
export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(signingKey());
}

/** Creates the revocable session row and the signed token that points at it. */
export async function createSession(
  payload: Omit<SessionPayload, "sid" | "via">,
  info: ClientInfo = {}
): Promise<string> {
  const sid = newId("ses");
  await db.insert(sessions).values({
    id: sid,
    userId: payload.userId,
    organizationId: payload.organizationId,
    storeId: payload.storeId ?? null,
    token: hashToken(sid), // never the signed token itself
    userAgent: info.userAgent ?? null,
    ip: info.ip ?? null,
    expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
  });
  return createSessionToken({ ...payload, sid });
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey(), { algorithms: ["HS256"] });
    const p = payload as unknown as SessionPayload & { purpose?: string };
    if (!p.userId || !p.organizationId || !p.sid || p.purpose) return null;
    return p;
  } catch {
    return null;
  }
}

/** Checks the session row (not revoked, not expired) and that the account is still active. */
async function sessionRowValid(p: SessionPayload): Promise<boolean> {
  const [row] = await db
    .select({
      userId: sessions.userId,
      organizationId: sessions.organizationId,
      revokedAt: sessions.revokedAt,
      expiresAt: sessions.expiresAt,
      lastSeenAt: sessions.lastSeenAt,
      status: users.status,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(eq(sessions.id, p.sid!))
    .limit(1);
  if (!row || row.userId !== p.userId || row.organizationId !== p.organizationId) return false;
  if (row.revokedAt || row.expiresAt < new Date() || row.status !== "active") return false;
  if (Date.now() - row.lastSeenAt.getTime() > 5 * 60_000) {
    await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, p.sid!)).catch(() => undefined);
  }
  return true;
}

async function activeMembership(userId: string, organizationId: string) {
  const [membership] = await db
    .select({ id: staffMemberships.id, role: staffMemberships.role, status: staffMemberships.status })
    .from(staffMemberships)
    .where(
      and(
        eq(staffMemberships.userId, userId),
        eq(staffMemberships.organizationId, organizationId),
        eq(staffMemberships.status, "active")
      )
    )
    .limit(1);
  return membership;
}

/** API keys act as their creator inside one organization. They stop when revoked, deactivated or unverified. */
async function authenticateApiKey(raw: string): Promise<SessionPayload> {
  const [key] = await db
    .select({
      id: apiKeys.id,
      userId: apiKeys.userId,
      organizationId: apiKeys.organizationId,
      lastUsedAt: apiKeys.lastUsedAt,
      email: users.email,
      name: users.name,
      status: users.status,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(apiKeys)
    .innerJoin(users, eq(apiKeys.userId, users.id))
    .where(and(eq(apiKeys.keyHash, hashToken(raw)), isNull(apiKeys.revokedAt)))
    .limit(1);
  if (!key || key.status !== "active" || !key.emailVerifiedAt) {
    throw new UnauthorizedError("Invalid or revoked API key");
  }
  const membership = await activeMembership(key.userId, key.organizationId);
  if (!membership) throw new ForbiddenError("Staff membership is no longer active or revoked");
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) {
    await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, key.id)).catch(() => undefined);
  }
  return {
    userId: key.userId,
    email: key.email,
    name: key.name,
    organizationId: key.organizationId,
    role: membership.role as Role,
    via: "apikey",
  };
}

/**
 * Resolves the caller. A Bearer `sk_...` value is an API key; any other Bearer value or the cookie is a
 * signed session token backed by a revocable server-side row. Account and security endpoints pass
 * `allowApiKey: false`.
 */
export async function getAuthContextFromHeaders(
  headers: Headers,
  opts: { allowApiKey?: boolean } = {}
): Promise<SessionPayload> {
  const authHeader = headers.get("authorization");
  let token: string | null = null;

  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.substring(7).trim();
    if (token.startsWith(API_KEY_PREFIX)) {
      if (opts.allowApiKey === false) throw new ForbiddenError("API keys cannot be used on account endpoints");
      return authenticateApiKey(token);
    }
  }

  if (!token) {
    const cookieHeader = headers.get("cookie");
    if (cookieHeader) {
      const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
      if (match) token = match[1];
    }
  }

  if (!token) {
    throw new UnauthorizedError("Authentication required: missing token or session");
  }

  return resolveSessionToken(token);
}

/** Full check of a signed session token: signature, server-side row, account status and live membership role. */
export async function resolveSessionToken(token: string): Promise<SessionPayload> {
  const payload = await verifySessionToken(token);
  if (!payload || !(await sessionRowValid(payload))) {
    throw new UnauthorizedError("Invalid or expired session token");
  }

  // Verify that the membership is still active in the database and use its current role
  const membership = await activeMembership(payload.userId, payload.organizationId);
  if (!membership) {
    throw new ForbiddenError("Staff membership is no longer active or revoked");
  }

  return { ...payload, role: membership.role as Role, via: "cookie" };
}

export async function revokeSession(sid: string | undefined) {
  if (!sid) return;
  await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.id, sid), isNull(sessions.revokedAt)));
}

export function sessionCookieOptions() {
  return {
    name: COOKIE_NAME,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_SECONDS,
  };
}

export async function createMfaToken(userId: string, organizationSlug?: string): Promise<string> {
  return new SignJWT({ userId, organizationSlug, purpose: "mfa" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MFA_WINDOW_SECONDS}s`)
    .sign(signingKey());
}

export async function readMfaToken(token: string | undefined): Promise<{ userId: string; organizationSlug?: string } | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, signingKey(), { algorithms: ["HS256"] });
    if (payload.purpose !== "mfa" || typeof payload.userId !== "string") return null;
    return { userId: payload.userId, organizationSlug: typeof payload.organizationSlug === "string" ? payload.organizationSlug : undefined };
  } catch {
    return null;
  }
}

export const mfaCookieOptions = () => ({
  name: MFA_COOKIE_NAME,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api/v1/auth",
  maxAge: MFA_WINDOW_SECONDS,
});
