export interface HelpArticle {
  id: string;
  title: string;
  category: "Getting started" | "Inventory and orders" | "Staff and access" | "Account and security" | "Billing";
  body: string;
}

export const HELP_ARTICLES: HelpArticle[] = [
  { id: "first-product", category: "Getting started", title: "Create your first product", body: "Open Catalog and choose New product. Add a name, a slug and at least one variant with a SKU and a price. Plans limit how many active products you can have; see Billing." },
  { id: "receive-stock", category: "Getting started", title: "Receive your first stock", body: "Open Inventory, choose Receive stock, pick the variant and warehouse, and enter the quantity. Every receipt is written to the append-only movement ledger so on-hand counts can always be reconciled." },
  { id: "first-order", category: "Getting started", title: "Create an order", body: "Open Orders and choose New order. Pick the store and warehouse and add lines. Stock is reserved atomically when the order is created; if there is not enough available stock the order is refused." },
  { id: "payments", category: "Inventory and orders", title: "Payments and refunds", body: "Payments run through a simulated provider until you connect a real one. Finance staff can initiate and approve refunds from Payments. Webhook payloads must carry a valid signature." },
  { id: "fulfillment", category: "Inventory and orders", title: "Pick, pack and ship", body: "Open Fulfillment, start picking, pack, then ship with a carrier and tracking number. Shipping deducts the reserved stock. Problems are logged as exceptions." },
  { id: "reconciliation", category: "Inventory and orders", title: "Reconcile stock", body: "Inventory has a reconciliation check that compares balances against the movement ledger. Differences can be repaired with a recorded adjustment and a reason." },
  { id: "roles", category: "Staff and access", title: "Staff roles", body: "Owners and admins manage everything. Catalog, inventory, order, fulfillment, finance and support roles each see and change only their area. Viewers are read-only. Every change is written to the audit trail." },
  { id: "invite", category: "Staff and access", title: "Invite a staff member", body: "Open Staff & RBAC and add an email, a name and a role. New users get an email with a link to choose their password. The sole remaining owner cannot be demoted or removed." },
  { id: "verify-email", category: "Account and security", title: "Verify your email", body: "Use the link in the verification email, or choose Resend from the banner at the top of the app. You need a verified email to create API keys and to turn on emailed sign-in codes." },
  { id: "2fa", category: "Account and security", title: "Turn on two-factor authentication", body: "Open Security. Add the setup key to an authenticator app, enter the code, and save your recovery codes. You can also turn on emailed codes once your email is verified." },
  { id: "recovery", category: "Account and security", title: "Lost your authenticator?", body: "On the two-factor screen choose Recovery code and enter one of the codes you saved. Each code works once. Regenerate a fresh set in Security afterwards." },
  { id: "forgot", category: "Account and security", title: "Reset a forgotten password", body: "Choose Forgot password on the login page and enter your email. The link works once, expires in an hour, and signs you out everywhere when you set a new password." },
  { id: "api-keys", category: "Account and security", title: "Use an API key", body: "Create a key in Security, then send Authorization: Bearer <key> with calls to /api/v1 data endpoints such as /api/v1/products or /api/v1/orders. A key acts as its creator inside one organization and stops working when revoked or when the account is deactivated." },
  { id: "deactivate", category: "Account and security", title: "Deactivate or delete your account", body: "Deactivating signs you out everywhere and stops API keys but keeps your data; log in again to reactivate. Deleting permanently removes your account and any organization where you are the only member, including its catalog, inventory, orders and audit trail. Both need your password." },
  { id: "plans", category: "Billing", title: "Plans and limits", body: "Free, Growth and Scale differ in how many active products, monthly orders, staff seats and API keys an organization can have. Billing here is simulated: no card is charged and no money moves." },
  { id: "cancel", category: "Billing", title: "Cancel or change your plan", body: "Open Billing. Upgrades apply immediately. Cancelling keeps the plan until the end of the period, then moves the organization to Free. You can resume before then." },
];

export function searchArticles(query: string): HelpArticle[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return HELP_ARTICLES;
  return HELP_ARTICLES.filter((a) => {
    const text = `${a.title} ${a.category} ${a.body}`.toLowerCase();
    return terms.every((t) => text.includes(t));
  });
}
