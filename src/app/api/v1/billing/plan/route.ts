import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { changePlan } from "@/server/billing/billing-service";

export const POST = withSession(async (req, { auth }) => {
  const { plan } = await parseBody(req, z.object({ plan: z.enum(["free", "growth", "scale"]) }));
  await changePlan(auth.organizationId, auth.userId, plan);
  return successResponse({ plan });
}, "canManageStaff");
