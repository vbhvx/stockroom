import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { finishOnboarding } from "@/server/account/account-service";

export const POST = withSession(async (_req, { auth }) => {
  await finishOnboarding(auth);
  return successResponse({ onboarded: true });
});
