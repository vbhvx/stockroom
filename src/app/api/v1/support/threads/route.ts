import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { createThread, listThreads } from "@/server/support/support-service";

export const GET = withSession(async (_req, { auth }) => successResponse({ threads: await listThreads(auth.userId) }));

export const POST = withSession(async (req, { auth }) => {
  const { subject, body } = await parseBody(req, z.object({ subject: z.string().trim().min(3, "Add a short subject").max(140), body: z.string().trim().min(5, "Tell us a little more").max(4000) }));
  return successResponse({ id: await createThread(auth.userId, auth.organizationId, subject, body) }, 201);
});
