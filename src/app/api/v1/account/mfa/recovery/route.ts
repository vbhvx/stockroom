import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { regenerateRecoveryCodes } from "@/server/identity/mfa-service";

export const POST = withSession(async (req, { auth }) => {
  const { password } = await parseBody(req, z.object({ password: z.string().max(200) }));
  return successResponse({ recoveryCodes: await regenerateRecoveryCodes(auth.userId, password) });
});
