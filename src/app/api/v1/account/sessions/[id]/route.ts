import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { revokeUserSession } from "@/server/identity/identity-service";

export const DELETE = withSession(async (_req, { auth, params }) => {
  await revokeUserSession(auth.userId, String(params.id));
  return successResponse({ revoked: true });
});
