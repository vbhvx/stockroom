import { and, eq, gte, ne, isNull, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { products, orders, staffMemberships, apiKeys, organizations } from "@/db/schema";
import { AppError } from "../errors/app-error";
import { LIMIT_LABEL, LimitKey, PLANS, isPlanKey, planOf, withinLimit } from "./plans";

const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

const count = async (q: PromiseLike<Array<{ n: number }>>) => (await q)[0]?.n ?? 0;

export async function usageOf(organizationId: string): Promise<Record<LimitKey, number>> {
  const [p, o, s, k] = await Promise.all([
    count(db.select({ n: sql<number>`count(*)::int` }).from(products).where(and(eq(products.organizationId, organizationId), ne(products.status, "archived")))),
    count(db.select({ n: sql<number>`count(*)::int` }).from(orders).where(and(eq(orders.organizationId, organizationId), gte(orders.createdAt, monthStart())))),
    count(db.select({ n: sql<number>`count(distinct ${staffMemberships.userId})::int` }).from(staffMemberships).where(and(eq(staffMemberships.organizationId, organizationId), eq(staffMemberships.status, "active")))),
    count(db.select({ n: sql<number>`count(*)::int` }).from(apiKeys).where(and(eq(apiKeys.organizationId, organizationId), isNull(apiKeys.revokedAt)))),
  ]);
  return { products: p, orders: o, staff: s, apiKeys: k };
}

/** Throws 403 PLAN_LIMIT when creating one more of `key` would pass the organization's plan limit. */
export async function assertWithinLimit(organizationId: string, key: LimitKey) {
  const [org] = await db.select({ plan: organizations.plan }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  if (!org) return;
  const plan = isPlanKey(org.plan) ? org.plan : "free";
  const current = (await usageOf(organizationId))[key];
  if (!withinLimit(plan, key, current)) {
    throw new AppError(
      `The ${planOf(plan).name} plan allows ${PLANS[plan].limits[key]} ${LIMIT_LABEL[key]}. Upgrade in Billing to add more.`,
      403,
      "PLAN_LIMIT",
      { limit: key, max: PLANS[plan].limits[key] }
    );
  }
}
