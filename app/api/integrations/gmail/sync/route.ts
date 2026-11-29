import { checkOrigin, handleRoute, json, HttpError } from "@/server/http";
import { db } from "@/server/db";
import { enqueueGmailSync } from "@/server/queues/gmail.queue";
import { requireMembership } from "@/server/services/access.service";

export async function POST(request: Request) {
  return handleRoute(async () => {
    checkOrigin(request);
    const member = await requireMembership();
    const connection = await db().gmailConnection.findFirst({ where: { companyId: member.companyId, status: "CONNECTED" }, orderBy: { createdAt: "asc" }, select: { id: true } });
    if (!connection) throw new HttpError(409, "Connect or reconnect a Gmail account first");
    await enqueueGmailSync(connection.id);
    return json({ queued: true }, 202);
  });
}
