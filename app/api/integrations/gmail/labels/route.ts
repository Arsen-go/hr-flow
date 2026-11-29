import { handleRoute, json, HttpError } from "@/server/http";
import { db } from "@/server/db";
import { fetchGmailLabels } from "@/server/gmail/sync.service";
import { requireMembership } from "@/server/services/access.service";

export async function GET() {
  return handleRoute(async () => {
    const member = await requireMembership();
    const connection = await db().gmailConnection.findFirst({ where: { companyId: member.companyId, status: "CONNECTED" }, orderBy: { createdAt: "asc" }, select: { id: true } });
    if (!connection) throw new HttpError(409, "Connect a Gmail account first");
    return json({ labels: await fetchGmailLabels(connection.id) });
  });
}
