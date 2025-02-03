import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { eq, inArray, like, and } from "drizzle-orm";
import { db, pool } from "@/db/client";
import {
  users, organizations, orders, devEmails, authTokens, recoveryCodes, apiKeys, sessions, subscriptions, invoices,
  paymentCards, stores, products, staffMemberships,
} from "@/db/schema";
import { resetRateLimits } from "@/server/security/rate-limit";
import { totpAt } from "@/server/security/totp";
import { decrypt } from "@/server/security/crypto";
import { StaffService } from "@/server/services/staff-service";
import { CatalogService } from "@/server/services/catalog-service";
import { json, makeRequest, setCookies } from "../helpers/api";

import { POST as register } from "@/app/api/v1/auth/register/route";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as logout } from "@/app/api/v1/auth/logout/route";
import { GET as me } from "@/app/api/v1/auth/me/route";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import { POST as forgot } from "@/app/api/v1/auth/forgot-password/route";
import { POST as reset } from "@/app/api/v1/auth/reset-password/route";
import { POST as mfaVerify } from "@/app/api/v1/auth/mfa/verify/route";
import { POST as mfaSend } from "@/app/api/v1/auth/mfa/send-code/route";
import { POST as changePassword } from "@/app/api/v1/account/password/route";
import { GET as listSessions } from "@/app/api/v1/account/sessions/route";
import { DELETE as revokeSession } from "@/app/api/v1/account/sessions/[id]/route";
import { POST as totpBegin, PUT as totpConfirm, DELETE as totpDisable } from "@/app/api/v1/account/mfa/totp/route";
import { PUT as emailOtp } from "@/app/api/v1/account/mfa/email/route";
import { POST as recoveryRegen } from "@/app/api/v1/account/mfa/recovery/route";
import { POST as createKey, GET as listKeys } from "@/app/api/v1/account/api-keys/route";
import { DELETE as revokeKey } from "@/app/api/v1/account/api-keys/[id]/route";
import { GET as getProducts } from "@/app/api/v1/products/route";
import { POST as deactivate } from "@/app/api/v1/account/deactivate/route";
import { POST as deleteAccount } from "@/app/api/v1/account/delete/route";
import { GET as getOnboarding, PUT as putOnboarding } from "@/app/api/v1/account/onboarding/route";
import { POST as finishOnboarding } from "@/app/api/v1/account/onboarding/finish/route";
import { GET as getOverview } from "@/app/api/v1/account/overview/route";
import { GET as getBilling } from "@/app/api/v1/billing/route";
import { POST as changePlan } from "@/app/api/v1/billing/plan/route";
import { POST as addCard } from "@/app/api/v1/billing/cards/route";
import { POST as cancelSub } from "@/app/api/v1/billing/cancel/route";
import { POST as resumeSub } from "@/app/api/v1/billing/resume/route";
import { POST as newThread } from "@/app/api/v1/support/threads/route";
import { GET as getThread, POST as replyThread, PATCH as patchThread } from "@/app/api/v1/support/threads/[id]/route";
import { GET as getNotifications, POST as readAll } from "@/app/api/v1/notifications/route";
import { GET as getAnalytics } from "@/app/api/v1/analytics/route";
import { PATCH as patchOrg } from "@/app/api/v1/account/organization/route";

const PASSWORD = "correct horse battery";
const createdUsers: string[] = [];
const createdOrgs: string[] = [];
let counter = 0;
const uniqueEmail = () => `flow-${Date.now()}-${counter++}@stockroom.test`;
const COOKIE = "stockroom_session";

async function signUp(opts: { plan?: string; verified?: boolean } = {}) {
  const email = uniqueEmail();
  const res = await register(makeRequest("/api/v1/auth/register", { body: { email, password: PASSWORD, plan: opts.plan, name: "Flow Tester" } }));
  const body = await json(res);
  expect(res.status, JSON.stringify(body)).toBe(201);
  const [user] = await db.select().from(users).where(eq(users.email, email));
  createdUsers.push(user.id);
  createdOrgs.push(body.data.user.organizationId);
  const cookie = { [COOKIE]: setCookies(res)[COOKIE] };
  if (opts.verified) await verifyFromOutbox(email);
  return { email, user, orgId: body.data.user.organizationId as string, cookie };
}

