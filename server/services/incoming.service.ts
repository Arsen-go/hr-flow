import "server-only";
import { z } from "zod";
import { db } from "@/server/db";
import { AccessError, requireMembership, requireRole } from "@/server/services/access.service";
import { HttpError } from "@/server/http";
import { attachToProject } from "@/server/gmail/routing";
import { enqueueGmailSync } from "@/server/queues/gmail.queue";
import { retryResume } from "@/server/services/resume.service";

const statusSchema = z.enum(["PENDING", "PROCESSING", "AUTO_ASSIGNED", "NEEDS_REVIEW", "MANUALLY_ASSIGNED", "FAILED", "IGNORED"]);
const pageSize = 100;

export async function listIncomingAttachments(params: URLSearchParams) {
  const member = await requireMembership();
  const status = params.get("status");
  const projectId = params.get("projectId");
  const query = (params.get("q") ?? "").trim().slice(0, 120);
  const page = Math.max(0, Math.min(10000, Number.isSafeInteger(Number(params.get("page"))) ? Number(params.get("page")) : 0));
  const from = params.get("from");
  const to = params.get("to");
  const where = {
    companyId: member.companyId,
    ...(status && status !== "ALL" ? { assignmentStatus: statusSchema.parse(status) } : {}),
    ...(projectId && projectId !== "ALL" ? { projectId: z.uuid().parse(projectId) } : {}),
    ...(from || to ? { email: { receivedAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(`${to}T23:59:59.999Z`) } : {}) } } } : {}),
    ...(query ? { OR: [
      { originalFileName: { contains: query, mode: "insensitive" as const } },
      { email: { sender: { contains: query, mode: "insensitive" as const } } },
      { email: { subject: { contains: query, mode: "insensitive" as const } } },
      { resume: { candidate: { fullName: { contains: query, mode: "insensitive" as const } } } },
    ] } : {}),
  };
  const [items, total, totalFiltered, automaticallyAssigned, manuallyAssigned, failedProcessing, unassigned] = await Promise.all([
    db().incomingAttachment.findMany({ where, include: { email: { include: { connection: { select: { email: true } } } }, project: { select: { id: true, name: true } }, resume: { select: { id: true, processingStatus: true, processingError: true, candidate: { select: { fullName: true } } } } }, orderBy: { email: { receivedAt: "desc" } }, take: pageSize, skip: page * pageSize }),
    db().incomingAttachment.count({ where: { companyId: member.companyId } }),
    db().incomingAttachment.count({ where }),
    db().incomingAttachment.count({ where: { companyId: member.companyId, assignmentStatus: "AUTO_ASSIGNED" } }),
    db().incomingAttachment.count({ where: { companyId: member.companyId, assignmentStatus: "MANUALLY_ASSIGNED" } }),
    db().incomingAttachment.count({ where: { companyId: member.companyId, OR: [{ assignmentStatus: "FAILED" }, { resume: { processingStatus: "FAILED" } }] } }),
    db().incomingAttachment.count({ where: { companyId: member.companyId, assignmentStatus: { in: ["PENDING", "NEEDS_REVIEW"] } } }),
  ]);
  const [projects, allProjects] = await Promise.all([
    db().screeningProject.findMany({ where: { companyId: member.companyId, status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db().screeningProject.findMany({ where: { companyId: member.companyId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return { items, projects, allProjects, page, totalFiltered, hasMore: (page + 1) * pageSize < totalFiltered, stats: { total, automaticallyAssigned, unassigned, manuallyAssigned, failedProcessing } };
}

export async function getIncomingAttachment(id: string) {
  const member = await requireMembership();
  const item = await db().incomingAttachment.findFirst({ where: { id, companyId: member.companyId }, include: { email: { include: { connection: { select: { email: true } } } }, project: { select: { id: true, name: true } }, resume: { include: { candidate: { select: { fullName: true, email: true, phone: true } }, extraction: { select: { status: true, structuredData: true } } } } } });
  if (!item) throw new AccessError(404, "Incoming CV not found");
  return item;
}

export async function assignIncomingAttachment(id: string, input: unknown) {
  const member = await requireMembership();
  const { projectId } = z.object({ projectId: z.uuid() }).strict().parse(input);
  const item = await db().incomingAttachment.findFirst({ where: { id, companyId: member.companyId }, select: { assignmentStatus: true } });
  if (!item) throw new AccessError(404, "Incoming CV not found");
  if (item.assignmentStatus === "IGNORED") throw new HttpError(409, "Restore this ignored CV before assigning it");
  return attachToProject({ attachmentId: id, companyId: member.companyId, projectId, method: "MANUAL", reason: "Manually assigned by a recruiter." });
}

export async function bulkAssignIncomingAttachments(input: unknown) {
  const member = await requireMembership();
  const data = z.object({ attachmentIds: z.array(z.uuid()).min(1).max(100), projectId: z.uuid() }).strict().parse(input);
  const uniqueIds = [...new Set(data.attachmentIds)];
  const items = await db().incomingAttachment.findMany({ where: { id: { in: uniqueIds }, companyId: member.companyId }, select: { id: true, assignmentStatus: true } });
  if (items.length !== uniqueIds.length) throw new AccessError(404, "One or more incoming CVs were not found");
  const results = await Promise.all(items.map(async item => {
    try {
      const result = await assignIncomingAttachment(item.id, { projectId: data.projectId });
      return { id: item.id, assigned: true, applicationId: result.applicationId };
    } catch { return { id: item.id, assigned: false }; }
  }));
  return { assigned: results.filter(item => item.assigned).length, failed: results.filter(item => !item.assigned).length, results };
}

export async function ignoreIncomingAttachment(id: string) {
  const member = await requireMembership();
  const item = await db().incomingAttachment.findFirst({ where: { id, companyId: member.companyId }, select: { id: true, applicationId: true } });
  if (!item) throw new AccessError(404, "Incoming CV not found");
  await db().$transaction(async tx => {
    await tx.incomingAttachment.update({ where: { id }, data: { assignmentStatus: "IGNORED", projectId: null, applicationId: null, routingMethod: "MANUAL", assignmentReason: "Ignored by a recruiter." } });
    if (item.applicationId) {
      const app = await tx.application.findFirst({ where: { id: item.applicationId, companyId: member.companyId }, select: { source: true } });
      const references = await tx.incomingAttachment.count({ where: { applicationId: item.applicationId } });
      if (app?.source === "GMAIL" && references === 0) await tx.application.delete({ where: { id: item.applicationId } });
    }
  });
  return { ignored: true };
}

export async function retryIncomingAttachment(id: string) {
  const member = await requireMembership();
  const item = await db().incomingAttachment.findFirst({ where: { id, companyId: member.companyId }, include: { email: { select: { connectionId: true } }, resume: { select: { id: true, processingStatus: true } } } });
  if (!item) throw new AccessError(404, "Incoming CV not found");
  if (item.assignmentStatus === "IGNORED") throw new HttpError(409, "Restore this ignored CV before retrying");
  if (item.resume?.processingStatus === "FAILED") return retryResume(item.resume.id);
  if (!item.resume) {
    await db().incomingAttachment.update({ where: { id }, data: { assignmentStatus: "PENDING", processingError: null } });
  }
  await enqueueGmailSync(item.email.connectionId);
  return { queued: true };
}

export async function updateRoutingRules(input: unknown) {
  const member = await requireMembership();
  requireRole(member.role, ["OWNER", "ADMIN"]);
  const data = z.object({ rules: z.array(z.object({ projectId: z.uuid(), labelId: z.string().min(1).max(255), labelName: z.string().min(1).max(255) }).strict()).max(200) }).strict().parse(input);
  const connection = await db().gmailConnection.findFirst({ where: { companyId: member.companyId, status: "CONNECTED" }, orderBy: { createdAt: "asc" } });
  if (!connection) throw new HttpError(409, "Connect a Gmail account before configuring routing rules");
  const projectIds = [...new Set(data.rules.map(item => item.projectId))];
  const projects = await db().screeningProject.findMany({ where: { id: { in: projectIds }, companyId: member.companyId, status: "ACTIVE" }, select: { id: true } });
  if (projects.length !== projectIds.length) throw new HttpError(400, "Routing rules can only target active projects in your company");
  await db().$transaction(async tx => {
    await tx.projectRoutingRule.deleteMany({ where: { companyId: member.companyId, connectionId: connection.id } });
    if (data.rules.length) await tx.projectRoutingRule.createMany({ data: data.rules.map(rule => ({ companyId: member.companyId, connectionId: connection.id, projectId: rule.projectId, labelId: rule.labelId, labelName: rule.labelName })) });
  });
  const pending = await db().incomingAttachment.findMany({ where: { companyId: member.companyId, email: { connectionId: connection.id }, assignmentStatus: { in: ["PENDING", "NEEDS_REVIEW"] } }, select: { id: true, email: { select: { labelIds: true } } }, take: 500 });
  const { routeByLabels } = await import("@/server/gmail/routing");
  for (const item of pending) {
    const ids = Array.isArray(item.email.labelIds) ? item.email.labelIds.filter((value): value is string => typeof value === "string") : [];
    await routeByLabels(item.id, member.companyId, connection.id, ids);
  }
  return getRoutingRules();
}

export async function getRoutingRules() {
  const member = await requireMembership();
  const connection = await db().gmailConnection.findFirst({ where: { companyId: member.companyId }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!connection) return { rules: [] };
  return { rules: await db().projectRoutingRule.findMany({ where: { companyId: member.companyId, connectionId: connection.id }, select: { projectId: true, labelId: true, labelName: true } }) };
}

export async function updateGmailSettings(input: unknown) {
  const member = await requireMembership();
  requireRole(member.role, ["OWNER", "ADMIN"]);
  const data = z.object({ syncIntervalMinutes: z.number().int().min(1).max(60), initialSyncDays: z.number().int().min(1).max(365), autoAnalyzeIncoming: z.boolean() }).strict().parse(input);
  await db().$transaction([
    db().gmailConnection.updateMany({ where: { companyId: member.companyId, status: { not: "DISCONNECTED" } }, data: { syncIntervalMinutes: data.syncIntervalMinutes, initialSyncDays: data.initialSyncDays } }),
    db().company.update({ where: { id: member.companyId }, data: { autoAnalyzeIncoming: data.autoAnalyzeIncoming } }),
  ]);
  return data;
}

export async function getGmailSettings() {
  const member = await requireMembership();
  const [connection, company] = await Promise.all([
    db().gmailConnection.findFirst({ where: { companyId: member.companyId, status: { not: "DISCONNECTED" } }, orderBy: { createdAt: "asc" }, select: { syncIntervalMinutes: true, initialSyncDays: true } }),
    db().company.findUniqueOrThrow({ where: { id: member.companyId }, select: { autoAnalyzeIncoming: true } }),
  ]);
  const interval = Number(process.env.GMAIL_SYNC_INTERVAL_MINUTES ?? 5);
  const days = Number(process.env.GMAIL_INITIAL_SYNC_DAYS ?? 7);
  return { syncIntervalMinutes: connection?.syncIntervalMinutes ?? (Number.isSafeInteger(interval) && interval >= 1 && interval <= 60 ? interval : 5), initialSyncDays: connection?.initialSyncDays ?? (Number.isSafeInteger(days) && days >= 1 && days <= 365 ? days : 7), autoAnalyzeIncoming: company.autoAnalyzeIncoming };
}
