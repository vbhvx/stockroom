import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { organizations, stores, inventoryLocations, staffMemberships, users, sessions } from "@/db/schema";
import { AppError, UnauthorizedError } from "../errors/app-error";
import { ClientInfo, createSession, hashPassword, verifyPassword } from "../auth/session";
import { passwordProblem } from "../auth/password-policy";
import { PlanKey, isPlanKey } from "../billing/plans";
import { changePlan, ensureSubscription } from "../billing/billing-service";
import { rateLimit } from "../security/rate-limit";
import { newId, randomToken } from "../security/crypto";
import { sendMail, resetPasswordMail, verifyEmailMail } from "../mail/mailer";
import { Role } from "../authorization/roles";
import { notify, recordActivity } from "./events";
import { consumeToken, issueToken } from "./tokens";

type User = typeof users.$inferSelect;

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** Compared against when the email is unknown so a miss costs the same time as a wrong password. */
const DUMMY_HASH = "$2a$12$CwTycUXWue0Thq9StjUM0uJ8nT3YrWwF3q3oYvX0m9dQpZ0kq6Q1u";

export const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name });

export const slugify = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "org";

export async function sendVerificationEmail(user: Pick<User, "id" | "email">) {
  const token = await issueToken(user.id, "email_verify");
  await sendMail(verifyEmailMail(user.email, token));
}

export interface MembershipChoice {
  membershipId: string;
  role: Role;
  organizationId: string;
  storeId: string | null;
  orgName: string;
  orgSlug: string;
}

export async function listMemberships(userId: string, organizationSlug?: string): Promise<MembershipChoice[]> {
  const rows = await db
    .select({
      membershipId: staffMemberships.id,
      role: staffMemberships.role,
      organizationId: staffMemberships.organizationId,
      storeId: staffMemberships.storeId,
      orgName: organizations.name,
      orgSlug: organizations.slug,
    })
    .from(staffMemberships)
    .innerJoin(organizations, eq(staffMemberships.organizationId, organizations.id))
    .where(
      and(
        eq(staffMemberships.userId, userId),
        eq(staffMemberships.status, "active"),
        organizationSlug ? eq(organizations.slug, organizationSlug) : undefined
      )
    )
    .orderBy(asc(staffMemberships.createdAt));
  return rows as MembershipChoice[];
}

export interface SignUpInput {
  name?: string;
  email: string;
  password: string;
  plan?: string;
  timezone?: string;
}

/** Creates the user, an organization with a default store and warehouse, the owner membership and a subscription. */
export async function provisionAccount(input: {
  email: string;
  name: string;
  passwordHash: string;
  passwordSet?: boolean;
  verified?: boolean;
  timezone?: string;
}) {
  const userId = newId("usr");
  const organizationId = newId("org");
  const storeId = newId("store");
  const timezone = input.timezone || "UTC";
  try {
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id: userId,
        email: input.email,
        name: input.name,
        passwordHash: input.passwordHash,
        passwordSet: input.passwordSet ?? true,
        emailVerifiedAt: input.verified ? new Date() : null,
        timezone,
      });
      await tx.insert(organizations).values({
        id: organizationId,
        name: `${input.name}'s organization`,
        slug: `${slugify(input.name)}-${randomToken(4).toLowerCase().replace(/[^a-z0-9]/g, "x")}`,
        plan: "free",
      });
      await tx.insert(stores).values({ id: storeId, organizationId, name: "Main store", timezone });
      await tx.insert(inventoryLocations).values({ id: newId("loc"), organizationId, storeId, name: "Main warehouse", locationCode: "MAIN" });
      await tx.insert(staffMemberships).values({ id: newId("mem"), organizationId, storeId: null, userId, role: "owner", status: "active" });
    });
  } catch (err: any) {
    if (err?.code === "23505" && String(err?.constraint ?? "").includes("email")) {
      throw new AppError("An account with this email already exists. Log in instead.", 409, "EMAIL_EXISTS");
    }
    throw err;
  }
  await ensureSubscription(organizationId);
  return { userId, organizationId };
}

