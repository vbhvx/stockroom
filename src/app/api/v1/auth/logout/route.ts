import { NextRequest } from "next/server";
import { successResponse } from "@/server/errors/response-helper";
import { COOKIE_NAME, revokeSession, verifySessionToken } from "@/server/auth/session";
import { clearSessionCookie } from "@/server/auth/route-guard";

/** Ends the server-side session (so the old cookie stops working anywhere) and clears the cookie. */
export async function POST(req: NextRequest) {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  const payload = token ? await verifySessionToken(token) : null;
  await revokeSession(payload?.sid);
  return clearSessionCookie(successResponse({ message: "Logged out successfully" }));
}
