import { z } from "zod";
import { withSession, parseBody } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { addCard } from "@/server/billing/billing-service";

const schema = z.object({ number: z.string().min(12).max(30), expMonth: z.number().int(), expYear: z.number().int() });

/** Simulated: the number is checked (Luhn) and discarded; only brand, last four and expiry are kept. */
export const POST = withSession(async (req, { auth }) => {
  const card = await addCard(auth.organizationId, await parseBody(req, schema));
  return successResponse(card, 201);
}, "canManageStaff");
