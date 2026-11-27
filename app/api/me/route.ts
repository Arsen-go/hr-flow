import { requireMembership } from "@/server/services/access.service";
import { handleRoute, json } from "@/server/http";

export async function GET() {
  return handleRoute(async () => {
    const member = await requireMembership();
    return json({ user: member.user, company: { id: member.company.id, name: member.company.name }, role: member.role });
  });
}
