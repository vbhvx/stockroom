import { successResponse } from "@/server/errors/response-helper";
import { enabledProviders } from "@/server/identity/oauth-service";

/** Which "Continue with" buttons the login and signup pages show. Empty unless credentials are configured. */
export async function GET() {
  return successResponse({ providers: enabledProviders() });
}
