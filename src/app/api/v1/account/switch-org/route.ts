import { z } from "zod";
import { NextResponse } from "next/server";
import { withSession, parseBody, setSessionCookie } from "@/server/auth/route-guard";
import { clientInfo, createSession, revokeSession } from "@/server/auth/session";
import { listMemberships } from "@/server/identity/identity-service";
import { AppError } from "@/server/errors/app-error";

/** Moves the browser session to another organization the user belongs to (new session, old one revoked). */
export const POST = withSession(async (req, { auth }) => {
  const { organizationSlug } = await parseBody(req, z.object({ organizationSlug: z.string().trim().min(1).max(64) }));
  const [m] = await listMemberships(auth.userId, organizationSlug);
  if (!m) throw new AppError("You do not belong to that organization.", 403, "FORBIDDEN");
  const token = await createSession(
    { userId: auth.userId, email: auth.email, name: auth.name, organizationId: m.organizationId, storeId: m.storeId || undefined, role: m.role },
    clientInfo(req)
  );
  await revokeSession(auth.sid);
  return setSessionCookie(NextResponse.json({ data: { organizationId: m.organizationId, token } }), token);
});