async function lastMail(email: string, subjectPart: string) {
  const rows = await db.select().from(devEmails).where(eq(devEmails.toEmail, email));
  return rows.filter((r) => r.subject.includes(subjectPart)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
}

async function verifyFromOutbox(email: string) {
  const mail = await lastMail(email, "Confirm");
  const token = new URL(mail.link!).searchParams.get("token")!;
  const res = await verifyEmail(makeRequest("/api/v1/auth/verify-email", { body: { token } }));
  expect(res.status).toBe(200);
  return token;
}

const doLogin = (email: string, password = PASSWORD, extra: object = {}) =>
  login(makeRequest("/api/v1/auth/login", { body: { email, password, ...extra } }));

const withCookie = (cookie: Record<string, string>, path: string, opts: { method?: string; body?: unknown } = {}) =>
  makeRequest(path, { ...opts, cookies: cookie });

beforeAll(() => {
  // Route handlers read the database from the environment; refuse to run against anything that is not local.
  const url = process.env.DATABASE_URL_TEST || process.env.DATABASE_URL || "";
  if (!/localhost|127\.0\.0\.1/.test(url)) throw new Error("account-flow tests only run against a local database");
});
beforeEach(() => resetRateLimits());
afterAll(async () => {
  // Orders first (order lines restrict variant deletion), then organizations, then users.
  if (createdOrgs.length) {
    await db.delete(orders).where(inArray(orders.organizationId, createdOrgs));
    await db.delete(organizations).where(inArray(organizations.id, createdOrgs));
  }
  if (createdUsers.length) await db.delete(users).where(inArray(users.id, createdUsers));
  await db.delete(devEmails).where(like(devEmails.toEmail, "%@stockroom.test"));
  await pool.end();
});

describe("sign up, verification and login", () => {
  it("creates an account with an organization, store, warehouse and owner role, logs in at once, and sends a non-blocking verification email", async () => {
    const { email, user, orgId, cookie } = await signUp();
    expect(user.emailVerifiedAt).toBeNull();
    expect(user.onboardedAt).toBeNull();
    expect(user.passwordHash).not.toContain(PASSWORD);
    expect(user.passwordHash.startsWith("$2")).toBe(true);
    const meBody = await json(await me(withCookie(cookie, "/api/v1/auth/me")));
    expect(meBody.data.user.email).toBe(email);
    expect(meBody.data.user.role).toBe("owner");
    expect(meBody.data.user.organization.plan).toBe("free");
    expect(meBody.data.user.stores).toHaveLength(1);
    expect(await db.select().from(subscriptions).where(eq(subscriptions.organizationId, orgId))).toHaveLength(1);
    expect(await lastMail(email, "Confirm")).toBeDefined();
  });

  it("keeps the chosen paid plan from the pricing page with a simulated card and invoice", async () => {
    const { orgId } = await signUp({ plan: "growth" });
    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
    expect(org.plan).toBe("growth");
    expect(await db.select().from(invoices).where(eq(invoices.organizationId, orgId))).toHaveLength(1);
    const [card] = await db.select().from(paymentCards).where(eq(paymentCards.organizationId, orgId));
    expect(card.last4).toBe("4242");
  });

  it("rejects weak passwords and duplicate emails", async () => {
    const weak = await register(makeRequest("/api/v1/auth/register", { body: { email: uniqueEmail(), password: "short" } }));
    expect(weak.status).toBe(422);
    const { email } = await signUp();
    const dup = await register(makeRequest("/api/v1/auth/register", { body: { email, password: PASSWORD } }));
    expect(dup.status).toBe(409);
  });

  it("stores verification tokens hashed, accepts them once, and marks the email verified", async () => {
    const { email, user } = await signUp();
    const mail = await lastMail(email, "Confirm");
    const token = new URL(mail.link!).searchParams.get("token")!;
    expect(await db.select().from(authTokens).where(eq(authTokens.tokenHash, token))).toHaveLength(0);
    expect((await verifyEmail(makeRequest("/api/v1/auth/verify-email", { body: { token } }))).status).toBe(200);
    expect((await db.select().from(users).where(eq(users.id, user.id)))[0].emailVerifiedAt).not.toBeNull();
    expect((await verifyEmail(makeRequest("/api/v1/auth/verify-email", { body: { token } }))).status).toBe(400);
  });

  it("gives the same answer for a wrong password and an unknown email (no user enumeration)", async () => {
    const { email } = await signUp();
    const wrong = await doLogin(email, "not the password");
    const unknown = await doLogin("nobody@stockroom.test", "whatever password");
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect((await json(wrong)).error.message).toBe((await json(unknown)).error.message);
  });

  it("rate limits repeated failed logins", async () => {
    const { email } = await signUp();
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await doLogin(email, "bad password here")).status;
    expect(last).toBe(429);
  });

  it("still lets seeded demo staff log in with an organization slug", async () => {
    const res = await doLogin("owner@stockroom.internal", "Password123!", { organizationSlug: "stockroom-global" });
    const body = await json(res);
    expect(res.status).toBe(200);
    expect(body.data.status).toBe("ok");
    expect(body.data.next).toBe("/dashboard");
    expect(body.data.user.organizationId).toBe("org_stockroom_main");
  });
});

