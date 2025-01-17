import { redirect } from "next/navigation";
import { getCurrentUser, homeFor } from "@/server/auth/current";

export const dynamic = "force-dynamic";

/** Signed-out visitors are served the static landing page by a rewrite; everyone else lands here. */
export default async function HomePage() {
  const current = await getCurrentUser();
  redirect(current ? homeFor(current.user) : "/landing/index.html");
}
