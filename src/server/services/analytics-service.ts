import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { orders, payments, inventoryMovements } from "@/db/schema";

export const ANALYTICS_RANGES = [7, 14, 30, 90] as const;

export class AnalyticsService {
  /** Order, payment and stock-movement activity for one organization over the last N days. */
  static async getActivity(organizationId: string, days: number) {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const daily = await db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${orders.createdAt}), 'YYYY-MM-DD')`,
        orders: sql<number>`count(*)::int`,
        revenueMinor: sql<number>`coalesce(sum(${orders.totalMinor}) filter (where ${orders.orderStatus} <> 'cancelled'), 0)::bigint`,
      })
      .from(orders)
      .where(and(eq(orders.organizationId, organizationId), gte(orders.createdAt, since)))
      .groupBy(sql`1`)
      .orderBy(sql`1`);

    const byStatus = await db
      .select({ status: orders.orderStatus, count: sql<number>`count(*)::int` })
      .from(orders)
      .where(and(eq(orders.organizationId, organizationId), gte(orders.createdAt, since)))
      .groupBy(orders.orderStatus);

    const paymentStatus = await db
      .select({ status: payments.paymentStatus, count: sql<number>`count(*)::int` })
      .from(payments)
      .where(and(eq(payments.organizationId, organizationId), gte(payments.createdAt, since)))
      .groupBy(payments.paymentStatus);

    const movements = await db
      .select({ type: inventoryMovements.movementType, count: sql<number>`count(*)::int` })
      .from(inventoryMovements)
      .where(and(eq(inventoryMovements.organizationId, organizationId), gte(inventoryMovements.createdAt, since)))
      .groupBy(inventoryMovements.movementType);

    return {
      days,
      daily: daily.map((d) => ({ ...d, revenueMinor: Number(d.revenueMinor) })),
      ordersByStatus: byStatus,
      paymentsByStatus: paymentStatus,
      movementsByType: movements,
    };
  }
}
