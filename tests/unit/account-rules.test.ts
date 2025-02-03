import { describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { PLANS, isPlanKey, planOf, withinLimit } from "@/server/billing/plans";
import { passwordProblem } from "@/server/auth/password-policy";
import { decrypt, encrypt, hashToken, randomToken } from "@/server/security/crypto";
import { rateLimit, resetRateLimits } from "@/server/security/rate-limit";
import { RateLimitError } from "@/server/errors/app-error";
import { base32Decode, base32Encode, totpAt, verifyTotp } from "@/server/security/totp";
import { detectBrand, luhnValid } from "@/server/billing/billing-service";
import { searchArticles } from "@/server/support/help-articles";
import { safeNext } from "@/server/auth/route-guard";
import { middleware } from "@/middleware";

describe("plans", () => {
  it("has Free plus two paid tiers with rising usage limits", () => {
    expect(Object.keys(PLANS)).toEqual(["free", "growth", "scale"]);
    expect(PLANS.free.priceCents).toBe(0);
    expect(PLANS.growth.priceCents).toBeGreaterThan(0);
    expect(PLANS.scale.priceCents).toBeGreaterThan(PLANS.growth.priceCents);
    expect(PLANS.growth.limits.products!).toBeGreaterThan(PLANS.free.limits.products!);
    expect(PLANS.scale.limits.products).toBeNull();
  });
  it("differs by limits only, not by feature set", () => {
    const featureNames = (k: keyof typeof PLANS) => PLANS[k].features.filter((f) => /audit/i.test(f));
    expect(featureNames("free")).toEqual(featureNames("scale"));
  });
  it("enforces limits and treats null as unlimited", () => {
    expect(withinLimit("free", "products", 24)).toBe(true);
    expect(withinLimit("free", "products", 25)).toBe(false);
    expect(withinLimit("scale", "orders", 1_000_000)).toBe(true);
  });
  it("falls back to Free for unknown plan keys", () => {
    expect(isPlanKey("gold")).toBe(false);
    expect(planOf("gold").key).toBe("free");
  });
});

describe("password policy", () => {
  it("requires 8+ characters and rejects common or email-equal passwords", () => {
    expect(passwordProblem("short")).toMatch(/8 characters/);
    expect(passwordProblem("password1")).toMatch(/common/);
    expect(passwordProblem("someone@example.com", "someone@example.com")).toMatch(/email/);
    expect(passwordProblem("a long enough one")).toBeNull();
  });
});

describe("crypto", () => {
  it("hashes tokens deterministically without exposing them", () => {
    const t = randomToken();
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toContain(t);
    expect(hashToken(t)).not.toBe(hashToken(`${t}x`));
  });
  it("encrypts and decrypts, and rejects tampering", () => {
    const sealed = encrypt("JBSWY3DPEHPK3PXP");
    expect(sealed).not.toContain("JBSWY3DP");
    expect(decrypt(sealed)).toBe("JBSWY3DPEHPK3PXP");
    expect(() => decrypt(sealed.slice(0, -2) + "AA")).toThrow();
  });
});

describe("rate limiting", () => {
  beforeEach(() => resetRateLimits());
  it("blocks after the limit within a window and keys are independent", () => {
    for (let i = 0; i < 3; i++) rateLimit("t", "k", 3, 60);
    expect(() => rateLimit("t", "k", 3, 60)).toThrow(RateLimitError);
    expect(() => rateLimit("t", "other", 3, 60)).not.toThrow();
  });
});

describe("TOTP (RFC 6238)", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  it("matches the RFC test vectors (last six digits)", () => {
    expect(totpAt(secret, 59_000)).toBe("287082");
    expect(totpAt(secret, 1_111_111_109_000)).toBe("081804");
    expect(totpAt(secret, 1_234_567_890_000)).toBe("005924");
  });
  it("round-trips base32 and accepts one step of drift but not more", () => {
    expect(base32Decode(secret).toString()).toBe("12345678901234567890");
    const now = 1_700_000_000_000;
    expect(verifyTotp(secret, totpAt(secret, now), now)).not.toBeNull();
    expect(verifyTotp(secret, totpAt(secret, now - 30_000), now)).not.toBeNull();
    expect(verifyTotp(secret, totpAt(secret, now - 120_000), now)).toBeNull();
    expect(verifyTotp(secret, "abcdef", now)).toBeNull();
  });
});

describe("simulated billing helpers", () => {
  it("validates card numbers with Luhn and detects brands", () => {
    expect(luhnValid("4242424242424242")).toBe(true);
    expect(luhnValid("4242424242424241")).toBe(false);
    expect(detectBrand("4242424242424242")).toBe("Visa");
    expect(detectBrand("5555555555554444")).toBe("Mastercard");
  });
});

describe("help articles", () => {
  it("searches across title and body and returns everything for an empty query", () => {
    expect(searchArticles("").length).toBeGreaterThan(8);
    expect(searchArticles("recovery").some((a) => a.id === "recovery")).toBe(true);
    expect(searchArticles("zzzz-no-such-thing")).toHaveLength(0);
  });
});

describe("safeNext", () => {
  it("only allows same-site relative paths", () => {
    expect(safeNext("/dashboard/orders")).toBe("/dashboard/orders");
    expect(safeNext("https://evil.example")).toBeNull();
    expect(safeNext("//evil.example")).toBeNull();
    expect(safeNext("/\\evil")).toBeNull();
    expect(safeNext(null)).toBeNull();
  });
});

describe("middleware rules", () => {
  const req = (path: string, init: { method?: string; headers?: Record<string, string>; cookie?: string } = {}) => {
    const headers = new Headers(init.headers);
    if (init.cookie) headers.set("cookie", init.cookie);
    return new NextRequest(`http://localhost:3000${path}`, { method: init.method ?? "GET", headers });
  };

  it("sends a logged-out visitor on a protected page to login with a return path", () => {
    const res = middleware(req("/dashboard/orders?status=pending"));
    expect(res.status).toBe(307);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/login");
    expect(loc.searchParams.get("next")).toBe("/dashboard/orders?status=pending");
  });
  it("protects onboarding too, and lets public pages through", () => {
    expect(middleware(req("/onboarding")).headers.get("location")).toContain("/login");
    expect(middleware(req("/login")).headers.get("location")).toBeNull();
    expect(middleware(req("/pricing")).headers.get("location")).toBeNull();
  });
  it("lets a request with a session cookie reach the layout checks", () => {
    expect(middleware(req("/dashboard", { cookie: "stockroom_session=x" })).headers.get("location")).toBeNull();
  });
  it("refuses cross-origin state-changing API calls but not same-origin, GET or Bearer calls", async () => {
    const cross = middleware(req("/api/v1/account/password", { method: "POST", headers: { origin: "https://evil.example", host: "localhost:3000" } }));
    expect(cross.status).toBe(403);
    const same = middleware(req("/api/v1/account/password", { method: "POST", headers: { origin: "http://localhost:3000", host: "localhost:3000" } }));
    expect(same.status).toBe(200);
    expect(middleware(req("/api/v1/products", { method: "GET", headers: { origin: "https://evil.example", host: "localhost:3000" } })).status).toBe(200);
    expect(middleware(req("/api/v1/orders", { method: "POST", headers: { origin: "https://evil.example", host: "localhost:3000", authorization: "Bearer sk_abc" } })).status).toBe(200);
  });
});