export async function signUp(input: SignUpInput, info: ClientInfo) {
  const email = normalizeEmail(input.email);
  rateLimit("signup-ip", info.ip || "unknown", 10, 3600);
  const problem = passwordProblem(input.password, email);
  if (problem) throw new AppError(problem, 422, "WEAK_PASSWORD");
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) throw new AppError("An account with this email already exists. Log in instead.", 409, "EMAIL_EXISTS");

  const name = input.name?.trim() || email.split("@")[0];
  const { userId, organizationId } = await provisionAccount({
    email,
    name,
    passwordHash: await hashPassword(input.password),
    timezone: input.timezone || "UTC",
  });
  const plan: PlanKey = isPlanKey(input.plan) ? input.plan : "free";
  if (plan !== "free") await changePlan(organizationId, userId, plan, { simulatedCardIfMissing: true });

  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  await sendVerificationEmail(user);
  await notify(userId, "Welcome to Stockroom", "Finish onboarding, then add a product and receive your first stock.", "/dashboard");
  await recordActivity(userId, "account.created", plan !== "free" ? `Started on the ${plan} plan` : undefined, info.ip);
  const token = await createSession({ userId, email, name, organizationId, role: "owner" }, info);
  return { user: publicUser(user), organizationId, token };
}

export type LoginResult =
  | { status: "ok"; user: User; membership: MembershipChoice; token: string }
  | { status: "mfa"; userId: string; methods: Array<"totp" | "email" | "recovery"> }
  | { status: "deactivated" };

export async function verifyCredentials(email: string, password: string): Promise<User> {
  const [user] = await db.select().from(users).where(eq(users.email, normalizeEmail(email))).limit(1);
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new UnauthorizedError("Invalid email or password");
  return user;
}

export async function login(
  input: { email: string; password: string; organizationSlug?: string; reactivate?: boolean },
  info: ClientInfo
): Promise<LoginResult> {
  const email = normalizeEmail(input.email);
  rateLimit("login-ip", info.ip || "unknown", 30, 600);
  rateLimit("login-email", email, 10, 600);
  let user = await verifyCredentials(email, input.password);

  if (user.status === "deactivated") {
    // Only reached with the right password, so this reveals nothing to a guesser.
    if (!input.reactivate) return { status: "deactivated" };
    [user] = await db.update(users).set({ status: "active", deactivatedAt: null, updatedAt: new Date() }).where(eq(users.id, user.id)).returning();
    await recordActivity(user.id, "account.reactivated", undefined, info.ip);
  }

  if (user.totpEnabledAt || user.emailOtpEnabled) {
    const methods: Array<"totp" | "email" | "recovery"> = [];
    if (user.totpEnabledAt) methods.push("totp");
    if (user.emailOtpEnabled && user.emailVerifiedAt) methods.push("email");
    methods.push("recovery");
    return { status: "mfa", userId: user.id, methods };
  }
  return finishLogin(user, info, input.organizationSlug);
}

export async function finishLogin(user: User, info: ClientInfo, organizationSlug?: string): Promise<LoginResult> {
  const memberships = await listMemberships(user.id, organizationSlug);
  if (memberships.length === 0) throw new UnauthorizedError("No active staff membership found for this user");
  const membership = memberships[0];
  const token = await createSession(
    {
      userId: user.id,
      email: user.email,
      name: user.name,
      organizationId: membership.organizationId,
      storeId: membership.storeId || undefined,
      role: membership.role,
    },
    info
  );
  await recordActivity(user.id, "auth.login", info.userAgent?.slice(0, 80), info.ip);
  return { status: "ok", user, membership, token };
}

export async function revokeAllSessions(userId: string, exceptSid?: string) {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), exceptSid ? ne(sessions.id, exceptSid) : undefined));
}

export async function listSessions(userId: string, currentSid?: string) {
  const rows = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt), sql`${sessions.expiresAt} > now()`))
    .orderBy(desc(sessions.lastSeenAt));
  return rows.map((s) => ({
    id: s.id,
    userAgent: s.userAgent,
    ip: s.ip,
    createdAt: s.createdAt.toISOString(),
    lastSeenAt: s.lastSeenAt.toISOString(),
    current: s.id === currentSid,
  }));
}

