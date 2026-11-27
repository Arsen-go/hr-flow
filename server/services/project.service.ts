import "server-only";
import { db } from "@/server/db";
import { projectUpdateSchema, screeningProjectSchema } from "@/lib/validations/project";
import { AccessError, requireMembership } from "@/server/services/access.service";
import { requirementsForProject } from "@/server/ai/analysis-data";

export async function listProjects(status?: "ACTIVE" | "ARCHIVED") {
  const membership = await requireMembership();
  return db().screeningProject.findMany({ where: { companyId: membership.companyId, ...(status ? { status } : {}) }, include: { _count: { select: { applications: true } } }, orderBy: { updatedAt: "desc" } });
}

export async function getProject(id: string) {
  const membership = await requireMembership();
  const project = await db().screeningProject.findFirst({ where: { id, companyId: membership.companyId } });
  if (!project) throw new AccessError(404, "Project not found");
  return project;
}

export async function createProject(input: unknown) {
  const membership = await requireMembership();
  const data = screeningProjectSchema.parse(input);
  return db().screeningProject.create({ data: { ...data, companyId: membership.companyId, createdById: membership.userId } });
}

export async function updateProject(id: string, input: unknown) {
  const membership = await requireMembership();
  const data = projectUpdateSchema.parse(input);
  return db().$transaction(async tx => {
    const previous = await tx.screeningProject.findFirst({ where: { id, companyId: membership.companyId } });
    if (!previous) throw new AccessError(404, "Project not found");
    const updated = await tx.screeningProject.update({ where: { id }, data });
    if (requirementsForProject(previous).hash !== requirementsForProject(updated).hash) {
      await tx.applicationAnalysis.updateMany({ where: { companyId: membership.companyId, application: { screeningProjectId: id } }, data: { status: "OUTDATED" } });
    }
    return updated;
  });
}

export async function projectStats() {
  const membership = await requireMembership();
  const [active, archived, cvs, processed, analyzed, pendingAnalysis, failedAnalysis] = await Promise.all([
    db().screeningProject.count({ where: { companyId: membership.companyId, status: "ACTIVE" } }),
    db().screeningProject.count({ where: { companyId: membership.companyId, status: "ARCHIVED" } }),
    db().application.count({ where: { companyId: membership.companyId } }),
    db().application.count({ where: { companyId: membership.companyId, resume: { processingStatus: "COMPLETED" } } }),
    db().applicationAnalysis.count({ where: { companyId: membership.companyId, status: "COMPLETED" } }),
    db().applicationAnalysis.count({ where: { companyId: membership.companyId, status: { in: ["PENDING", "PROCESSING"] } } }),
    db().applicationAnalysis.count({ where: { companyId: membership.companyId, status: "FAILED" } }),
  ]);
  return { active, archived, total: active + archived, cvs, processed, analyzed, pendingAnalysis, failedAnalysis };
}
