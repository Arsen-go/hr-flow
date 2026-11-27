import "server-only";
import { auth } from "@/auth";
import { db } from "@/server/db";
import type { CompanyRole } from "@/generated/prisma/client";

export class AccessError extends Error {
  constructor(public status: 401 | 403 | 404, message: string) { super(message); }
}

export async function requireMembership() {
  const session = await auth();
  if (!session?.user?.id) throw new AccessError(401, "Sign in required");
  const membership = await db().companyMember.findFirst({
    where: { userId: session.user.id },
    include: { company: true, user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  });
  if (!membership) throw new AccessError(403, "Company membership required");
  return membership;
}

export function requireRole(role: CompanyRole, allowed: CompanyRole[]) {
  if (!allowed.includes(role)) throw new AccessError(403, "Insufficient permissions");
}
