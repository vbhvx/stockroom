import { and, asc, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db/client";
import { organizations, subscriptions, paymentCards, invoices } from "@/db/schema";
import { AppError } from "../errors/app-error";
import { LimitKey, PLANS, PLAN_ORDER, PlanKey, formatPrice, planOf } from "./plans";
import { usageOf } from "./limits";
import { newId } from "../security/crypto";
import { notify, recordActivity } from "../identity/events";

/**
 * Billing is simulated. No payment provider is called and no money moves; "cards" keep only a brand, the last
 * four digits and an expiry, and "invoices" are records of what a real charge would have been.
 * One subscription per organization.
 */

const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

export async function ensureSubscription(organizationId: string) {
  const [org] = await db.select({ plan: organizations.plan }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  if (!org) throw new AppError("Organization not found", 404, "NOT_FOUND");
  await db
    .insert(subscriptions)
    .values({ id: newId("sub"), organizationId, plan: org.plan, currentPeriodEnd: new Date(Date.now() + PERIOD_MS) })
    .onConflictDoNothing();
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, organizationId)).limit(1);
  return sub;
}

export function detectBrand(digits: string): string {
  if (/^4/.test(digits)) return "Visa";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "Mastercard";
  if (/^3[47]/.test(digits)) return "Amex";
  return "Card";
}

