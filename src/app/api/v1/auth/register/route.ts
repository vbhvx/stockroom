import { z } from "zod";
import { NextResponse } from "next/server";
import { publicRoute, parseBody, emailField, setSessionCookie } from "@/server/auth/route-guard";
import { clientInfo } from "@/server/auth/session";
import { signUp } from "@/server/identity/identity-service";

const schema = z.object({
  name: z.string().trim().max(120).optional(),
  email: emailField,
  password: z.string().max(200),
  plan: z.string().optional(),
  timezone: z.string().max(50).optional(),
});

export const POST = publicRoute(async (req) => {
  const body = await parseBody(req, schema);
  const { user, organizationId, token } = await signUp(body, clientInfo(req));
  const res = NextResponse.json({ data: { token, user: { ...user, organizationId }, next: "/onboarding" } }, { status: 201 });
  return setSessionCookie(res, token);
});
