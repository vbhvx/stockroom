import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/server/auth/current";

export const dynamic = "force-dynamic";

/** Rule: a signed-in user who opens login, signup or password pages is sent on to the app. */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const current = await getCurrentUser();
  if (current) redirect(homeFor(current.user));
  return <>{children}</>;
}
