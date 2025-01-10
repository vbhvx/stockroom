import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import {
  users, organizations, stores, inventoryLocations, staffMemberships, products, orders, inventoryMovements,
  apiKeys, notifications, supportThreads, activityEvents,
} from "@/db/schema";
import { AppError } from "../errors/app-error";
import { SessionPayload } from "../auth/session";
import { hasPermission } from "../authorization/roles";
import { planOf } from "../billing/plans";
import { usageOf } from "../billing/limits";
import { recordActivity } from "../identity/events";
import { newId } from "../security/crypto";

export const REGIONS = ["us", "eu", "uk", "apac"] as const;
export const ENVIRONMENTS = ["production", "staging", "sandbox"] as const;
export const THEMES = ["dark", "light", "system"] as const;
export const CHANNELS = ["storefront", "marketplace", "pos", "wholesale", "other"] as const;

export interface Preferences {
  channels?: string[];
  notifyLowStock?: boolean;
  notifyOrders?: boolean;
  notifyProduct?: boolean;
}

const getUser = async (userId: string) => {
  const [u] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!u) throw new AppError("User not found", 404, "NOT_FOUND");
  return u;
};

export async function getProfile(auth: SessionPayload) {
  const u = await getUser(auth.userId);
  const [org] = await db.select().from(organizations).where(eq(organizations.id, auth.organizationId)).limit(1);
  const memberships = await db
    .select({ organizationId: organizations.id, name: organizations.name, slug: organizations.slug, role: staffMemberships.role })
    .from(staffMemberships)
    .innerJoin(organizations, eq(staffMemberships.organizationId, organizations.id))
    .where(and(eq(staffMemberships.userId, auth.userId), eq(staffMemberships.status, "active")));
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    jobTitle: u.jobTitle,
    locale: u.locale,
    timezone: u.timezone,
    theme: u.theme,
    preferences: u.preferences as Preferences,
    emailVerified: !!u.emailVerifiedAt,
    onboarded: !!u.onboardedAt,
    onboardingStep: u.onboardingStep,
    totpEnabled: !!u.totpEnabledAt,
    emailOtpEnabled: u.emailOtpEnabled,
    createdAt: u.createdAt.toISOString(),
    role: auth.role,
    organization: org && { id: org.id, name: org.name, slug: org.slug, plan: org.plan, region: org.region, environment: org.environment },
    organizations: memberships,
  };
}

export interface ProfileInput {
  name?: string;
  jobTitle?: string | null;
  locale?: string;
  timezone?: string;
  theme?: (typeof THEMES)[number];
  preferences?: Preferences;
}

export async function updateProfile(userId: string, input: ProfileInput) {
  const u = await getUser(userId);
  const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.jobTitle !== undefined) patch.jobTitle = input.jobTitle?.trim() || null;
  if (input.locale !== undefined) patch.locale = input.locale;
  if (input.timezone !== undefined) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: input.timezone });
    } catch {
      throw new AppError("That time zone is not recognised.", 422, "VALIDATION_ERROR");
    }
    patch.timezone = input.timezone;
  }
  if (input.theme !== undefined) patch.theme = input.theme;
  if (input.preferences !== undefined) patch.preferences = { ...(u.preferences as Preferences), ...input.preferences };
  await db.update(users).set(patch).where(eq(users.id, userId));
  await recordActivity(userId, "profile.updated");
}

export async function updateOrganization(
  auth: SessionPayload,
  input: { name?: string; region?: (typeof REGIONS)[number]; environment?: (typeof ENVIRONMENTS)[number] }
) {
  if (!hasPermission(auth.role, "canManageStaff")) throw new AppError("Only owners and admins can change organization settings.", 403, "FORBIDDEN");
  const patch: Partial<typeof organizations.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.region !== undefined) patch.region = input.region;
  if (input.environment !== undefined) patch.environment = input.environment;
  await db.update(organizations).set(patch).where(eq(organizations.id, auth.organizationId));
  await recordActivity(auth.userId, "organization.updated", input.name);
}

/* ---- onboarding ---- */

