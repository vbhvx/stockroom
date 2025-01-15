import { z } from "zod";
import { publicRoute, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { verifyEmail } from "@/server/identity/identity-service";
import { rateLimit } from "@/server/security/rate-limit";
import { clientInfo } from "@/server/auth/session";

export const POST = publicRoute(async (req) => {
  rateLimit("verify-ip", clientInfo(req).ip || "unknown", 30, 600);
  const { token } = await parseBody(req, z.object({ token: z.string().min(1).max(200) }));
  await verifyEmail(token);
  return successResponse({ verified: true });
});
