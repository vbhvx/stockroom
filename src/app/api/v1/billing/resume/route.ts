import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { resumeSubscription } from "@/server/billing/billing-service";

export const POST = withSession(async (_req, { auth }) => {
  await resumeSubscription(auth.organizationId, auth.userId);
  return successResponse({ resumed: true });
}, "canManageStaff");
