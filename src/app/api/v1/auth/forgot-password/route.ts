import { z } from "zod";
import { publicRoute, parseBody, emailField } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { clientInfo } from "@/server/auth/session";
import { requestPasswordReset } from "@/server/identity/identity-service";

/** Same answer whether or not the address has an account. */
export const POST = publicRoute(async (req) => {
  const { email } = await parseBody(req, z.object({ email: emailField }));
  await requestPasswordReset(email, clientInfo(req));
  return successResponse({ message: "If that email has an account, a reset link is on its way." });
});
