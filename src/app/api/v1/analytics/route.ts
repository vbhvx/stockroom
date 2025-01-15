import { withAuth } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { AnalyticsService, ANALYTICS_RANGES } from "@/server/services/analytics-service";

export const GET = withAuth(async (req, { auth }) => {
  const requested = Number(new URL(req.url).searchParams.get("days")) || 30;
  const days = (ANALYTICS_RANGES as readonly number[]).includes(requested) ? requested : 30;
  return successResponse(await AnalyticsService.getActivity(auth.organizationId, days));
}, "canViewOrder");
