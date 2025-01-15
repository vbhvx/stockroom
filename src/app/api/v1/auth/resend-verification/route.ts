import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { resendVerification } from "@/server/identity/identity-service";

export const POST = withSession(async (_req, { auth }) => {
  await resendVerification(auth.userId);
  return successResponse({ sent: true });
});
