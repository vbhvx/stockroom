import { z } from "zod";
import { withSession, parseBody, clearSessionCookie } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { deactivateAccount } from "@/server/identity/lifecycle-service";

export const POST = withSession(async (req, { auth }) => {
  const { password } = await parseBody(req, z.object({ password: z.string().max(200) }));
  await deactivateAccount(auth.userId, password);
  return clearSessionCookie(successResponse({ deactivated: true }));
});
