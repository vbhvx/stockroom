import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { setEmailOtp } from "@/server/identity/mfa-service";

/** Turn emailed codes on (needs a verified email) or off (needs the password). */
export const PUT = withSession(async (req, { auth }) => {
  const { enabled, password } = await parseBody(req, z.object({ enabled: z.boolean(), password: z.string().max(200).optional() }));
  await setEmailOtp(auth.userId, enabled, password);
  return successResponse({ enabled });
});
