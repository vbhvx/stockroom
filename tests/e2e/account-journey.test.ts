import { describe, it, expect, afterAll } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db, pool } from "@/db/client";
import { users, organizations, orders, inventoryLocations, devEmails } from "@/db/schema";
import { json, makeRequest, setCookies } from "../helpers/api";
import { POST as register } from "@/app/api/v1/auth/register/route";
import { POST as verifyEmail } from "@/app/api/v1/auth/verify-email/route";
import { GET as me } from "@/app/api/v1/auth/me/route";
import { PUT as putOnboarding } from "@/app/api/v1/account/onboarding/route";
import { POST as finishOnboarding } from "@/app/api/v1/account/onboarding/finish/route";
import { GET as overview } from "@/app/api/v1/account/overview/route";
import { POST as createKey } from "@/app/api/v1/account/api-keys/route";
import { POST as createProduct } from "@/app/api/v1/products/route";
import { POST as createVariant } from "@/app/api/v1/products/[productId]/variants/route";
import { POST as receive } from "@/app/api/v1/inventory/receipts/route";
import { POST as createOrder } from "@/app/api/v1/orders/route";
import { GET as analytics } from "@/app/api/v1/analytics/route";

/** A brand-new customer's first session: sign up, onboard, verify, create a key, then run the product through it. */
describe("new account journey (e2e)", () => {
  let orgId = "";
  let userId = "";
  afterAll(async () => {
    if (orgId) {
      await db.delete(orders).where(eq(orders.organizationId, orgId));
      await db.delete(organizations).where(eq(organizations.id, orgId));
    }
    if (userId) await db.delete(users).where(eq(users.id, userId));
    await db.delete(devEmails).where(inArray(devEmails.toEmail, [`journey@stockroom.test`]));
    await pool.end();
  });

  it("signs up, onboards, verifies, creates a key and completes the launch checklist", async () => {
    const email = "journey@stockroom.test";
    await db.delete(users).where(eq(users.email, email));
    const reg = await register(makeRequest("/api/v1/auth/register", { body: { email, password: "correct horse battery", name: "Journey" } }));
    expect(reg.status).toBe(201);
    const regBody = await json(reg);
    orgId = regBody.data.user.organizationId;
    userId = regBody.data.user.id;
    const cookie = { stockroom_session: setCookies(reg).stockroom_session };

    // Onboarding steps 1-3, then finish.
    const put = (body: unknown) => putOnboarding(makeRequest("/api/v1/account/onboarding", { method: "PUT", body, cookies: cookie }));
    expect((await put({ step: 1, name: "Journey", jobTitle: "Founder", organizationName: "Journey Goods" })).status).toBe(200);
    expect((await put({ step: 2, theme: "dark", channels: ["storefront"], notifyLowStock: true, notifyOrders: true, notifyProduct: false })).status).toBe(200);
    expect((await put({ step: 3, organizationName: "Journey Goods", region: "us", environment: "production", storeName: "Journey Store", currency: "USD", timezone: "UTC", warehouseName: "Back room" })).status).toBe(200);
    expect((await finishOnboarding(makeRequest("/api/v1/account/onboarding/finish", { method: "POST", cookies: cookie }))).status).toBe(200);

    // Verify email from the dev outbox, then create an API key.
    const mails = await db.select().from(devEmails).where(eq(devEmails.toEmail, email));
    const token = new URL(mails.find((m) => m.subject.includes("Confirm"))!.link!).searchParams.get("token")!;
    expect((await verifyEmail(makeRequest("/api/v1/auth/verify-email", { body: { token } }))).status).toBe(200);
    const key = (await json(await createKey(makeRequest("/api/v1/account/api-keys", { body: { name: "journey" }, cookies: cookie })))).data.key as string;
    const bearer = { authorization: `Bearer ${key}` };

    // Product -> variant -> stock -> order, all through the API key.
    const storeId = (await json(await me(makeRequest("/api/v1/auth/me", { cookies: cookie })))).data.user.stores[0].id;
    const [loc] = await db.select().from(inventoryLocations).where(eq(inventoryLocations.organizationId, orgId));
    const product = await json(await createProduct(makeRequest("/api/v1/products", { body: { name: "Journey Tee", slug: "journey-tee", status: "active" }, headers: bearer })));
    const productId = product.data.id;
    const variant = await json(await createVariant(makeRequest(`/api/v1/products/${productId}/variants`, { body: { sku: "JOURNEY-TEE-M", unitOfMeasure: "unit", price: { storeId, currency: "USD", amountMinor: 2500 } }, headers: bearer }), { params: { productId } }));
    expect((await receive(makeRequest("/api/v1/inventory/receipts", { body: { locationId: loc.id, variantId: variant.data.id, quantity: 10 }, headers: bearer }))).status).toBe(201);
    const order = await createOrder(makeRequest("/api/v1/orders", { body: { storeId, locationId: loc.id, customerReference: "buyer@example.com", lines: [{ variantId: variant.data.id, quantity: 2 }] }, headers: bearer }));
    expect(order.status).toBe(201);

    // The checklist now shows everything done and usage reflects the work.
    const dash = (await json(await overview(makeRequest("/api/v1/account/overview", { cookies: cookie })))).data;
    expect(dash.checklist.every((i: any) => i.done)).toBe(true);
    expect(dash.usage).toMatchObject({ products: 1, orders: 1, apiKeys: 1, staff: 1 });
    expect((await json(await analytics(makeRequest("/api/v1/analytics?days=7", { cookies: cookie })))).data.ordersByStatus.length).toBeGreaterThan(0);
  });
});
