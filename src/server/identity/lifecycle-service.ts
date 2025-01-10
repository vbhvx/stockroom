import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db/client";
import { users, staffMemberships, organizations, orders } from "@/db/schema";
import { AppError } from "../errors/app-error";
import { confirmIdentity, revokeAllSessions } from "./identity-service";
import { recordActivity } from "./events";

/** Password confirmed. Signs out everywhere and stops API keys (they check status); all data is kept. */
export async function deactivateAccount(userId: string, password: string) {
  await confirmIdentity(userId, password);
  await db.update(users).set({ status: "deactivated", deactivatedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, userId));
  await revokeAllSessions(userId);
  await recordActivity(userId, "account.deactivated");
}

/**
 * Password confirmed. Permanently removes the user, their sessions, keys, notifications and memberships.
 * An organization where the user is the only member is deleted with everything in it (catalog, inventory,
 * orders, audit trail). An owner who still has other staff must hand ownership over first.
 */
export async function deleteAccount(userId: string, password: string) {
  await confirmIdentity(userId, password);
  const mine = await db.select().from(staffMemberships).where(and(eq(staffMemberships.userId, userId), eq(staffMemberships.status, "active")));

  const soleOrgs: string[] = [];
  for (const m of mine) {
    const others = await db
      .select({ id: staffMemberships.id, role: staffMemberships.role, status: staffMemberships.status })
      .from(staffMemberships)
      .where(and(eq(staffMemberships.organizationId, m.organizationId), ne(staffMemberships.userId, userId)));
    if (others.length === 0) {
      soleOrgs.push(m.organizationId);
    } else if (m.role === "owner" && !others.some((o) => o.role === "owner" && o.status === "active")) {
      throw new AppError(
        "You are the only owner of an organization that has other staff. Make someone else an owner or remove them first.",
        409,
        "OWNER_HAS_STAFF"
      );
    }
  }

  await db.transaction(async (tx) => {
    for (const organizationId of soleOrgs) {
      // Orders first: order lines restrict deletion of the variants they point at.
      await tx.delete(orders).where(eq(orders.organizationId, organizationId));
      await tx.delete(organizations).where(eq(organizations.id, organizationId));
    }
    await tx.delete(users).where(eq(users.id, userId));
  });
}
