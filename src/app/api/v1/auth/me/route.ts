import { withSession } from "@/server/auth/route-guard";
import { successResponse } from "@/server/errors/response-helper";
import { ROLE_PERMISSIONS } from "@/server/authorization/roles";
import { db } from "@/db/client";
import { organizations, stores, users } from "@/db/schema";
import { eq } from "drizzle-orm";

export const GET = withSession(async (_req, { auth }) => {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, auth.organizationId)).limit(1);
  const [u] = await db.select().from(users).where(eq(users.id, auth.userId)).limit(1);

  const allStores = await db.select().from(stores).where(eq(stores.organizationId, auth.organizationId));

  const permissions = ROLE_PERMISSIONS[auth.role] || [];

  return successResponse({
    user: {
      id: auth.userId,
      email: auth.email,
      name: auth.name,
      role: auth.role,
      permissions,
      emailVerified: !!u?.emailVerifiedAt,
      onboarded: !!u?.onboardedAt,
      organization: {
        id: auth.organizationId,
        name: org?.name || "Organization",
        slug: org?.slug || "",
        plan: org?.plan || "free",
      },
      currentStoreId: auth.storeId || allStores[0]?.id || null,
      stores: allStores,
    },
  });
});