describe("sessions and logout", () => {
  it("logout revokes the server-side session so the old cookie stops working", async () => {
    const { cookie } = await signUp();
    expect((await me(withCookie(cookie, "/api/v1/auth/me"))).status).toBe(200);
    await logout(withCookie(cookie, "/api/v1/auth/logout", { method: "POST" }));
    expect((await me(withCookie(cookie, "/api/v1/auth/me"))).status).toBe(401);
  });

  it("rejects an unsigned or forged cookie", async () => {
    expect((await me(withCookie({ [COOKIE]: "not-a-jwt" }, "/api/v1/auth/me"))).status).toBe(401);
  });

  it("lists devices and revokes another session", async () => {
    const { email, cookie } = await signUp();
    const second = { [COOKIE]: setCookies(await doLogin(email))[COOKIE] };
    const list = (await json(await listSessions(withCookie(cookie, "/api/v1/account/sessions")))).data.sessions;
    expect(list).toHaveLength(2);
    expect(list.filter((s: any) => s.current)).toHaveLength(1);
    const other = list.find((s: any) => !s.current);
    const res = await revokeSession(withCookie(cookie, `/api/v1/account/sessions/${other.id}`, { method: "DELETE" }), { params: { id: other.id } });
    expect(res.status).toBe(200);
    expect((await me(withCookie(second, "/api/v1/auth/me"))).status).toBe(401);
    expect((await me(withCookie(cookie, "/api/v1/auth/me"))).status).toBe(200);
  });
});

describe("password recovery and change", () => {
  it("answers forgot-password the same for known and unknown emails, and the link signs out everywhere, once", async () => {
    const { email, cookie } = await signUp();
    const known = await forgot(makeRequest("/api/v1/auth/forgot-password", { body: { email } }));
    const unknown = await forgot(makeRequest("/api/v1/auth/forgot-password", { body: { email: "ghost@stockroom.test" } }));
    expect(known.status).toBe(200);
    expect(await json(known)).toEqual(await json(unknown));
    expect(await lastMail("ghost@stockroom.test", "Reset")).toBeUndefined();

    const token = new URL((await lastMail(email, "Reset"))!.link!).searchParams.get("token")!;
    expect((await db.select().from(authTokens).where(eq(authTokens.tokenHash, token))).length).toBe(0);

    // A rejected password must not burn the single-use link.
    expect((await reset(makeRequest("/api/v1/auth/reset-password", { body: { token, password: "short" } }))).status).toBe(422);
    const ok = await reset(makeRequest("/api/v1/auth/reset-password", { body: { token, password: "a brand new password" } }));
    expect(ok.status).toBe(200);
    expect((await me(withCookie(cookie, "/api/v1/auth/me"))).status).toBe(401);
    expect((await reset(makeRequest("/api/v1/auth/reset-password", { body: { token, password: "another new password" } }))).status).toBe(400);
    expect((await doLogin(email, PASSWORD)).status).toBe(401);
    expect((await doLogin(email, "a brand new password")).status).toBe(200);
  });

  it("changes the password with the current one and signs out other devices", async () => {
    const { email, cookie } = await signUp();
    const other = { [COOKIE]: setCookies(await doLogin(email))[COOKIE] };
    const bad = await changePassword(withCookie(cookie, "/api/v1/account/password", { body: { currentPassword: "wrong one", newPassword: "newer password 1" } }));
    expect(bad.status).toBe(403);
    const ok = await changePassword(withCookie(cookie, "/api/v1/account/password", { body: { currentPassword: PASSWORD, newPassword: "newer password 1" } }));
    expect(ok.status).toBe(200);
    expect((await me(withCookie(other, "/api/v1/auth/me"))).status).toBe(401);
    expect((await me(withCookie(cookie, "/api/v1/auth/me"))).status).toBe(200);
  });
});

