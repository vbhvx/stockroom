import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { getThread, reply, setStatus } from "@/server/support/support-service";

export const GET = withSession(async (_req, { auth, params }) => successResponse(await getThread(auth.userId, String(params.id))));

export const POST = withSession(async (req, { auth, params }) => {
  const { body } = await parseBody(req, z.object({ body: z.string().trim().min(1).max(4000) }));
  await reply(auth.userId, String(params.id), body);
  return successResponse({ ok: true }, 201);
});

export const PATCH = withSession(async (req, { auth, params }) => {
  const { status } = await parseBody(req, z.object({ status: z.enum(["open", "closed"]) }));
  await setStatus(auth.userId, String(params.id), status);
  return successResponse({ ok: true });
});
