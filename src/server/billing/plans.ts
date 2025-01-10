export type PlanKey = "free" | "growth" | "scale";
export type LimitKey = "products" | "orders" | "staff" | "apiKeys";

export interface Plan {
  key: PlanKey;
  name: string;
  priceCents: number;
  blurb: string;
  /** null means unlimited. `orders` is per calendar month. Plans differ by usage limits only, never by features. */
  limits: Record<LimitKey, number | null>;
  features: string[];
}

export const PLANS: Record<PlanKey, Plan> = {
  free: {
    key: "free",
    name: "Free",
    priceCents: 0,
    blurb: "One small store with the full operations toolkit.",
    limits: { products: 25, orders: 50, staff: 3, apiKeys: 1 },
    features: ["25 active products", "50 orders a month", "3 staff seats", "1 API key", "Full audit trail"],
  },
  growth: {
    key: "growth",
    name: "Growth",
    priceCents: 2900,
    blurb: "A growing catalog with a small team.",
    limits: { products: 500, orders: 1000, staff: 10, apiKeys: 5 },
    features: ["500 active products", "1,000 orders a month", "10 staff seats", "5 API keys", "Full audit trail"],
  },
  scale: {
    key: "scale",
    name: "Scale",
    priceCents: 7900,
    blurb: "No catalog or order caps, more seats and keys.",
    limits: { products: null, orders: null, staff: 50, apiKeys: 25 },
    features: ["Unlimited products", "Unlimited orders", "50 staff seats", "25 API keys", "Full audit trail"],
  },
};

export const PLAN_ORDER: PlanKey[] = ["free", "growth", "scale"];

export function isPlanKey(v: unknown): v is PlanKey {
  return typeof v === "string" && v in PLANS;
}

export const planOf = (key: string): Plan => (isPlanKey(key) ? PLANS[key] : PLANS.free);

export const LIMIT_LABEL: Record<LimitKey, string> = {
  products: "active products",
  orders: "orders this month",
  staff: "staff seats",
  apiKeys: "API keys",
};

/** Pure check used by the services and the unit tests. */
export function withinLimit(plan: PlanKey, key: LimitKey, current: number): boolean {
  const max = PLANS[plan].limits[key];
  return max === null || current < max;
}

export const formatPrice = (cents: number) => (cents === 0 ? "$0" : `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`);
