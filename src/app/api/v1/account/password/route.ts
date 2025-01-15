import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { clientInfo } from "@/server/auth/session";
import { changePassword } from "@/server/identity/identity-service";

export const POST = withSession(async (req, { auth }) => {
  const { currentPassword, newPassword } = await parseBody(req, z.object({ currentPassword: z.string().max(200), newPassword: z.string().max(200) }));
  await changePassword(auth.userId, currentPassword, newPassword, auth.sid, clientInfo(req));
  return successResponse({ changed: true });
});