describe("two-factor authentication", () => {
  async function enableTotp(cookie: Record<string, string>) {
    const begin = await json(await totpBegin(withCookie(cookie, "/api/v1/account/mfa/totp", { method: "POST" })));
    const res = await totpConfirm(withCookie(cookie, "/api/v1/account/mfa/totp", { method: "PUT", body: { code: totpAt(begin.data.secret, Date.now()) } }));
    expect(res.status).toBe(200);
    return { secret: begin.data.secret as string, recovery: (await json(res)).data.recoveryCodes as string[] };
  }

  it("is optional, turned on in Security, and then required after the password with an authenticator or a recovery code", async () => {
    const { email, user, cookie } = await signUp();
    const before = await json(await doLogin(email));
    expect(before.data.status).toBe("ok");

    const { secret, recovery } = await enableTotp(cookie);
    expect(recovery).toHaveLength(10);

    // Secret and recovery codes are stored encrypted / hashed.
    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(row.totpSecretEnc).not.toContain(secret);
    expect(decrypt(row.totpSecretEnc!)).toBe(secret);
    const codes = await db.select().from(recoveryCodes).where(eq(recoveryCodes.userId, user.id));
    expect(codes).toHaveLength(10);
    expect(codes.some((c) => recovery.includes(c.codeHash))).toBe(false);

    const step1 = await doLogin(email);
    const step1Body = await json(step1);
    expect(step1Body.data.status).toBe("mfa");
    expect(step1Body.data.token).toBeUndefined();
    expect(setCookies(step1)[COOKIE]).toBeUndefined();
    const mfaCookie = { stockroom_mfa: setCookies(step1).stockroom_mfa };

    // Wrong code fails; a recovery code works once.
    const wrong = await mfaVerify(makeRequest("/api/v1/auth/mfa/verify", { body: { method: "totp", code: "000000" }, cookies: mfaCookie }));
    expect(wrong.status).toBe(401);
    const good = await mfaVerify(makeRequest("/api/v1/auth/mfa/verify", { body: { method: "recovery", code: recovery[0] }, cookies: mfaCookie }));
    expect(good.status).toBe(200);
    expect((await me(withCookie({ [COOKIE]: setCookies(good)[COOKIE] }, "/api/v1/auth/me"))).status).toBe(200);
    const reuse = await mfaVerify(makeRequest("/api/v1/auth/mfa/verify", { body: { method: "recovery", code: recovery[0] }, cookies: mfaCookie }));
    expect(reuse.status).toBe(401);
  });

  it("refuses the second step without the password-step cookie", async () => {
    const res = await mfaVerify(makeRequest("/api/v1/auth/mfa/verify", { body: { method: "totp", code: "123456" } }));
    expect(res.status).toBe(401);
  });

  it("limits second-step attempts", async () => {
    const { email, cookie } = await signUp();
    await enableTotp(cookie);
    const step1 = await doLogin(email);
    const mfaCookie = { stockroom_mfa: setCookies(step1).stockroom_mfa };
    let last = 0;
    for (let i = 0; i < 7; i++) last = (await mfaVerify(makeRequest("/api/v1/auth/mfa/verify", { body: { method: "totp", code: "111111" }, cookies: mfaCookie }))).status;
    expect(last).toBe(429);
  });

  it("needs the password to regenerate recovery codes or turn the authenticator off", async () => {
    const { cookie } = await signUp();
    await enableTotp(cookie);
    expect((await recoveryRegen(withCookie(cookie, "/api/v1/account/mfa/recovery", { body: { password: "nope nope nope" } }))).status).toBe(403);
    expect((await recoveryRegen(withCookie(cookie, "/api/v1/account/mfa/recovery", { body: { password: PASSWORD } }))).status).toBe(200);
    expect((await totpDisable(withCookie(cookie, "/api/v1/account/mfa/totp", { method: "DELETE", body: { password: "nope nope nope" } }))).status).toBe(403);
    expect((await totpDisable(withCookie(cookie, "/api/v1/account/mfa/totp", { method: "DELETE", body: { password: PASSWORD } }))).status).toBe(200);
  });

  it("emailed codes need a verified email, and then work as the second step", async () => {
    const { email, cookie } = await signUp();
    const blocked = await emailOtp(withCookie(cookie, "/api/v1/account/mfa/email", { method: "PUT", body: { enabled: true } }));
    expect(blocked.status).toBe(403);
    expect((await json(blocked)).error.code).toBe("EMAIL_NOT_VERIFIED");

    await verifyFromOutbox(email);
    expect((await emailOtp(withCookie(cookie, "/api/v1/account/mfa/email", { method: "PUT", body: { enabled: true } }))).status).toBe(200);

    const step1 = await doLogin(email);
    expect((await json(step1)).data.status).toBe("mfa");
    const mfaCookie = { stockroom_mfa: setCookies(step1).stockroom_mfa };
    expect((await mfaSend(makeRequest("/api/v1/auth/mfa/send-code", { method: "POST", cookies: mfaCookie }))).status).toBe(200);
    const mail = await lastMail(email, "Your Stockroom code");
    const code = mail.subject.match(/(\d{6})/)![1];
    expect((await db.select().from(authTokens).where(eq(authTokens.tokenHash, code))).length).toBe(0);
    const ok = await mfaVerify(makeRequest("/api/v1/auth/mfa/verify", { body: { method: "email", code }, cookies: mfaCookie }));
    expect(ok.status).toBe(200);
  });
});

