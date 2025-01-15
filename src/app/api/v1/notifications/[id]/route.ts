import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { markRead } from "@/server/account/account-service";

export const POST = withSession(async (_req, { auth, params }) => {
  await markRead(auth.userId, String(params.id));
  return successResponse({ ok: true });
});