export async function getChecklist(auth: SessionPayload) {
  const [u, org] = await Promise.all([
    getUser(auth.userId),
    db.select().from(organizations).where(eq(organizations.id, auth.organizationId)).limit(1).then((r) => r[0]),
  ]);
  const count = async (q: PromiseLike<Array<{ n: number }>>) => (await q)[0]?.n ?? 0;
  const [productCount, receiptCount, orderCount, keyCount] = await Promise.all([
    count(db.select({ n: sql<number>`count(*)::int` }).from(products).where(eq(products.organizationId, auth.organizationId))),
    count(db.select({ n: sql<number>`count(*)::int` }).from(inventoryMovements).where(and(eq(inventoryMovements.organizationId, auth.organizationId), eq(inventoryMovements.movementType, "receipt")))),
    count(db.select({ n: sql<number>`count(*)::int` }).from(orders).where(eq(orders.organizationId, auth.organizationId))),
    count(db.select({ n: sql<number>`count(*)::int` }).from(apiKeys).where(and(eq(apiKeys.organizationId, auth.organizationId), eq(apiKeys.userId, auth.userId), isNull(apiKeys.revokedAt)))),
  ]);
  return [
    { id: "organization", label: "Set up your organization", done: u.onboardingStep > 3 || !!u.onboardedAt, href: "/dashboard/settings" },
    { id: "verify", label: "Verify your email", done: !!u.emailVerifiedAt, href: "/dashboard/profile" },
    { id: "product", label: "Create your first product", done: productCount > 0, href: "/dashboard/catalog" },
    { id: "stock", label: "Receive your first stock", done: receiptCount > 0, href: "/dashboard/inventory" },
    { id: "order", label: "Create an order", done: orderCount > 0, href: "/dashboard/orders" },
    { id: "apikey", label: "Create an API key", done: keyCount > 0, href: "/dashboard/security#api-keys" },
  ].map((i) => ({ ...i, orgName: org?.name }));
}

export async function getOnboarding(auth: SessionPayload) {
  const u = await getUser(auth.userId);
  const [org] = await db.select().from(organizations).where(eq(organizations.id, auth.organizationId)).limit(1);
  const [store] = await db.select().from(stores).where(eq(stores.organizationId, auth.organizationId)).orderBy(stores.createdAt).limit(1);
  const [location] = await db.select().from(inventoryLocations).where(eq(inventoryLocations.organizationId, auth.organizationId)).orderBy(inventoryLocations.createdAt).limit(1);
  const canConfigure = hasPermission(auth.role, "canManageStaff");
  return {
    step: u.onboardingStep,
    onboarded: !!u.onboardedAt,
    canConfigure,
    profile: { name: u.name, jobTitle: u.jobTitle, role: auth.role, organizationName: org?.name },
    preferences: { theme: u.theme, ...(u.preferences as Preferences) },
    config: {
      organizationName: org?.name,
      region: org?.region,
      environment: org?.environment,
      storeName: store?.name,
      currency: store?.currency,
      timezone: store?.timezone,
      warehouseName: location?.name,
    },
    checklist: await getChecklist(auth),
  };
}

export type OnboardingStepInput =
  | { step: 1; name: string; jobTitle?: string; organizationName?: string }
  | { step: 2; theme: (typeof THEMES)[number]; channels: string[]; notifyLowStock: boolean; notifyOrders: boolean; notifyProduct: boolean }
  | { step: 3; organizationName: string; region: (typeof REGIONS)[number]; environment: (typeof ENVIRONMENTS)[number]; storeName: string; currency: string; timezone: string; warehouseName: string };

/** Steps open one at a time: a step can be saved once the earlier ones are done. */
export async function saveOnboardingStep(auth: SessionPayload, input: OnboardingStepInput) {
  const u = await getUser(auth.userId);
  if (u.onboardedAt) throw new AppError("Onboarding is already finished.", 409, "CONFLICT");
  if (input.step > u.onboardingStep) throw new AppError("Finish the earlier steps first.", 409, "STEP_LOCKED");
  const canConfigure = hasPermission(auth.role, "canManageStaff");

  if (input.step === 1) {
    await db.update(users).set({ name: input.name.trim(), jobTitle: input.jobTitle?.trim() || null, updatedAt: new Date() }).where(eq(users.id, auth.userId));
    if (input.organizationName && canConfigure) {
      await db.update(organizations).set({ name: input.organizationName.trim(), updatedAt: new Date() }).where(eq(organizations.id, auth.organizationId));
    }
  } else if (input.step === 2) {
    await db
      .update(users)
      .set({
        theme: input.theme,
        preferences: { ...(u.preferences as Preferences), channels: input.channels, notifyLowStock: input.notifyLowStock, notifyOrders: input.notifyOrders, notifyProduct: input.notifyProduct },
        updatedAt: new Date(),
      })
      .where(eq(users.id, auth.userId));
  } else if (canConfigure) {
    await db.transaction(async (tx) => {
      await tx.update(organizations).set({ name: input.organizationName.trim(), region: input.region, environment: input.environment, updatedAt: new Date() }).where(eq(organizations.id, auth.organizationId));
      const [store] = await tx.select().from(stores).where(eq(stores.organizationId, auth.organizationId)).orderBy(stores.createdAt).limit(1);
      let storeId = store?.id;
      if (store) {
        await tx.update(stores).set({ name: input.storeName.trim(), currency: input.currency.toUpperCase(), timezone: input.timezone, updatedAt: new Date() }).where(eq(stores.id, store.id));
      } else {
        storeId = newId("store");
        await tx.insert(stores).values({ id: storeId, organizationId: auth.organizationId, name: input.storeName.trim(), currency: input.currency.toUpperCase(), timezone: input.timezone });
      }
      const [loc] = await tx.select().from(inventoryLocations).where(eq(inventoryLocations.organizationId, auth.organizationId)).orderBy(inventoryLocations.createdAt).limit(1);
      if (loc) {
        await tx.update(inventoryLocations).set({ name: input.warehouseName.trim(), updatedAt: new Date() }).where(eq(inventoryLocations.id, loc.id));
      } else {
        await tx.insert(inventoryLocations).values({ id: newId("loc"), organizationId: auth.organizationId, storeId, name: input.warehouseName.trim(), locationCode: "MAIN" });
      }
    });
  }
  const next = Math.max(u.onboardingStep, input.step + 1);
  await db.update(users).set({ onboardingStep: next }).where(eq(users.id, auth.userId));
  return { step: next };
}