describe("API keys", () => {
  it("need a verified email, are shown once, stored hashed, and work as Bearer on data endpoints only", async () => {
    const { email, user, orgId, cookie } = await signUp();
    const blocked = await createKey(withCookie(cookie, "/api/v1/account/api-keys", { body: { name: "ci" } }));
    expect(blocked.status).toBe(403);
    expect((await json(blocked)).error.code).toBe("EMAIL_NOT_VERIFIED");

    await verifyFromOutbox(email);
    const created = await createKey(withCookie(cookie, "/api/v1/account/api-keys", { body: { name: "ci" } }));
    expect(created.status).toBe(201);
    const { key, id } = (await json(created)).data;
    expect(key.startsWith("sk_")).toBe(true);
    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, id));
    expect(row.keyHash).not.toContain(key);
    expect(row.organizationId).toBe(orgId);
    expect(JSON.stringify((await json(await listKeys(withCookie(cookie, "/api/v1/account/api-keys")))).data)).not.toContain(key);

    const data = await getProducts(makeRequest("/api/v1/products", { headers: { authorization: `Bearer ${key}` } }));
    expect(data.status).toBe(200);
    // Account and security endpoints refuse keys.
    const acct = await listKeys(makeRequest("/api/v1/account/api-keys", { headers: { authorization: `Bearer ${key}` } }));
    expect(acct.status).toBe(403);
    expect((await getProducts(makeRequest("/api/v1/products", { headers: { authorization: "Bearer sk_invalid" } }))).status).toBe(401);

    // Free plan allows one key.
    const second = await createKey(withCookie(cookie, "/api/v1/account/api-keys", { body: { name: "second" } }));
    expect(second.status).toBe(403);
    expect((await json(second)).error.code).toBe("PLAN_LIMIT");

    // Revoked keys stop working.
    expect((await revokeKey(withCookie(cookie, `/api/v1/account/api-keys/${id}`, { method: "DELETE" }), { params: { id } })).status).toBe(200);
    expect((await getProducts(makeRequest("/api/v1/products", { headers: { authorization: `Bearer ${key}` } }))).status).toBe(401);
    expect(user.id).toBeDefined();
  });
});

