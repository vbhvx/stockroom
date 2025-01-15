import { NextRequest, NextResponse } from "next/server";
import { safeNext, setSessionCookie, setMfaCookie } from "@/server/auth/route-guard";
import { clientInfo, createMfaToken } from "@/server/auth/session";
import { appUrl } from "@/server/mail/mailer";
import { isProvider, loginWithOAuth, providerConfigured } from "@/server/identity/oauth-service";
import { safeEqual } from "@/server/security/crypto";

export async function GET(req: NextRequest, { params }: { params: { provider: string } }) {
  const fail = (code: string) => NextResponse.redirect(`${appUrl()}/login?error=${code}`);
  if (!isProvider(params.provider) || !providerConfigured(params.provider)) return fail("oauth_unavailable");

  const state = req.nextUrl.searchParams.get("state");
  const code = req.nextUrl.searchParams.get("code");
  const expected = req.cookies.get("stockroom_oauth_state")?.value;
  if (!state || !code || !expected || !safeEqual(state, expected)) return fail("oauth_state");
  const next = safeNext(req.cookies.get("stockroom_oauth_next")?.value) ?? "/dashboard";

  try {
    const result = await loginWithOAuth(params.provider, code, clientInfo(req));
    if (result.kind === "mfa") {
      const res = NextResponse.redirect(`${appUrl()}/verify-otp?next=${encodeURIComponent(next)}`);
      setMfaCookie(res, await createMfaToken(result.userId));
      return res;
    }
    const res = NextResponse.redirect(`${appUrl()}${next}`);
    return setSessionCookie(res, result.token);
  } catch {
    return fail("oauth_failed");
  }
}
