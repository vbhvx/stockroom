import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { cancelSubscription } from "@/server/billing/billing-service";

export const POST = withSession(async (_req, { auth }) => {
  await cancelSubscription(auth.organizationId, auth.userId);
  return successResponse({ cancelled: true });
}, "canManageStaff");
