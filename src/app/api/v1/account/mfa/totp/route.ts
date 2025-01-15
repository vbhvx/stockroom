import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { beginTotpSetup, confirmTotpSetup, disableTotp } from "@/server/identity/mfa-service";

/** Start authenticator setup: returns the setup key and an otpauth link. */
export const POST = withSession(async (_req, { auth }) => successResponse(await beginTotpSetup(auth.userId)));

/** Confirm with a code; returns the recovery codes once. */
export const PUT = withSession(async (req, { auth }) => {
  const { code } = await parseBody(req, z.object({ code: z.string().min(1).max(20) }));
  return successResponse({ recoveryCodes: await confirmTotpSetup(auth.userId, code) });
});

export const DELETE = withSession(async (req, { auth }) => {
  const { password } = await parseBody(req, z.object({ password: z.string().max(200) }));
  await disableTotp(auth.userId, password);
  return successResponse({ disabled: true });
});
