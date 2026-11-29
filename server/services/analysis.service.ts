import "server-only";
import { z } from "zod";
import { aiConfig } from "@/server/ai/config";
import { AI_PROMPT_VERSION, requirementsForProject, validateProfile } from "@/server/ai/analysis-data";
import { analysisJobId, enqueueAnalysis, enqueueExtraction, extractionJobId, replaceFailedAiJob } from "@/server/queues/ai.queue";
import { db } from "@/server/db";
import { AccessError, requireMembership, requireRole } from "@/server/services/access.service";
import { HttpError } from "@/server/http";

function providerDetails(company: { aiExternalEnabled: boolean }) {
  const config = aiConfig();
  if (config.AI_PROVIDER === "gemini" && !company.aiExternalEnabled) throw new HttpError(403, "An owner or admin must authorize external AI processing in Settings");
  return { provider: config.AI_PROVIDER, model: config.AI_PROVIDER === "gemini" ? config.GEMINI_MODEL : "mock" };
}

async function scopedApplication(id: string, companyId: string) {
  const application = await db().application.findFirst({ where: { id, companyId }, include: { resume: true, screeningProject: true, analysis: true } });
  if (!application) throw new AccessError(404, "Application not found");
  return application;
}

type ProviderDetails = { provider: "mock" | "gemini"; model: string };

function validSavedExtraction(extraction: { structuredData: unknown; status: string } | null, text: string) {
  if (extraction?.status !== "COMPLETED") return false;
  try { validateProfile(extraction.structuredData, text); return true; }
  catch { return false; }
}

