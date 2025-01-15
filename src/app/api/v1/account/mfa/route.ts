import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { mfaStatus } from "@/server/identity/mfa-service";

export const GET = withSession(async (_req, { auth }) => successResponse(await mfaStatus(auth.userId)));
