import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { queueApplicationAnalysisForCompany } from "@/server/services/analysis.service";
import { resolveLabelDestination } from "./sync.logic";

export async function attachToProject(input: { attachmentId: string; companyId: string; projectId: string; method: "GMAIL_LABEL" | "MANUAL"; reason: string; matchedLabelIds?: string[] }) {
  const result = await db().$transaction(async tx => {
    const attachment = await tx.incomingAttachment.findFirst({ where: { id: input.attachmentId, companyId: input.companyId }, include: { email: true, resume: true } });
    if (!attachment) throw new Error("Incoming CV not found");
    if (!attachment.resumeId) throw new Error("This attachment is not a valid processed CV");
    const project = await tx.screeningProject.findFirst({ where: { id: input.projectId, companyId: input.companyId, status: "ACTIVE" }, select: { id: true } });
    if (!project) throw new Error("Select an active screening project in your company");
    const previousApplicationId = attachment.applicationId;
    const application = await tx.application.upsert({
      where: { screeningProjectId_resumeId: { screeningProjectId: project.id, resumeId: attachment.resumeId } },
      create: { companyId: input.companyId, screeningProjectId: project.id, resumeId: attachment.resumeId, candidateId: attachment.resume?.candidateId ?? null, source: "GMAIL" },
      update: {},
    });
    const manuallyAssignedAt = input.method === "MANUAL" ? new Date() : null;
    await tx.incomingAttachment.update({ where: { id: attachment.id }, data: {
      projectId: project.id, applicationId: application.id,
      assignmentStatus: input.method === "MANUAL" ? "MANUALLY_ASSIGNED" : "AUTO_ASSIGNED",
      routingMethod: input.method, assignmentReason: input.reason,
      ...(input.matchedLabelIds ? { matchedLabelIds: input.matchedLabelIds as Prisma.InputJsonValue } : {}),
      manuallyAssignedAt,
    } });
    if (previousApplicationId && previousApplicationId !== application.id) {
      const old = await tx.application.findFirst({ where: { id: previousApplicationId, companyId: input.companyId }, select: { source: true } });
      const references = await tx.incomingAttachment.count({ where: { applicationId: previousApplicationId, id: { not: attachment.id } } });
      if (old?.source === "GMAIL" && references === 0) await tx.application.delete({ where: { id: previousApplicationId } });
    }
    return { applicationId: application.id, resumeId: attachment.resumeId };
  });
  const auto = await db().company.findUnique({ where: { id: input.companyId }, select: { autoAnalyzeIncoming: true } });
  if (auto?.autoAnalyzeIncoming) await queueApplicationAnalysisForCompany(result.applicationId, input.companyId).catch(() => {});
  return result;
}

export async function routeByLabels(attachmentId: string, companyId: string, connectionId: string, labelIds: string[]) {
  const rules = await db().projectRoutingRule.findMany({ where: { companyId, connectionId, enabled: true, labelId: { in: labelIds }, project: { status: "ACTIVE" } }, select: { projectId: true, labelId: true, labelName: true, project: { select: { name: true } } } });
  const decision = resolveLabelDestination(labelIds, rules.map(rule => ({ labelId: rule.labelId, labelName: rule.labelName, projectId: rule.projectId, projectName: rule.project.name })));
  if (decision.kind === "AUTO" && decision.projectId) {
    const rule = rules.find(item => item.projectId === decision.projectId)!;
    try { await attachToProject({ attachmentId, companyId, projectId: rule.projectId, method: "GMAIL_LABEL", reason: `Automatically assigned by Gmail label “${rule.labelName}”.`, matchedLabelIds: decision.matchedLabelIds }); }
    catch { await db().incomingAttachment.updateMany({ where: { id: attachmentId, companyId, assignmentStatus: "PENDING" }, data: { assignmentStatus: "NEEDS_REVIEW", routingMethod: "GMAIL_LABEL", assignmentReason: "A label matched a project that is no longer available. Review the destination." } }); }
  } else if (decision.kind === "CONFLICT") {
    await db().incomingAttachment.updateMany({ where: { id: attachmentId, companyId, assignmentStatus: "PENDING" }, data: { assignmentStatus: "NEEDS_REVIEW", routingMethod: "GMAIL_LABEL", assignmentReason: `Conflicting Gmail labels match multiple projects: ${decision.projectNames.join(", ")}.`, matchedLabelIds: decision.matchedLabelIds } });
  } else {
    await db().incomingAttachment.updateMany({ where: { id: attachmentId, companyId, assignmentStatus: "PENDING" }, data: { routingMethod: "NONE", assignmentReason: "No active Gmail label routing rule matched this message." } });
  }
}
