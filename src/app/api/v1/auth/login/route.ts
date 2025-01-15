import { z } from "zod";
import { NextResponse } from "next/server";
import { publicRoute, parseBody, setSessionCookie, setMfaCookie, emailField } from "@/server/auth/route-guard";
import { clientInfo, createMfaToken } from "@/server/auth/session";
import { login } from "@/server/identity/identity-service";

const schema = z.object({
  email: emailField,
  password: z.string().min(1, "Email and password are required").max(200),
  organizationSlug: z.string().trim().max(64).optional(),
  reactivate: z.boolean().optional(),
});

export const POST = publicRoute(async (req) => {
  const body = await parseBody(req, schema);
  const result = await login(body, clientInfo(req));

  if (result.status === "deactivated") {
    return NextResponse.json({ data: { status: "deactivated" } });
  }
  if (result.status === "mfa") {
    const res = NextResponse.json({ data: { status: "mfa", methods: result.methods } });
    return setMfaCookie(res, await createMfaToken(result.userId, body.organizationSlug));
  }

  const { user, membership, token } = result;
  const res = NextResponse.json({
    data: {
      status: "ok",
      token,
      next: user.onboardedAt ? "/dashboard" : "/onboarding",
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: membership.role,
        organizationId: membership.organizationId,
        organizationName: membership.orgName,
        storeId: membership.storeId,
      },
    },
  });
  return setSessionCookie(res, token);
});
