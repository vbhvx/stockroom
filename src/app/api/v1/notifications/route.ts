import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { listNotifications, markAllRead } from "@/server/account/account-service";

export const GET = withSession(async (_req, { auth }) => successResponse({ notifications: await listNotifications(auth.userId) }));

/** Mark all as read. */
export const POST = withSession(async (_req, { auth }) => {
  await markAllRead(auth.userId);
  return successResponse({ ok: true });
});
