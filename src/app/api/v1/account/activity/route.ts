import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { listActivity } from "@/server/account/account-service";

export const GET = withSession(async (_req, { auth }) => successResponse({ events: await listActivity(auth.userId) }));
