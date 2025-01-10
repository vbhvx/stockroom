import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { users } from "@/db/schema";
import { COOKIE_NAME, SessionPayload, resolveSessionToken } from "./session";

export const currentPath = () => headers().get("x-pathname") || "/dashboard";

/** The signed-in session (server components and layouts only), or null. Checks the server-side row too. */
export async function getSessionContext(): Promise<SessionPayload | null> {
  try {
    const token = cookies().get(COOKIE_NAME)?.value;
    return token ? await resolveSessionToken(token) : null;
  } catch {
    return null;
  }
}

export async function getCurrentUser() {
  const session = await getSessionContext();
  if (!session) return null;
  const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  return user ? { user, session } : null;
}

/** Destination after login when no `next` was given. Unfinished onboarding always wins. */
export const homeFor = (user: { onboardedAt: Date | null }) => (user.onboardedAt ? "/dashboard" : "/onboarding");

/** Rule: logged-out visitors go to login and are returned to the page they asked for. */
export async function requireUserOrLogin() {
  const current = await getCurrentUser();
  if (!current) redirect(`/login?next=${encodeURIComponent(currentPath())}`);
  return current;
}