/** "Finish onboarding" needs the initial configuration step to be done. */
export async function finishOnboarding(auth: SessionPayload) {
  const u = await getUser(auth.userId);
  if (u.onboardedAt) return;
  if (u.onboardingStep < 4) throw new AppError("Complete the profile, preferences and configuration steps first.", 409, "STEP_LOCKED");
  await db.update(users).set({ onboardedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, auth.userId));
  await recordActivity(auth.userId, "onboarding.finished");
}

/* ---- dashboard overview ---- */

export async function getOverview(auth: SessionPayload) {
  const count = async (q: PromiseLike<Array<{ n: number }>>) => (await q)[0]?.n ?? 0;
  const [org] = await db.select().from(organizations).where(eq(organizations.id, auth.organizationId)).limit(1);
  const plan = planOf(org?.plan ?? "free");
  const [storeCount, openOrders, unread, openThreads, usage, checklist, activity, u] = await Promise.all([
    count(db.select({ n: sql<number>`count(*)::int` }).from(stores).where(eq(stores.organizationId, auth.organizationId))),
    count(db.select({ n: sql<number>`count(*)::int` }).from(orders).where(and(eq(orders.organizationId, auth.organizationId), inArray(orders.orderStatus, ["pending", "confirmed", "processing"])))),
    count(db.select({ n: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.userId, auth.userId), isNull(notifications.readAt)))),
    count(db.select({ n: sql<number>`count(*)::int` }).from(supportThreads).where(and(eq(supportThreads.userId, auth.userId), eq(supportThreads.status, "open")))),
    usageOf(auth.organizationId),
    getChecklist(auth),
    db.select().from(activityEvents).where(eq(activityEvents.userId, auth.userId)).orderBy(desc(activityEvents.createdAt)).limit(6),
    getUser(auth.userId),
  ]);
  return {
    plan: { key: plan.key, name: plan.name, limits: plan.limits },
    emailVerified: !!u.emailVerifiedAt,
    counts: { stores: storeCount, products: usage.products, openOrders, unreadNotifications: unread, openConversations: openThreads },
    usage,
    checklist: checklist.map(({ orgName: _o, ...i }) => i),
    activity: activity.map((a) => ({ id: a.id, action: a.action, detail: a.detail, createdAt: a.createdAt.toISOString() })),
  };
}

export async function listActivity(userId: string, limit = 50) {
  const rows = await db.select().from(activityEvents).where(eq(activityEvents.userId, userId)).orderBy(desc(activityEvents.createdAt)).limit(limit);
  return rows.map((a) => ({ id: a.id, action: a.action, detail: a.detail, ip: a.ip, createdAt: a.createdAt.toISOString() }));
}

/* ---- notifications ---- */

export async function listNotifications(userId: string) {
  const rows = await db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(100);
  return rows.map((n) => ({ id: n.id, title: n.title, body: n.body, href: n.href, read: !!n.readAt, createdAt: n.createdAt.toISOString() }));
}

export async function markAllRead(userId: string) {
  await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}

export async function markRead(userId: string, id: string) {
  await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, userId), eq(notifications.id, id)));
}
