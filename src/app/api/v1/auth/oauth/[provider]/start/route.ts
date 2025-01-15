import { NextRequest, NextResponse } from "next/server";
import { safeNext } from "@/server/auth/route-guard";
import { appUrl } from "@/server/mail/mailer";
import { authorizeUrl, isProvider, newState, providerConfigured } from "@/server/identity/oauth-service";

export async function GET(req: NextRequest, { params }: { params: { provider: string } }) {
  if (!isProvider(params.provider) || !providerConfigured(params.provider)) {
    return NextResponse.redirect(`${appUrl()}/login?error=oauth_unavailable`);
  }
  const state = newState();
  const next = safeNext(req.nextUrl.searchParams.get("next")) ?? "/dashboard";
  const res = NextResponse.redirect(authorizeUrl(params.provider, state));
  const opts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/api/v1/auth/oauth", maxAge: 600 };
  res.cookies.set({ ...opts, name: "stockroom_oauth_state", value: state });
  res.cookies.set({ ...opts, name: "stockroom_oauth_next", value: next });
  return res;
}