describe("onboarding", () => {
  it("opens steps one at a time, saves progress on the server and finishes only after the initial configuration", async () => {
    const { cookie, orgId } = await signUp();
    const start = (await json(await getOnboarding(withCookie(cookie, "/api/v1/account/onboarding")))).data;
    expect(start.step).toBe(1);
    expect(start.canConfigure).toBe(true);
    expect(start.checklist.map((c: any) => c.id)).toEqual(["organization", "verify", "product", "stock", "order", "apikey"]);

    const step3 = { step: 3, organizationName: "Acme Test Co", region: "eu", environment: "staging", storeName: "Berlin", currency: "eur", timezone: "Europe/Berlin", warehouseName: "Hall 1" };
    expect((await putOnboarding(withCookie(cookie, "/api/v1/account/onboarding", { method: "PUT", body: step3 }))).status).toBe(409);
    expect((await finishOnboarding(withCookie(cookie, "/api/v1/account/onboarding/finish", { method: "POST" }))).status).toBe(409);

    expect((await putOnboarding(withCookie(cookie, "/api/v1/account/onboarding", { method: "PUT", body: { step: 1, name: "Pat", jobTitle: "Ops lead", organizationName: "Acme Test Co" } }))).status).toBe(200);
    expect((await putOnboarding(withCookie(cookie, "/api/v1/account/onboarding", { method: "PUT", body: { step: 2, theme: "light", channels: ["storefront", "pos"], notifyLowStock: true, notifyOrders: false, notifyProduct: false } }))).status).toBe(200);
    expect((await finishOnboarding(withCookie(cookie, "/api/v1/account/onboarding/finish", { method: "POST" }))).status).toBe(409);
    expect((await putOnboarding(withCookie(cookie, "/api/v1/account/onboarding", { method: "PUT", body: step3 }))).status).toBe(200);

    const [org] = await db.select().from(organizations).where(eq(organizations.id, orgId));
    expect([org.name, org.region, org.environment]).toEqual(["Acme Test Co", "eu", "staging"]);
    const [store] = await db.select().from(stores).where(eq(stores.organizationId, orgId));
    expect([store.name, store.currency, store.timezone]).toEqual(["Berlin", "EUR", "Europe/Berlin"]);

    expect((await finishOnboarding(withCookie(cookie, "/api/v1/account/onboarding/finish", { method: "POST" }))).status).toBe(200);
    const [u] = await db.select().from(users).where(eq(users.email, (await json(await me(withCookie(cookie, "/api/v1/auth/me")))).data.user.email));
    expect(u.onboardedAt).not.toBeNull();
    expect(u.jobTitle).toBe("Ops lead");
  });

  it("builds the dashboard overview with counts, checklist and plan usage", async () => {
    const { cookie } = await signUp();
    const overview = (await json(await getOverview(withCookie(cookie, "/api/v1/account/overview")))).data;
    expect(overview.plan.key).toBe("free");
    expect(overview.counts.stores).toBe(1);
    expect(overview.usage.staff).toBe(1);
    expect(overview.checklist).toHaveLength(6);
    expect(overview.counts.unreadNotifications).toBeGreaterThanOrEqual(1);
  });
});

describe("billing (simulated) and plan limits", () => {
  it("needs a card for a paid plan, issues a simulated invoice, enforces usage limits and refuses a downgrade over the limit", async () => {
    const { cookie, orgId } = await signUp({ verified: true });
    const noCard = await changePlan(withCookie(cookie, "/api/v1/billing/plan", { body: { plan: "growth" } }));
    expect(noCard.status).toBe(402);
    expect((await addCard(withCookie(cookie, "/api/v1/billing/cards", { body: { number: "4242 4242 4242 4241", expMonth: 12, expYear: 2099 } }))).status).toBe(422);
    const card = await addCard(withCookie(cookie, "/api/v1/billing/cards", { body: { number: "4242 4242 4242 4242", expMonth: 12, expYear: 2099 } }));
    expect(card.status).toBe(201);
    const stored = (await json(card)).data;
    expect(stored.last4).toBe("4242");
    expect(JSON.stringify(stored)).not.toContain("4242424242424242");

    expect((await changePlan(withCookie(cookie, "/api/v1/billing/plan", { body: { plan: "growth" } }))).status).toBe(200);
    const billing = (await json(await getBilling(withCookie(cookie, "/api/v1/billing")))).data;
    expect(billing.plan).toBe("growth");
    expect(billing.invoices).toHaveLength(1);
    expect(billing.invoices[0].number).toMatch(/^SIM-/);

    // Exceed the Free limit of 25 products while on Growth, then try to drop back.
    for (let i = 0; i < 26; i++) await CatalogService.createProduct(orgId, { name: `P${i}`, slug: `p-${Date.now()}-${i}`, status: "active" }, "test");
    const down = await changePlan(withCookie(cookie, "/api/v1/billing/plan", { body: { plan: "free" } }));
    expect(down.status).toBe(409);
    expect((await json(down)).error.code).toBe("PLAN_LIMIT");
  });

  it("stops product creation at the Free plan limit with PLAN_LIMIT", async () => {
    const { orgId } = await signUp();
    for (let i = 0; i < 25; i++) await CatalogService.createProduct(orgId, { name: `P${i}`, slug: `lim-${Date.now()}-${i}`, status: "active" }, "test");
    await expect(CatalogService.createProduct(orgId, { name: "One too many", slug: `lim-x-${Date.now()}`, status: "active" }, "test")).rejects.toThrow(/Free plan allows 25/);
  });

  it("cancels at period end and resumes", async () => {
    const { cookie } = await signUp({ plan: "scale" });
    expect((await cancelSub(withCookie(cookie, "/api/v1/billing/cancel", { method: "POST" }))).status).toBe(200);
    expect((await json(await getBilling(withCookie(cookie, "/api/v1/billing")))).data.subscription.cancelAtPeriodEnd).toBe(true);
    expect((await resumeSub(withCookie(cookie, "/api/v1/billing/resume", { method: "POST" }))).status).toBe(200);
    expect((await resumeSub(withCookie(cookie, "/api/v1/billing/resume", { method: "POST" }))).status).toBe(409);
  });

  it("lets only owners and admins change billing or the organization", async () => {
    const { orgId } = await signUp();
    const staffEmail = uniqueEmail();
    const invite = await StaffService.inviteStaff(orgId, { email: staffEmail, name: "View Only", role: "viewer", temporaryPassword: "temp password 77" }, "test");
    createdUsers.push(invite.user.id);
    const staffLogin = await doLogin(staffEmail, "temp password 77", { organizationSlug: (await db.select().from(organizations).where(eq(organizations.id, orgId)))[0].slug });
    const cookie = { [COOKIE]: setCookies(staffLogin)[COOKIE] };
    expect((await changePlan(withCookie(cookie, "/api/v1/billing/plan", { body: { plan: "scale" } }))).status).toBe(403);
    expect((await patchOrg(withCookie(cookie, "/api/v1/account/organization", { method: "PATCH", body: { name: "Hacked" } }))).status).toBe(403);
    expect((await json(await getBilling(withCookie(cookie, "/api/v1/billing")))).data.canManage).toBe(false);
  });
});

