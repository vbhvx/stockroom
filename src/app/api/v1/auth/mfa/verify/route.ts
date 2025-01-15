import { z } from "zod";
import { NextResponse } from "next/server";
import { publicRoute, parseBody, mfaCookieOf, setSessionCookie } from "@/server/auth/route-guard";
import { clientInfo, readMfaToken } from "@/server/auth/session";
import { UnauthorizedError } from "@/server/errors/app-error";
import { completeMfa } from "@/server/identity/mfa-service";

const schema = z.object({ method: z.enum(["totp", "email", "recovery"]), code: z.string().min(1).max(64) });

export const POST = publicRoute(async (req) => {
  const pending = await readMfaToken(mfaCookieOf(req));
  if (!pending) throw new UnauthorizedError("Your sign-in expired. Log in again.");
  const { method, code } = await parseBody(req, schema);
  const result = await completeMfa(pending.userId, method, code, clientInfo(req), pending.organizationSlug);
  if (result.status !== "ok") throw new UnauthorizedError("Could not sign in.");
  const res = NextResponse.json({ data: { status: "ok", token: result.token, next: result.user.onboardedAt ? "/dashboard" : "/onboarding" } });
  return setSessionCookie(res, result.token);
});
