import { z } from "zod";
import { publicRoute, parseBody, clearSessionCookie } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { clientInfo } from "@/server/auth/session";
import { resetPassword } from "@/server/identity/identity-service";

export const POST = publicRoute(async (req) => {
  const { token, password } = await parseBody(req, z.object({ token: z.string().min(1).max(200), password: z.string().max(200) }));
  await resetPassword(token, password, clientInfo(req));
  return clearSessionCookie(successResponse({ reset: true }));
});