export async function revokeUserSession(userId: string, id: string) {
  const res = await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.id, id), eq(sessions.userId, userId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  if (res.length !== 1) throw new AppError("Session not found", 404, "NOT_FOUND");
  await recordActivity(userId, "session.revoked");
}

/* ---- email verification ---- */

export async function verifyEmail(rawToken: string) {
  const userId = await consumeToken(rawToken, "email_verify");
  if (!userId) throw new AppError("This link is invalid or has expired. Request a new one from your account.", 400, "INVALID_TOKEN");
  const [user] = await db.update(users).set({ emailVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId)).returning();
  await recordActivity(userId, "email.verified");
  await notify(userId, "Email verified", "You can now create API keys and turn on emailed codes.", "/dashboard/security");
  return user;
}

export async function resendVerification(userId: string) {
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new AppError("User not found", 404, "NOT_FOUND");
  if (user.emailVerifiedAt) return;
  rateLimit("resend-verify", userId, 3, 600);
  await sendVerificationEmail(user);
}

/** Rule: API keys and emailed codes need a verified email. */
export async function requireVerifiedEmail(userId: string, action: string) {
  const [user] = await db.select({ emailVerifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user?.emailVerifiedAt) {
    throw new AppError(`Verify your email address to ${action}.`, 403, "EMAIL_NOT_VERIFIED");
  }
}

/* ---- password recovery and change ---- */

/** Always resolves quietly so the response never reveals whether the address has an account. */
export async function requestPasswordReset(emailInput: string, info: ClientInfo) {
  const email = normalizeEmail(emailInput);
  rateLimit("forgot-ip", info.ip || "unknown", 10, 600);
  rateLimit("forgot-email", email, 3, 600);
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user) return;
  const token = await issueToken(user.id, "password_reset");
  await sendMail(resetPasswordMail(user.email, token));
}

export async function resetPassword(rawToken: string, newPassword: string, info: ClientInfo) {
  rateLimit("reset-ip", info.ip || "unknown", 20, 600);
  // Check the password first so a rejected password does not burn the single-use link.
  const early = passwordProblem(newPassword);
  if (early) throw new AppError(early, 422, "WEAK_PASSWORD");
  const userId = await consumeToken(rawToken, "password_reset");
  if (!userId) throw new AppError("This reset link is invalid or has expired.", 400, "INVALID_TOKEN");
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const problem = passwordProblem(newPassword, user.email);
  if (problem) throw new AppError(problem, 422, "WEAK_PASSWORD");
  await db.update(users).set({ passwordHash: await hashPassword(newPassword), passwordSet: true, updatedAt: new Date() }).where(eq(users.id, userId));
  await revokeAllSessions(userId);
  await recordActivity(userId, "password.reset", undefined, info.ip);
  await notify(userId, "Password reset", "Your password was reset and every device was signed out.", "/dashboard/security");
}

/** Password check for destructive or sensitive actions. Accounts that never set a password confirm with their email. */
export async function confirmIdentity(userId: string, secret: string) {
  rateLimit("confirm", userId, 8, 600);
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new AppError("User not found", 404, "NOT_FOUND");
  if (user.passwordSet) {
    if (!secret || !(await verifyPassword(secret, user.passwordHash))) throw new AppError("Password is incorrect.", 403, "WRONG_PASSWORD");
  } else if (normalizeEmail(secret || "") !== user.email) {
    throw new AppError("Type your account email address to confirm.", 403, "WRONG_PASSWORD");
  }
  return user;
}

export async function changePassword(userId: string, current: string, next: string, keepSid: string | undefined, info: ClientInfo) {
  const user = await confirmIdentity(userId, current);
  const problem = passwordProblem(next, user.email);
  if (problem) throw new AppError(problem, 422, "WEAK_PASSWORD");
  await db.update(users).set({ passwordHash: await hashPassword(next), passwordSet: true, updatedAt: new Date() }).where(eq(users.id, userId));
  await revokeAllSessions(userId, keepSid);
  await recordActivity(userId, "password.changed", "Other devices were signed out", info.ip);
  await notify(userId, "Password changed", "Your password was changed. Other devices were signed out.", "/dashboard/security");
}
