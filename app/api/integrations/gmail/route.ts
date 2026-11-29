import { checkOrigin, handleRoute, json, readJson } from "@/server/http";
import { db } from "@/server/db";
import { AccessError, requireMembership, requireRole } from "@/server/services/access.service";
import { revokeConnection } from "@/server/gmail/oauth";
import { z } from "zod";

export async function GET() {
  return handleRoute(async () => {
    const member = await requireMembership();
    const connections = await db().gmailConnection.findMany({ where: { companyId: member.companyId, status: { not: "DISCONNECTED" } }, select: { id: true, email: true, status: true, syncStatus: true, syncError: true, lastSyncAttemptAt: true, lastSuccessfulSyncAt: true, syncIntervalMinutes: true, initialSyncDays: true }, orderBy: { createdAt: "asc" } });
    return json({ connections, canManage: member.role === "OWNER" || member.role === "ADMIN" });
  });
}

export async function DELETE(request: Request) {
  return handleRoute(async () => {
    checkOrigin(request);
    const member = await requireMembership();
    requireRole(member.role, ["OWNER", "ADMIN"]);
    const { connectionId } = z.object({ connectionId: z.uuid() }).strict().parse(await readJson(request));
    const connection = await db().gmailConnection.findFirst({ where: { id: connectionId, companyId: member.companyId } });
    if (!connection) throw new AccessError(404, "Gmail connection not found");
    await revokeConnection(connection.id);
    return json({ disconnected: true });
  });
}
