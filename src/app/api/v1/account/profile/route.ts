import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { getProfile, updateProfile, THEMES } from "@/server/account/account-service";

export const GET = withSession(async (_req, { auth }) => successResponse(await getProfile(auth)));

const schema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  jobTitle: z.string().trim().max(120).nullable().optional(),
  locale: z.string().trim().min(2).max(16).optional(),
  timezone: z.string().trim().min(1).max(50).optional(),
  theme: z.enum(THEMES).optional(),
  preferences: z
    .object({
      channels: z.array(z.string().max(30)).max(10).optional(),
      notifyLowStock: z.boolean().optional(),
      notifyOrders: z.boolean().optional(),
      notifyProduct: z.boolean().optional(),
    })
    .optional(),
});

export const PATCH = withSession(async (req, { auth }) => {
  await updateProfile(auth.userId, await parseBody(req, schema));
  return successResponse(await getProfile(auth));
});
