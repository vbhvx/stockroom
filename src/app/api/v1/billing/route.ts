import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { getBilling } from "@/server/billing/billing-service";
import { PLANS } from "@/server/billing/plans";
import { hasPermission } from "@/server/authorization/roles";

/** Simulated billing for the current organization. Any staff member can read; owners and admins change it. */
export const GET = withSession(async (_req, { auth }) =>
  successResponse({ ...(await getBilling(auth.organizationId, auth.userId)), plans: Object.values(PLANS), canManage: hasPermission(auth.role, "canManageStaff") })
);
