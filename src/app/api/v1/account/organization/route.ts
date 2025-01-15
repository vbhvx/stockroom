import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { updateOrganization, REGIONS, ENVIRONMENTS, getProfile } from "@/server/account/account-service";

const schema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  region: z.enum(REGIONS).optional(),
  environment: z.enum(ENVIRONMENTS).optional(),
});

export const PATCH = withSession(async (req, { auth }) => {
  await updateOrganization(auth, await parseBody(req, schema));
  return successResponse(await getProfile(auth));
});
