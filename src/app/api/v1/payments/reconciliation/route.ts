import { withAuth } from "@/server/auth/route-guard";
import { PaymentService } from "@/server/services/payment-service";
import { successResponse } from "@/server/errors/response-helper";

export const POST = withAuth(async (_req, { auth }) => {
  const result = await PaymentService.reconcilePayments(auth.organizationId);
  return successResponse(result);
}, "canViewOrder");

