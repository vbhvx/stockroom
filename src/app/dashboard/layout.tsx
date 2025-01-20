import { redirect } from "next/navigation";
import { requireUserOrLogin } from "@/server/auth/current";
import DashboardShell from "@/components/dashboard/DashboardShell";

export const dynamic = "force-dynamic";

/**
 * Gate for every signed-in page: logged out goes to login (and comes back), and unfinished onboarding
 * sends every page to /onboarding.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireUserOrLogin();
  if (!user.onboardedAt) redirect("/onboarding");
  return <DashboardShell>{children}</DashboardShell>;
}
