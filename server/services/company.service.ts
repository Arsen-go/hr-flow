import "server-only";
import { db } from "@/server/db";
import { companyUpdateSchema } from "@/lib/validations/company";
import { requireMembership, requireRole } from "@/server/services/access.service";

export async function getCompany() {
  const membership = await requireMembership();
  return { ...membership.company, role: membership.role };
}

export async function updateCompany(input: unknown) {
  const membership = await requireMembership();
  requireRole(membership.role, ["OWNER", "ADMIN"]);
  const data = companyUpdateSchema.parse(input);
  const company = await db().company.update({
    where: { id: membership.companyId },
    data: { ...data, website: data.website === "" ? null : data.website },
  });
  return { ...company, role: membership.role };
}
