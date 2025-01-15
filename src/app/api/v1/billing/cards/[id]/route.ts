import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { removeCard, setDefaultCard } from "@/server/billing/billing-service";

export const PATCH = withSession(async (_req, { auth, params }) => {
  await setDefaultCard(auth.organizationId, String(params.id));
  return successResponse({ default: true });
}, "canManageStaff");

export const DELETE = withSession(async (_req, { auth, params }) => {
  await removeCard(auth.organizationId, String(params.id));
  return successResponse({ removed: true });
}, "canManageStaff");
