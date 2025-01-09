import { pgTable, text, timestamp, varchar, integer, boolean, index, uniqueIndex } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

const id = () => varchar("id", { length: 64 }).primaryKey();
const userRef = () => varchar("user_id", { length: 64 }).notNull().references(() => users.id, { onDelete: "cascade" });
const orgRef = () => varchar("organization_id", { length: 64 }).notNull().references(() => organizations.id, { onDelete: "cascade" });
const created = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

/** Single-use hashed tokens: email verification, password reset and emailed sign-in codes. */
export const authTokens = pgTable(
  "auth_tokens",
  {
    id: id(),
    userId: userRef(),
    type: varchar("type", { length: 24 }).notNull(), // 'email_verify', 'password_reset', 'email_otp'
    tokenHash: varchar("token_hash", { length: 128 }).notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index("auth_tokens_user_type_idx").on(t.userId, t.type)]
);

export const recoveryCodes = pgTable(
  "recovery_codes",
  {
    id: id(),
    userId: userRef(),
    codeHash: varchar("code_hash", { length: 128 }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index("recovery_codes_user_idx").on(t.userId)]
);

/** API keys act as their owner inside one organization. Only a peppered hash is stored. */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: id(),
    userId: userRef(),
    organizationId: orgRef(),
    name: text("name").notNull(),
    prefix: varchar("prefix", { length: 16 }).notNull(),
    keyHash: varchar("key_hash", { length: 128 }).notNull().unique(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index("api_keys_org_idx").on(t.organizationId)]
);

export const oauthIdentities = pgTable(
  "oauth_identities",
  {
    id: id(),
    userId: userRef(),
    provider: varchar("provider", { length: 16 }).notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    email: text("email"),
    createdAt: created(),
  },
  (t) => [uniqueIndex("oauth_provider_account_idx").on(t.provider, t.providerAccountId)]
);

/** Simulated billing, one subscription per organization. No provider is ever called. */
export const subscriptions = pgTable("subscriptions", {
  id: id(),
  organizationId: orgRef().unique(),
  plan: varchar("plan", { length: 16 }).notNull().default("free"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }).notNull(),
  createdAt: created(),
});

export const paymentCards = pgTable(
  "payment_cards",
  {
    id: id(),
    organizationId: orgRef(),
    brand: text("brand").notNull(),
    last4: varchar("last4", { length: 4 }).notNull(),
    expMonth: integer("exp_month").notNull(),
    expYear: integer("exp_year").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: created(),
  },
  (t) => [index("payment_cards_org_idx").on(t.organizationId)]
);

export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    organizationId: orgRef(),
    number: varchar("number", { length: 40 }).notNull().unique(),
    plan: varchar("plan", { length: 16 }).notNull(),
    amountCents: integer("amount_cents").notNull(),
    description: text("description").notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("invoices_org_idx").on(t.organizationId, t.issuedAt)]
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: userRef(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    href: text("href"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.createdAt)]
);

export const supportThreads = pgTable(
  "support_threads",
  {
    id: id(),
    userId: userRef(),
    organizationId: orgRef(),
    subject: text("subject").notNull(),
    status: varchar("status", { length: 12 }).notNull().default("open"), // 'open', 'closed'
    createdAt: created(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("support_threads_user_idx").on(t.userId, t.updatedAt)]
);

export const supportMessages = pgTable(
  "support_messages",
  {
    id: id(),
    threadId: varchar("thread_id", { length: 64 }).notNull().references(() => supportThreads.id, { onDelete: "cascade" }),
    fromTeam: boolean("from_team").notNull().default(false),
    body: text("body").notNull(),
    createdAt: created(),
  },
  (t) => [index("support_messages_thread_idx").on(t.threadId, t.createdAt)]
);

/** Account activity history shown on the Profile page (separate from the per-organization audit trail). */
export const activityEvents = pgTable(
  "activity_events",
  {
    id: id(),
    userId: userRef(),
    action: text("action").notNull(),
    detail: text("detail"),
    ip: text("ip"),
    createdAt: created(),
  },
  (t) => [index("activity_user_idx").on(t.userId, t.createdAt)]
);

/** Development mail outbox. Nothing is sent: messages are logged and kept here (never written in production). */
export const devEmails = pgTable("dev_emails", {
  id: id(),
  toEmail: text("to_email").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  link: text("link"),
  createdAt: created(),
});
