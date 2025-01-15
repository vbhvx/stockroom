import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { listSessions, revokeAllSessions } from "@/server/identity/identity-service";

export const GET = withSession(async (_req, { auth }) => successResponse({ sessions: await listSessions(auth.userId, auth.sid) }));

/** Sign out every other device. */
export const DELETE = withSession(async (_req, { auth }) => {
  await revokeAllSessions(auth.userId, auth.sid);
  return successResponse({ revoked: true });
});
