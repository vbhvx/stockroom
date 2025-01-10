import { NextRequest, NextResponse } from "next/server";
import { z, ZodType } from "zod";
import {
  getAuthContextFromHeaders,
  SessionPayload,
  sessionCookieOptions,
  mfaCookieOptions,
  MFA_COOKIE_NAME,
  COOKIE_NAME,
} from "./session";
import { assertPermission, Permission } from "../authorization/roles";
import { errorResponse } from "../errors/response-helper";
import { AppError, ForbiddenError, ValidationError } from "../errors/app-error";

export type AuthenticatedHandler = (
  req: NextRequest,
  context: { auth: SessionPayload; params: Record<string, string | string[]> }
) => Promise<Response>;

/**
 * Route wrapper that ensures authentication, extracts verified tenant context,
 * and checks optional granular permission before invoking the handler.
 * Data endpoints accept the browser session or a `Bearer sk_...` API key.
 */
export function withAuth(handler: AuthenticatedHandler, requiredPermission?: Permission) {
  return wrap(handler, { allowApiKey: true }, requiredPermission);
}

/** Account, security and billing endpoints: the browser session only (API keys are refused). */
export function withSession(handler: AuthenticatedHandler, requiredPermission?: Permission) {
  return wrap(handler, { allowApiKey: false }, requiredPermission);
}

function wrap(handler: AuthenticatedHandler, opts: { allowApiKey: boolean }, requiredPermission?: Permission) {
  return async (req: NextRequest, routeProps: { params?: Record<string, string | string[]> } = {}) => {
    try {
      const auth = await getAuthContextFromHeaders(req.headers, opts);

      if (requiredPermission) {
        assertPermission(auth.role, requiredPermission);
      }

      const params = routeProps.params || {};
      return await handler(req, { auth, params });
    } catch (error) {
      // assertPermission throws a plain Error("Forbidden: ..."); answer it as a 403 rather than a 500.
      if (!(error instanceof AppError) && error instanceof Error && error.message.startsWith("Forbidden")) {
        return errorResponse(new ForbiddenError(error.message), req);
      }
      return errorResponse(error, req);
    }
  };
}

/** Wrapper for public endpoints (signup, login, recovery): only error handling. */
export function publicRoute(handler: (req: NextRequest, params: Record<string, string | string[]>) => Promise<Response>) {
  return async (req: NextRequest, routeProps: { params?: Record<string, string | string[]> } = {}) => {
    try {
      return await handler(req, routeProps.params || {});
    } catch (error) {
      return errorResponse(error, req);
    }
  };
}

export async function parseBody<T>(req: Request, schema: ZodType<T, any, any>): Promise<T> {
  let raw: unknown = {};
  try {
    raw = await req.json();
  } catch {
    /* an empty body fails validation below with a clear message */
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ValidationError(result.error.issues[0]?.message || "Invalid request", { issues: result.error.issues });
  }
  return result.data;
}

export const emailField = z.string().trim().toLowerCase().email("Enter a valid email address").max(255);

export function setSessionCookie(res: NextResponse, token: string) {
  res.cookies.set({ ...sessionCookieOptions(), value: token });
  res.cookies.set({ ...mfaCookieOptions(), value: "", maxAge: 0 });
  return res;
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set({ ...sessionCookieOptions(), name: COOKIE_NAME, value: "", maxAge: 0 });
  return res;
}

export function setMfaCookie(res: NextResponse, token: string) {
  res.cookies.set({ ...mfaCookieOptions(), value: token });
  return res;
}

export const mfaCookieOf = (req: NextRequest) => req.cookies.get(MFA_COOKIE_NAME)?.value;

/** Only same-site relative paths are allowed as a post-login destination. */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  return next;
}