async function initiateOne(id: string, companyId: string, details: ProviderDetails, force = false) {
  const application = await scopedApplication(id, companyId);
  if (application.resume.processingStatus !== "COMPLETED" || !application.resume.extractedText) throw new HttpError(409, "Wait for document text extraction to complete");
  const result = await db().$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "Resume" WHERE id = ${application.resumeId}::uuid FOR UPDATE`;
    const current = await tx.application.findFirstOrThrow({ where: { id, companyId }, include: { resume: { include: { extraction: true } }, screeningProject: true, analysis: true } });
    const extraction = current.resume.extraction;
    const sameProvider = extraction?.provider === details.provider && extraction.model === details.model && extraction.promptVersion === AI_PROMPT_VERSION;
    const hasValidExtraction = validSavedExtraction(extraction, current.resume.extractedText ?? "");
    const needsExtraction = force || !sameProvider || !hasValidExtraction;
    const pendingSameRun = !force && sameProvider && extraction?.status === "PENDING";
    const resetExtraction = needsExtraction && !pendingSameRun;
    const snapshot = requirementsForProject(current.screeningProject);
    if (extraction?.status === "PROCESSING") {
      if (force || !sameProvider) throw new HttpError(409, "CV extraction is already processing. Try again after it finishes");
      await tx.applicationAnalysis.upsert({ where: { applicationId: id }, create: { companyId, applicationId: id, requirementsHash: snapshot.hash, provider: details.provider, model: details.model, promptVersion: AI_PROMPT_VERSION }, update: {} });
      return { status: "PROCESSING" as const, extraction: null, analysis: null };
    }
    if (!needsExtraction && current.analysis?.status === "COMPLETED" && current.analysis.requirementsHash === snapshot.hash && current.analysis.provider === details.provider && current.analysis.model === details.model && current.analysis.promptVersion === AI_PROMPT_VERSION) return { status: "COMPLETED" as const, extraction: null, analysis: null };
    if (!needsExtraction && current.analysis?.status === "PROCESSING" && current.analysis.requirementsHash === snapshot.hash) return { status: "PROCESSING" as const, extraction: null, analysis: null };
    let nextExtraction = extraction;
    if (!extraction) {
      nextExtraction = await tx.resumeExtraction.create({ data: { companyId, resumeId: current.resumeId, provider: details.provider, model: details.model, promptVersion: AI_PROMPT_VERSION } });
    } else if (resetExtraction) {
      nextExtraction = await tx.resumeExtraction.update({ where: { id: extraction.id }, data: { generation: { increment: 1 }, status: "PENDING", structuredData: { set: null }, provider: details.provider, model: details.model, promptVersion: AI_PROMPT_VERSION, errorMessage: null, processedAt: null } });
    }
    if (!nextExtraction) throw new Error("Extraction record is missing");
    if (resetExtraction) {
      const affected = await tx.application.findMany({ where: { resumeId: current.resumeId, companyId, analysis: { isNot: null } }, include: { screeningProject: true, analysis: true } });
      for (const item of affected) {
        if (!item.analysis) continue;
        const { hash } = requirementsForProject(item.screeningProject);
        await tx.applicationAnalysis.update({ where: { id: item.analysis.id }, data: { generation: { increment: 1 }, requirementsHash: hash, status: "PENDING", requirementResults: { set: null }, professionalSummary: "", relevantExperience: { set: null }, clarificationQuestions: { set: null }, interviewQuestions: { set: null }, provider: details.provider, model: details.model, promptVersion: AI_PROMPT_VERSION, errorMessage: null, processedAt: null } });
      }
    }
    const updatedAnalysis = await tx.applicationAnalysis.upsert({
      where: { applicationId: id },
      create: { companyId, applicationId: id, requirementsHash: snapshot.hash, provider: details.provider, model: details.model, promptVersion: AI_PROMPT_VERSION },
      update: resetExtraction || (pendingSameRun && current.analysis?.status === "PENDING" && current.analysis.requirementsHash === snapshot.hash) ? {} : { generation: { increment: 1 }, requirementsHash: snapshot.hash, status: "PENDING", requirementResults: { set: null }, professionalSummary: "", relevantExperience: { set: null }, clarificationQuestions: { set: null }, interviewQuestions: { set: null }, provider: details.provider, model: details.model, promptVersion: AI_PROMPT_VERSION, errorMessage: null, processedAt: null },
    });
    return { status: "PENDING" as const, extraction: needsExtraction ? { resumeId: current.resumeId, generation: nextExtraction.generation } : null, analysis: needsExtraction ? null : { applicationId: id, hash: snapshot.hash, generation: updatedAnalysis.generation } };
  });
  if (result.status === "COMPLETED" || result.status === "PROCESSING") return { applicationId: id, status: result.status, queued: result.status === "PROCESSING" };
  try {
    if (result.extraction) await replaceFailedAiJob(extractionJobId(result.extraction.resumeId, result.extraction.generation), () => enqueueExtraction(result.extraction!.resumeId, result.extraction!.generation));
    if (result.analysis) await replaceFailedAiJob(analysisJobId(result.analysis.applicationId, result.analysis.hash, result.analysis.generation), () => enqueueAnalysis(result.analysis!.applicationId, result.analysis!.hash, result.analysis!.generation));
    return { applicationId: id, status: "PENDING", queued: true };
  } catch { return { applicationId: id, status: "PENDING", queued: false }; }
}

export async function analyzeApplication(id: string) {
  const member = await requireMembership();
  return initiateOne(id, member.companyId, providerDetails(member.company));
}

export async function queueApplicationAnalysisForCompany(id: string, companyId: string) {
  const company = await db().company.findUnique({ where: { id: companyId }, select: { aiExternalEnabled: true } });
  if (!company) throw new AccessError(404, "Company not found");
  return initiateOne(id, companyId, providerDetails(company));
}

export async function reprocessResume(resumeId: string) {
  const member = await requireMembership();
  const application = await db().application.findFirst({ where: { companyId: member.companyId, resumeId }, select: { id: true } });
  if (!application) throw new AccessError(404, "Resume not found");
  return initiateOne(application.id, member.companyId, providerDetails(member.company), true);
}

export async function analyzeProject(id: string) {
  const member = await requireMembership();
  const project = await db().screeningProject.findFirst({ where: { id, companyId: member.companyId }, select: { id: true } });
  if (!project) throw new AccessError(404, "Project not found");
  const details = providerDetails(member.company);
  const applications = await db().application.findMany({ where: { companyId: member.companyId, screeningProjectId: id }, select: { id: true } });
  const results = await Promise.all(applications.map(async item => {
    try { return await initiateOne(item.id, member.companyId, details); }
    catch (error) { if (error instanceof HttpError && error.status === 409) return { applicationId: item.id, status: "WAITING_FOR_TEXT", queued: false }; throw error; }
  }));
  return { total: results.length, queued: results.filter(result => result.queued).length, waitingForText: results.filter(result => result.status === "WAITING_FOR_TEXT").length };
}

export async function getApplicationAnalysis(id: string) {
  const member = await requireMembership();
  const application = await scopedApplication(id, member.companyId);
  const extraction = await db().resumeExtraction.findUnique({ where: { resumeId: application.resumeId } });
  const config = aiConfig();
  return { analysis: application.analysis, extraction, extractionValid: validSavedExtraction(extraction, application.resume.extractedText ?? ""), configuredProvider: { provider: config.AI_PROVIDER, model: config.AI_PROVIDER === "gemini" ? config.GEMINI_MODEL : "mock", externalAuthorized: member.company.aiExternalEnabled } };
}

export async function retryApplicationAnalysis(id: string) {
  const member = await requireMembership();
  const application = await scopedApplication(id, member.companyId);
  const extraction = await db().resumeExtraction.findUnique({ where: { resumeId: application.resumeId } });
  if (application.analysis?.status !== "FAILED" && application.analysis?.status !== "OUTDATED" && extraction?.status !== "FAILED") throw new HttpError(409, "Only failed or outdated analysis can be retried");
  return initiateOne(id, member.companyId, providerDetails(member.company));
}

export async function projectAnalysisProgress(id: string) {
  const member = await requireMembership();
  const project = await db().screeningProject.findFirst({ where: { id, companyId: member.companyId }, select: { id: true } });
  if (!project) throw new AccessError(404, "Project not found");
  const [total, analyses] = await Promise.all([
    db().application.count({ where: { companyId: member.companyId, screeningProjectId: id } }),
    db().applicationAnalysis.findMany({ where: { companyId: member.companyId, application: { screeningProjectId: id } }, select: { status: true } }),
  ]);
  return { total, analyzed: analyses.filter(item => item.status === "COMPLETED").length, pending: analyses.filter(item => item.status === "PENDING" || item.status === "PROCESSING").length, failed: analyses.filter(item => item.status === "FAILED").length, outdated: analyses.filter(item => item.status === "OUTDATED").length, notAnalyzed: total - analyses.length };
}

export async function updateAiSettings(input: unknown) {
  const member = await requireMembership();
  requireRole(member.role, ["OWNER", "ADMIN"]);
  const { aiExternalEnabled } = z.object({ aiExternalEnabled: z.boolean() }).strict().parse(input);
  if (aiExternalEnabled && aiConfig().AI_PROVIDER !== "gemini") throw new HttpError(409, "Set AI_PROVIDER=gemini on the server before enabling external AI processing");
  const company = await db().company.update({ where: { id: member.companyId }, data: { aiExternalEnabled } });
  return { aiExternalEnabled: company.aiExternalEnabled, provider: aiConfig().AI_PROVIDER };
}

export async function getAiSettings() {
  const member = await requireMembership();
  return { aiExternalEnabled: member.company.aiExternalEnabled, provider: aiConfig().AI_PROVIDER, canManage: member.role === "OWNER" || member.role === "ADMIN" };
}
