import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { AccessError, requireMembership } from "@/server/services/access.service";
import { HttpError } from "@/server/http";
import { enqueueResume, replaceFailedJob } from "@/server/queues/cv.queue";
import { resumeStorage } from "@/server/storage/storage";
import { validateResumeFile } from "@/server/services/resume-validation.service";

function isUniqueConflict(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

async function requireProject(companyId: string, projectId: string) {
  const project = await db().screeningProject.findFirst({ where: { id: projectId, companyId } });
  if (!project) throw new AccessError(404, "Project not found");
  return project;
}

async function queueIfPending(resumeId: string, status: string) {
  if (status !== "PENDING") return false;
  try { await enqueueResume(resumeId); return true; }
  catch { return false; }
}

export async function uploadResume(projectId: string, originalFileName: string, bytes: Buffer) {
  const member = await requireMembership();
  const project = await requireProject(member.companyId, projectId);
  if (project.status !== "ACTIVE") throw new HttpError(409, "Restore this project before uploading CVs");
  const mimeType = await validateResumeFile(originalFileName, bytes);
  const fileHash = createHash("sha256").update(bytes).digest("hex");
  const key = { companyId_fileHash: { companyId: member.companyId, fileHash } };
  const existing = await db().resume.findUnique({ where: key });
  if (existing) {
    try {
      const application = await db().application.create({ data: { companyId: member.companyId, screeningProjectId: projectId, resumeId: existing.id, source: "MANUAL_UPLOAD" } });
      const queued = await queueIfPending(existing.id, existing.processingStatus);
      return { result: "uploaded" as const, applicationId: application.id, resumeId: existing.id, processingStatus: existing.processingStatus, queued };
    } catch (error) {
      if (isUniqueConflict(error)) return { result: "duplicate" as const, resumeId: existing.id };
      throw error;
    }
  }
  const storageKey = await resumeStorage.save(member.companyId, bytes);
  let keepFile = false;
  try {
    const { resume, application } = await db().$transaction(async tx => {
      const resume = await tx.resume.upsert({
        where: key,
        update: {},
        create: { companyId: member.companyId, originalFileName, storageKey, mimeType, fileSize: bytes.length, fileHash },
      });
      const application = await tx.application.create({ data: { companyId: member.companyId, screeningProjectId: projectId, resumeId: resume.id, source: "MANUAL_UPLOAD" } });
      return { resume, application };
    });
    keepFile = resume.storageKey === storageKey;
    const queued = await queueIfPending(resume.id, resume.processingStatus);
    return { result: "uploaded" as const, applicationId: application.id, resumeId: resume.id, processingStatus: resume.processingStatus, queued };
  } catch (error) {
    if (isUniqueConflict(error)) return { result: "duplicate" as const };
    throw error;
  } finally {
    if (!keepFile) await resumeStorage.remove(storageKey).catch(() => {});
  }
}

export async function listProjectApplications(projectId: string) {
  const member = await requireMembership();
  await requireProject(member.companyId, projectId);
  return db().application.findMany({
    where: { companyId: member.companyId, screeningProjectId: projectId },
    include: { candidate: { select: { id: true, fullName: true } }, analysis: { select: { status: true, errorMessage: true, provider: true, model: true } }, resume: { select: { id: true, originalFileName: true, fileSize: true, mimeType: true, processingStatus: true, processingError: true, processedAt: true, extraction: { select: { status: true, errorMessage: true, provider: true, model: true } } } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function getApplication(applicationId: string) {
  const member = await requireMembership();
  const application = await db().application.findFirst({
    where: { id: applicationId, companyId: member.companyId },
    include: { screeningProject: { select: { id: true, name: true, requiredQualifications: true, preferredQualifications: true } }, candidate: { select: { id: true, fullName: true, email: true, phone: true } }, analysis: true, resume: { select: { id: true, originalFileName: true, fileSize: true, mimeType: true, extractedText: true, processingStatus: true, processingError: true, processedAt: true, extraction: true } } },
  });
  if (!application) throw new AccessError(404, "Application not found");
  return application;
}

export async function listCompanyApplications() {
  const member = await requireMembership();
  return db().application.findMany({
    where: { companyId: member.companyId },
    include: { screeningProject: { select: { id: true, name: true } }, candidate: { select: { id: true, fullName: true } }, analysis: { select: { status: true, provider: true } }, resume: { select: { id: true, originalFileName: true, fileSize: true, processingStatus: true, processingError: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function deleteApplication(applicationId: string) {
  const member = await requireMembership();
  const deleted = await db().$transaction(async tx => {
    const application = await tx.application.findFirst({ where: { id: applicationId, companyId: member.companyId } });
    if (!application) throw new AccessError(404, "Application not found");
    await tx.$queryRaw`SELECT id FROM "Resume" WHERE id = ${application.resumeId}::uuid FOR UPDATE`;
    await tx.incomingAttachment.updateMany({ where: { applicationId: application.id, companyId: member.companyId }, data: { applicationId: null, assignmentReason: "Application was removed; the project assignment remains. Assign again to recreate the application." } });
    await tx.application.delete({ where: { id: application.id } });
    const references = await tx.application.count({ where: { resumeId: application.resumeId } });
    if (references > 0) return { fileRemoved: false, storageKey: null };
    const incomingReferences = await tx.incomingAttachment.count({ where: { resumeId: application.resumeId, companyId: member.companyId } });
    if (incomingReferences > 0) return { fileRemoved: false, storageKey: null };
    const resume = await tx.resume.delete({ where: { id: application.resumeId } });
    if (resume.candidateId) {
      const remaining = await tx.resume.count({ where: { candidateId: resume.candidateId } });
      const otherApplications = await tx.application.count({ where: { candidateId: resume.candidateId } });
      if (!remaining && !otherApplications) await tx.candidate.delete({ where: { id: resume.candidateId } });
    }
    return { fileRemoved: true, storageKey: resume.storageKey };
  });
  if (deleted.storageKey) await resumeStorage.remove(deleted.storageKey).catch(error => {
    console.error("Private CV file cleanup failed", error instanceof Error ? error.name : "unknown");
    throw new Error("Application removed, but file cleanup needs attention");
  });
  return { removed: true, fileRemoved: deleted.fileRemoved };
}

export async function getResumeFile(resumeId: string) {
  const member = await requireMembership();
  const resume = await db().resume.findFirst({ where: { id: resumeId, companyId: member.companyId }, select: { storageKey: true, originalFileName: true, mimeType: true } });
  if (!resume) throw new AccessError(404, "Resume not found");
  if (!await resumeStorage.exists(resume.storageKey)) throw new AccessError(404, "File not found");
  return { ...resume, bytes: await resumeStorage.read(resume.storageKey) };
}

export async function retryResume(resumeId: string) {
  const member = await requireMembership();
  const resume = await db().resume.findFirst({ where: { id: resumeId, companyId: member.companyId } });
  if (!resume) throw new AccessError(404, "Resume not found");
  if (resume.processingStatus !== "FAILED") throw new HttpError(409, "Only failed resumes can be retried");
  await db().resume.update({ where: { id: resume.id }, data: { processingStatus: "PENDING", processingError: null, processedAt: null } });
  try { await replaceFailedJob(resume.id); return { processingStatus: "PENDING", queued: true }; }
  catch { return { processingStatus: "PENDING", queued: false }; }
}
