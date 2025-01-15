import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { getOnboarding, saveOnboardingStep, REGIONS, ENVIRONMENTS, THEMES, CHANNELS } from "@/server/account/account-service";

export const GET = withSession(async (_req, { auth }) => successResponse(await getOnboarding(auth)));

const schema = z.discriminatedUnion("step", [
  z.object({ step: z.literal(1), name: z.string().trim().min(1, "Enter your name").max(120), jobTitle: z.string().trim().max(120).optional(), organizationName: z.string().trim().max(120).optional() }),
  z.object({
    step: z.literal(2),
    theme: z.enum(THEMES),
    channels: z.array(z.enum(CHANNELS)).max(10),
    notifyLowStock: z.boolean(),
    notifyOrders: z.boolean(),
    notifyProduct: z.boolean(),
  }),
  z.object({
    step: z.literal(3),
    organizationName: z.string().trim().min(1, "Enter an organization name").max(120),
    region: z.enum(REGIONS),
    environment: z.enum(ENVIRONMENTS),
    storeName: z.string().trim().min(1, "Enter a store name").max(120),
    currency: z.string().trim().length(3, "Use a 3-letter currency code"),
    timezone: z.string().trim().min(1).max(50),
    warehouseName: z.string().trim().min(1, "Enter a warehouse name").max(120),
  }),
]);

export const PUT = withSession(async (req, { auth }) => successResponse(await saveOnboardingStep(auth, await parseBody(req, schema))));
