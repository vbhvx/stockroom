import { publicRoute, mfaCookieOf } from "@/server/auth/route-guard";
import { readMfaToken } from "@/server/auth/session";
import { successResponse } from "@/server/errors/response-helper";
import { UnauthorizedError } from "@/server/errors/app-error";
import { sendEmailOtp } from "@/server/identity/mfa-service";

export const POST = publicRoute(async (req) => {
  const pending = await readMfaToken(mfaCookieOf(req));
  if (!pending) throw new UnauthorizedError("Your sign-in expired. Log in again.");
  await sendEmailOtp(pending.userId);
  return successResponse({ sent: true });
});
