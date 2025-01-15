import { z } from "zod";
import { withSession, parseBody, clearSessionCookie } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { deleteAccount } from "@/server/identity/lifecycle-service";

export const POST = withSession(async (req, { auth }) => {
  const { password } = await parseBody(req, z.object({ password: z.string().max(200) }));
  await deleteAccount(auth.userId, password);
  return clearSessionCookie(successResponse({ deleted: true }));
});
