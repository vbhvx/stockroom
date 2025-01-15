import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { hasPermission } from "@/server/authorization/roles";
import { createApiKey, listApiKeys } from "@/server/identity/apikey-service";

export const GET = withSession(async (_req, { auth }) =>
  successResponse({ keys: await listApiKeys(auth.organizationId, auth.userId, hasPermission(auth.role, "canManageStaff")) })
);

export const POST = withSession(async (req, { auth }) => {
  const { name } = await parseBody(req, z.object({ name: z.string().trim().min(1, "Give the key a name").max(80) }));
  return successResponse(await createApiKey(auth.organizationId, auth.userId, name), 201);
});
