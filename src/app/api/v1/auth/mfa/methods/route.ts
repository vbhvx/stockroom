import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { publicRoute, mfaCookieOf } from "@/server/auth/route-guard";
import { readMfaToken } from "@/server/auth/session";
import { successResponse } from "@/server/errors/response-helper";
import { UnauthorizedError } from "@/server/errors/app-error";

/** Which second factors the pending login can use. Needs the short-lived cookie from the password step. */
export const GET = publicRoute(async (req: NextRequest) => {
  const pending = await readMfaToken(mfaCookieOf(req));
  if (!pending) throw new UnauthorizedError("Your sign-in expired. Log in again.");
  const [u] = await db.select().from(users).where(eq(users.id, pending.userId)).limit(1);
  if (!u) throw new UnauthorizedError("Your sign-in expired. Log in again.");
  const methods: string[] = [];
  if (u.totpEnabledAt) methods.push("totp");
  if (u.emailOtpEnabled && u.emailVerifiedAt) methods.push("email");
  methods.push("recovery");
  return successResponse({ methods });
});
