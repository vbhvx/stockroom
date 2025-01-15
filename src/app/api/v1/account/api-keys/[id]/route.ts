import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { hasPermission } from "@/server/authorization/roles";
import { revokeApiKey } from "@/server/identity/apikey-service";

export const DELETE = withSession(async (_req, { auth, params }) => {
  await revokeApiKey(auth.organizationId, auth.userId, String(params.id), hasPermission(auth.role, "canManageStaff"));
  return successResponse({ revoked: true });
});