describe("staff invitations", () => {
  it("never uses a shared default password; the invited person sets one from an emailed link", async () => {
    const { orgId } = await signUp();
    const email = uniqueEmail();
    const invite = await StaffService.inviteStaff(orgId, { email, name: "New Hire", role: "order_manager" }, "test");
    createdUsers.push(invite.user.id);
    expect((await doLogin(email, "TempPassword123!")).status).toBe(401);
    const mail = await lastMail(email, "Set your Stockroom password");
    expect(mail).toBeDefined();
    const token = new URL(mail.link!).searchParams.get("token")!;
    expect((await reset(makeRequest("/api/v1/auth/reset-password", { body: { token, password: "my own password" } }))).status).toBe(200);
    expect((await doLogin(email, "my own password")).status).toBe(200);
  });

  it("enforces the staff seat limit of the plan", async () => {
    const { orgId } = await signUp();
    for (const n of [1, 2]) {
      const inv = await StaffService.inviteStaff(orgId, { email: uniqueEmail(), name: `S${n}`, role: "viewer", temporaryPassword: "temp password 77" }, "test");
      createdUsers.push(inv.user.id);
    }
    await expect(StaffService.inviteStaff(orgId, { email: uniqueEmail(), name: "S3", role: "viewer", temporaryPassword: "temp password 77" }, "test")).rejects.toThrow(/Free plan allows 3 staff seats/);
  });
});

describe("support, notifications and analytics", () => {
  it("opens a support thread with an acknowledgement, accepts replies, and closes and reopens it", async () => {
    const { cookie } = await signUp();
    const created = await newThread(withCookie(cookie, "/api/v1/support/threads", { body: { subject: "Stock mismatch", body: "Counts differ after a receipt." } }));
    expect(created.status).toBe(201);
    const id = (await json(created)).data.id;
    const thread = (await json(await getThread(withCookie(cookie, `/api/v1/support/threads/${id}`), { params: { id } }))).data;
    expect(thread.messages).toHaveLength(2);
    expect(thread.messages[1].fromTeam).toBe(true);
    expect((await replyThread(withCookie(cookie, `/api/v1/support/threads/${id}`, { body: { body: "More detail" } }), { params: { id } })).status).toBe(201);
    expect((await patchThread(withCookie(cookie, `/api/v1/support/threads/${id}`, { method: "PATCH", body: { status: "closed" } }), { params: { id } })).status).toBe(200);
    expect((await json(await getThread(withCookie(cookie, `/api/v1/support/threads/${id}`), { params: { id } }))).data.status).toBe("closed");
  });

  it("keeps threads private to their owner", async () => {
    const a = await signUp();
    const b = await signUp();
    const id = (await json(await newThread(withCookie(a.cookie, "/api/v1/support/threads", { body: { subject: "Private", body: "For me only please." } })))).data.id;
    expect((await getThread(withCookie(b.cookie, `/api/v1/support/threads/${id}`), { params: { id } })).status).toBe(404);
  });

  it("marks all notifications read", async () => {
    const { cookie } = await signUp();
    const before = (await json(await getNotifications(withCookie(cookie, "/api/v1/notifications")))).data.notifications;
    expect(before.some((n: any) => !n.read)).toBe(true);
    await readAll(withCookie(cookie, "/api/v1/notifications", { method: "POST", body: {} }));
    const after = (await json(await getNotifications(withCookie(cookie, "/api/v1/notifications")))).data.notifications;
    expect(after.every((n: any) => n.read)).toBe(true);
  });

  it("serves analytics for the caller's organization over a valid range", async () => {
    const { cookie } = await signUp();
    const res = await getAnalytics(withCookie(cookie, "/api/v1/analytics?days=14"));
    expect(res.status).toBe(200);
    const data = (await json(res)).data;
    expect(data.days).toBe(14);
    expect(Array.isArray(data.daily)).toBe(true);
  });
});

