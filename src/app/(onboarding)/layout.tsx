import { redirect } from "next/navigation";
import { requireUserOrLogin } from "@/server/auth/current";

export const dynamic = "force-dynamic";

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireUserOrLogin();
  if (user.onboardedAt) redirect("/dashboard");
  return <>{children}</>;
}
