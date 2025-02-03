import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, pool } from "@/db/client";
import { users, organizations, orders } from "@/db/schema";
import { json, makeRequest, setCookies } from "../helpers/api";
import { POST as register } from "@/app/api/v1/auth/register/route";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { PUT as putOnboarding } from "@/app/api/v1/account/onboarding/route";
import { POST as finishOnboarding } from "@/app/api/v1/account/onboarding/finish/route";

/** The page-level rules live in server layouts. Here `next/headers` and `redirect` are replaced so they can be run directly. */
const state = vi.hoisted(() => ({ cookie: undefined as string | undefined, path: "/dashboard" }));
vi.mock("next/headers", () => ({
  cookies: () => ({ get: (name: string) => (name === "stockroom_session" && state.cookie ? { name, value: state.cookie } : undefined) }),
  headers: () => ({ get: (name: string) => (name === "x-pathname" ? state.path : null) }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

import DashboardLayout from "@/app/dashboard/layout";
import AuthLayout from "@/app/(auth)/layout";
import OnboardingLayout from "@/app/(onboarding)/layout";
import UnknownRoute from "@/app/[...rest]/page";
import HomePage from "@/app/page";

const redirectOf = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return null;
  } catch (e: any) {
    return String(e.message).replace("REDIRECT:", "");
  }
};

const createdUsers: string[] = [];
const createdOrgs: string[] = [];
const PASSWORD = "correct horse battery";

async function signUp() {
  const email = `rules-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@stockroom.test`;
  const res = await register(makeRequest("/api/v1/auth/register", { body: { email, password: PASSWORD } }));
  const body = await json(res);
  const [u] = await db.select().from(users).where(eq(users.email, email));
  createdUsers.push(u.id);
  createdOrgs.push(body.data.user.organizationId);
  return { token: setCookies(res).stockroom_session, cookie: { stockroom_session: setCookies(res).stockroom_session } };
}

beforeAll(() => {
  const url = process.env.DATABASE_URL_TEST || process.env.DATABASE_URL || "";
  if (!/localhost|127\.0\.0\.1/.test(url)) throw new Error("route-rules tests only run against a local database");
});
afterAll(async () => {
  await db.delete(orders).where(inArray(orders.organizationId, createdOrgs));
  await db.delete(organizations).where(inArray(organizations.id, createdOrgs));
  await db.delete(users).where(inArray(users.id, createdUsers));
  await pool.end();
});

describe("page rules", () => {
  it("sends a logged-out user opening a protected page to login, with the page to return to", async () => {
    state.cookie = undefined;
    state.path = "/dashboard/orders?status=pending";
    expect(await redirectOf(() => DashboardLayout({ children: null }))).toBe(`/login?next=${encodeURIComponent("/dashboard/orders?status=pending")}`);
    expect(await redirectOf(() => OnboardingLayout({ children: null }))).toContain("/login?next=");
  });

  it("treats a stale or forged cookie as logged out", async () => {
    state.cookie = "garbage";
    state.path = "/dashboard";
    expect(await redirectOf(() => DashboardLayout({ children: null }))).toContain("/login?next=");
  });

  it("redirects every dashboard page to onboarding until it is finished, then lets the user in", async () => {
    const { token } = await signUp();
    state.cookie = token;
    state.path = "/dashboard/catalog";
    expect(await redirectOf(() => DashboardLayout({ children: null }))).toBe("/onboarding");
    expect(await redirectOf(() => OnboardingLayout({ children: null }))).toBeNull();
    // Logged-in user on login/signup goes on, to onboarding while it is unfinished.
    expect(await redirectOf(() => AuthLayout({ children: null }))).toBe("/onboarding");
    expect(await redirectOf(() => HomePage())).toBe("/onboarding");

    const cookie = { stockroom_session: token };
    const put = (body: unknown) => putOnboarding(makeRequest("/api/v1/account/onboarding", { method: "PUT", body, cookies: cookie }));
    expect((await put({ step: 1, name: "Rule Tester" })).status).toBe(200);
    expect((await put({ step: 2, theme: "dark", channels: [], notifyLowStock: true, notifyOrders: true, notifyProduct: false })).status).toBe(200);
    expect((await put({ step: 3, organizationName: "Rules Co", region: "us", environment: "production", storeName: "Main", currency: "USD", timezone: "UTC", warehouseName: "Dock" })).status).toBe(200);
    expect((await finishOnboarding(makeRequest("/api/v1/account/onboarding/finish", { method: "POST", cookies: cookie }))).status).toBe(200);

    expect(await redirectOf(() => DashboardLayout({ children: null }))).toBeNull();
    expect(await redirectOf(() => OnboardingLayout({ children: null }))).toBe("/dashboard");
    expect(await redirectOf(() => AuthLayout({ children: null }))).toBe("/dashboard");
    expect(await redirectOf(() => HomePage())).toBe("/dashboard");
  });

  it("sends unknown addresses to the dashboard when logged in and to login when logged out; unknown API paths stay 404", async () => {
    state.path = "/no/such/page";
    state.cookie = undefined;
    expect(await redirectOf(() => UnknownRoute())).toBe("/login");
    const { token } = await signUp();
    state.cookie = token;
    expect(await redirectOf(() => UnknownRoute())).toBe("/dashboard");
    state.path = "/api/v1/nothing-here";
    expect(await redirectOf(() => UnknownRoute())).toBe("NOT_FOUND");
  });

  it("serves the landing page to signed-out visitors at the root", async () => {
    state.cookie = undefined;
    expect(await redirectOf(() => HomePage())).toBe("/landing/index.html");
  });

  it("a session revoked by logging in elsewhere does not matter, but a deactivated user is treated as logged out", async () => {
    const { token } = await signUp();
    state.cookie = token;
    const [u] = await db.select().from(users).where(eq(users.id, createdUsers[createdUsers.length - 1]));
    await db.update(users).set({ status: "deactivated" }).where(eq(users.id, u.id));
    state.path = "/dashboard";
    expect(await redirectOf(() => DashboardLayout({ children: null }))).toContain("/login?next=");
    const res = await login(makeRequest("/api/v1/auth/login", { body: { email: u.email, password: PASSWORD } }));
    expect((await json(res)).data.status).toBe("deactivated");
  });
});