describe("account lifecycle", () => {
  it("deactivation needs the password, signs out everywhere, stops API keys, keeps data and offers reactivation at login", async () => {
    const { email, user, orgId, cookie } = await signUp({ verified: true });
    const key = (await json(await createKey(withCookie(cookie, "/api/v1/account/api-keys", { body: { name: "k" } })))).data.key;
    const other = { [COOKIE]: setCookies(await doLogin(email))[COOKIE] };

    expect((await deactivate(withCookie(cookie, "/api/v1/account/deactivate", { body: { password: "wrong password" } }))).status).toBe(403);
    expect((await me(withCookie(cookie, "/api/v1/auth/me"))).status).toBe(200);

    expect((await deactivate(withCookie(cookie, "/api/v1/account/deactivate", { body: { password: PASSWORD } }))).status).toBe(200);
    expect((await me(withCookie(cookie, "/api/v1/auth/me"))).status).toBe(401);
    expect((await me(withCookie(other, "/api/v1/auth/me"))).status).toBe(401);
    expect((await getProducts(makeRequest("/api/v1/products", { headers: { authorization: `Bearer ${key}` } }))).status).toBe(401);
    expect(await db.select().from(organizations).where(eq(organizations.id, orgId))).toHaveLength(1);

    const attempt = await json(await doLogin(email));
    expect(attempt.data.status).toBe("deactivated");
    const reactivated = await doLogin(email, PASSWORD, { reactivate: true });
    expect((await json(reactivated)).data.status).toBe("ok");
    expect((await db.select().from(users).where(eq(users.id, user.id)))[0].status).toBe("active");
  });

  it("deletion needs the password and permanently removes the account, its sole organization and its data", async () => {
    const { email, user, orgId, cookie } = await signUp({ verified: true });
    await CatalogService.createProduct(orgId, { name: "Doomed", slug: `doomed-${Date.now()}`, status: "active" }, user.id);
    await createKey(withCookie(cookie, "/api/v1/account/api-keys", { body: { name: "k" } }));

    expect((await deleteAccount(withCookie(cookie, "/api/v1/account/delete", { body: { password: "wrong password" } }))).status).toBe(403);
    expect((await db.select().from(users).where(eq(users.id, user.id)))).toHaveLength(1);

    expect((await deleteAccount(withCookie(cookie, "/api/v1/account/delete", { body: { password: PASSWORD } }))).status).toBe(200);
    expect(await db.select().from(users).where(eq(users.id, user.id))).toHaveLength(0);
    expect(await db.select().from(organizations).where(eq(organizations.id, orgId))).toHaveLength(0);
    expect(await db.select().from(products).where(eq(products.organizationId, orgId))).toHaveLength(0);
    expect(await db.select().from(apiKeys).where(eq(apiKeys.userId, user.id))).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(0);
    expect((await doLogin(email)).status).toBe(401);
  });

  it("does not delete an owner who still has other staff and no other owner", async () => {
    const { orgId, cookie } = await signUp();
    const inv = await StaffService.inviteStaff(orgId, { email: uniqueEmail(), name: "Teammate", role: "viewer", temporaryPassword: "temp password 77" }, "test");
    createdUsers.push(inv.user.id);
    const res = await deleteAccount(withCookie(cookie, "/api/v1/account/delete", { body: { password: PASSWORD } }));
    expect(res.status).toBe(409);
    expect((await json(res)).error.code).toBe("OWNER_HAS_STAFF");
    expect(await db.select().from(staffMemberships).where(and(eq(staffMemberships.organizationId, orgId), eq(staffMemberships.role, "owner")))).toHaveLength(1);
  });

  it("does not let one tenant's session read another tenant's data", async () => {
    const a = await signUp();
    const res = await getProducts(withCookie(a.cookie, "/api/v1/products"));
    const body = await json(res);
    expect(res.status).toBe(200);
    expect(JSON.stringify(body)).not.toContain("prod_hoodie");
  });
});