export function luhnValid(digits: string): boolean {
  if (!/^\d{12,19}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

async function setPlan(organizationId: string, plan: PlanKey) {
  await db.transaction(async (tx) => {
    await tx.update(organizations).set({ plan, updatedAt: new Date() }).where(eq(organizations.id, organizationId));
    await tx
      .update(subscriptions)
      .set({ plan, cancelAtPeriodEnd: false, currentPeriodEnd: new Date(Date.now() + PERIOD_MS) })
      .where(eq(subscriptions.organizationId, organizationId));
  });
}

/** A cancelled subscription drops to Free when its period ends. Applied lazily whenever billing is read. */
async function settle(organizationId: string, actorId?: string) {
  const sub = await ensureSubscription(organizationId);
  if (sub.cancelAtPeriodEnd && sub.currentPeriodEnd <= new Date()) {
    await setPlan(organizationId, "free");
    if (actorId) await recordActivity(actorId, "billing.plan_ended", "Subscription ended; moved to Free");
  }
}

export async function getBilling(organizationId: string, actorId?: string) {
  await settle(organizationId, actorId);
  const [[org], [sub], cards, invoiceRows, usage] = await Promise.all([
    db.select({ plan: organizations.plan }).from(organizations).where(eq(organizations.id, organizationId)).limit(1),
    db.select().from(subscriptions).where(eq(subscriptions.organizationId, organizationId)).limit(1),
    db.select().from(paymentCards).where(eq(paymentCards.organizationId, organizationId)).orderBy(asc(paymentCards.createdAt)),
    db.select().from(invoices).where(eq(invoices.organizationId, organizationId)).orderBy(desc(invoices.issuedAt)).limit(50),
    usageOf(organizationId),
  ]);
  return {
    plan: planOf(org.plan).key,
    subscription: { cancelAtPeriodEnd: sub.cancelAtPeriodEnd, currentPeriodEnd: sub.currentPeriodEnd.toISOString() },
    cards,
    invoices: invoiceRows.map((i) => ({ ...i, issuedAt: i.issuedAt.toISOString() })),
    usage,
  };
}

async function nextInvoiceNumber(): Promise<string> {
  return `SIM-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export async function changePlan(
  organizationId: string,
  actorId: string,
  target: PlanKey,
  opts: { simulatedCardIfMissing?: boolean } = {}
) {
  await settle(organizationId, actorId);
  const [org] = await db.select({ plan: organizations.plan }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  const current = planOf(org.plan).key;
  if (current === target) throw new AppError(`You are already on the ${PLANS[target].name} plan.`, 409, "CONFLICT");

  const isDowngrade = PLAN_ORDER.indexOf(target) < PLAN_ORDER.indexOf(current);
  if (isDowngrade) {
    const usage = await usageOf(organizationId);
    for (const key of Object.keys(PLANS[target].limits) as LimitKey[]) {
      const max = PLANS[target].limits[key];
      // Orders are a monthly counter and do not block a downgrade.
      if (key !== "orders" && max !== null && usage[key] > max) {
        throw new AppError(
          `Remove ${usage[key] - max} of your ${key === "apiKeys" ? "API keys" : key === "staff" ? "staff members" : "active products"} before moving to ${PLANS[target].name} (limit ${max}).`,
          409,
          "PLAN_LIMIT"
        );
      }
    }
  }

  const price = PLANS[target].priceCents;
  if (price > 0) {
    let [card] = await db.select().from(paymentCards).where(and(eq(paymentCards.organizationId, organizationId), eq(paymentCards.isDefault, true))).limit(1);
    if (!card && opts.simulatedCardIfMissing) {
      [card] = await db
        .insert(paymentCards)
        .values({ id: newId("card"), organizationId, brand: "Visa", last4: "4242", expMonth: 12, expYear: new Date().getFullYear() + 3, isDefault: true })
        .returning();
    }
    if (!card) throw new AppError("Add a payment card before choosing a paid plan.", 402, "NO_CARD");
    await db.insert(invoices).values({
      id: newId("inv"),
      organizationId,
      number: await nextInvoiceNumber(),
      plan: target,
      amountCents: price,
      description: `${PLANS[target].name} plan, simulated charge to ${card.brand} ending ${card.last4}`,
    });
  }
  await setPlan(organizationId, target);
  await recordActivity(actorId, "billing.plan_changed", `${PLANS[current].name} to ${PLANS[target].name}`);
  await notify(actorId, "Plan updated", `Your organization is now on the ${PLANS[target].name} plan (${formatPrice(price)}/month, simulated).`, "/dashboard/billing");
}

export async function cancelSubscription(organizationId: string, actorId: string) {
  await settle(organizationId, actorId);
  const [org] = await db.select({ plan: organizations.plan }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  if (org.plan === "free") throw new AppError("The Free plan has nothing to cancel.", 409, "CONFLICT");
  await db.update(subscriptions).set({ cancelAtPeriodEnd: true }).where(eq(subscriptions.organizationId, organizationId));
  await recordActivity(actorId, "billing.cancelled", "Ends at period end");
}

export async function resumeSubscription(organizationId: string, actorId: string) {
  await settle(organizationId, actorId);
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, organizationId)).limit(1);
  if (!sub.cancelAtPeriodEnd) throw new AppError("Nothing to resume.", 409, "CONFLICT");
  await db.update(subscriptions).set({ cancelAtPeriodEnd: false }).where(eq(subscriptions.organizationId, organizationId));
  await recordActivity(actorId, "billing.resumed");
}

export async function addCard(organizationId: string, input: { number: string; expMonth: number; expYear: number }) {
  const digits = input.number.replace(/[\s-]/g, "");
  if (!luhnValid(digits)) throw new AppError("That card number is not valid.", 422, "INVALID_CARD");
  if (!Number.isInteger(input.expMonth) || input.expMonth < 1 || input.expMonth > 12) {
    throw new AppError("That expiry month is not valid.", 422, "INVALID_CARD");
  }
  const now = new Date();
  if (input.expYear < now.getFullYear() || (input.expYear === now.getFullYear() && input.expMonth < now.getMonth() + 1)) {
    throw new AppError("That card has expired.", 422, "INVALID_CARD");
  }
  const existing = await db.select({ id: paymentCards.id }).from(paymentCards).where(eq(paymentCards.organizationId, organizationId));
  // The number is checked and discarded; only brand, last four and expiry are stored.
  const [card] = await db
    .insert(paymentCards)
    .values({
      id: newId("card"),
      organizationId,
      brand: detectBrand(digits),
      last4: digits.slice(-4),
      expMonth: input.expMonth,
      expYear: input.expYear,
      isDefault: existing.length === 0,
    })
    .returning();
  return card;
}

export async function setDefaultCard(organizationId: string, cardId: string) {
  const [card] = await db.select().from(paymentCards).where(and(eq(paymentCards.id, cardId), eq(paymentCards.organizationId, organizationId))).limit(1);
  if (!card) throw new AppError("Card not found", 404, "NOT_FOUND");
  await db.transaction(async (tx) => {
    await tx.update(paymentCards).set({ isDefault: false }).where(eq(paymentCards.organizationId, organizationId));
    await tx.update(paymentCards).set({ isDefault: true }).where(eq(paymentCards.id, cardId));
  });
}

export async function removeCard(organizationId: string, cardId: string) {
  const [card] = await db.select().from(paymentCards).where(and(eq(paymentCards.id, cardId), eq(paymentCards.organizationId, organizationId))).limit(1);
  if (!card) throw new AppError("Card not found", 404, "NOT_FOUND");
  const [org] = await db.select({ plan: organizations.plan }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  const others = await db.select({ id: paymentCards.id }).from(paymentCards).where(and(eq(paymentCards.organizationId, organizationId), ne(paymentCards.id, cardId)));
  if (org.plan !== "free" && others.length === 0) {
    throw new AppError("Cancel or change your paid plan before removing your only card.", 409, "CONFLICT");
  }
  await db.delete(paymentCards).where(eq(paymentCards.id, cardId));
  if (card.isDefault) {
    const [next] = await db.select().from(paymentCards).where(eq(paymentCards.organizationId, organizationId)).orderBy(asc(paymentCards.createdAt)).limit(1);
    if (next) await db.update(paymentCards).set({ isDefault: true }).where(eq(paymentCards.id, next.id));
  }
}
