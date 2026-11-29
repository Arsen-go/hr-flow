import { Worker } from "bullmq";
import type IORedis from "ioredis";
import { Prisma } from "@/generated/prisma/client";
import { aiConfig } from "@/server/ai/config";
import { AI_PROMPT_VERSION, localContacts, qualificationOnly, requirementsForProject, validateProfile, validateReview } from "@/server/ai/analysis-data";
import { createAiProvider } from "@/server/ai/provider";
import { AiResponseError } from "@/server/ai/types";
import { db } from "@/server/db";
import { AI_QUEUE_NAME, aiQueue, analysisJobId, enqueueAnalysis, enqueueExtraction, extractionJobId, type AiJob } from "@/server/queues/ai.queue";

const config = aiConfig();
const provider = createAiProvider();
function json(value: unknown) { return value as Prisma.InputJsonValue; }
function safeError(error: unknown) {
  if (error instanceof Error && error.message.includes("worker provider configuration")) return "AI worker provider configuration differs from the requested provider or model. Restart the worker with matching settings.";
  if (error instanceof Error && error.message.includes("no professional information")) return provider.name === "mock" ? "Mock extraction found no labeled professional details. Configure Gemini and reprocess, or use a labeled synthetic CV." : "AI extraction returned no professional information from this CV. Reprocess or review manually.";
  if (error instanceof AiResponseError) return "AI provider returned invalid structured data.";
  if (error instanceof Error && error.message.includes("evidence")) return "AI evidence could not be verified against the original CV.";
  if (error instanceof Error && (error.message.includes("timed out") || error.name === "TimeoutError")) return "AI request timed out.";
  if (error && typeof error === "object" && "status" in error && error.status === 429) return "AI provider rate limit was reached.";
  return "AI processing failed. Retry or review the CV manually.";
}

async function recordUsage(companyId: string, operationType: string, result: { usage: { inputTokens: number; outputTokens: number }; model: string }) {
  await db().aIUsage.create({ data: { companyId, operationType, provider: provider.name, model: result.model, inputTokens: result.usage.inputTokens, outputTokens: result.usage.outputTokens, requestStatus: "COMPLETED" } });
}

async function extract(resumeId: string, generation: number, finalAttempt: boolean) {
  const resume = await db().resume.findUnique({ where: { id: resumeId }, include: { extraction: true, company: { select: { aiExternalEnabled: true, country: true } } } });
  if (!resume?.extraction || resume.extraction.generation !== generation || resume.extraction.status === "COMPLETED") return;
  if (resume.processingStatus !== "COMPLETED" || !resume.extractedText) throw new Error("Document text is not ready");
  const claimed = await db().resumeExtraction.updateMany({ where: { id: resume.extraction.id, generation, status: "PENDING" }, data: { status: "PROCESSING", errorMessage: null } });
  if (!claimed.count) return;
  const extraction = await db().resumeExtraction.findUniqueOrThrow({ where: { id: resume.extraction.id } });
  try {
    const activeModel = provider.name === "gemini" ? config.GEMINI_MODEL : "mock";
    if (extraction.provider !== provider.name || extraction.model !== activeModel || extraction.promptVersion !== AI_PROMPT_VERSION) throw new Error("AI worker provider configuration mismatch");
    if (provider.name === "gemini" && !resume.company.aiExternalEnabled) throw new Error("External AI processing is disabled for this company");
    const result = await provider.extractProfile(resume.extractedText);
    await recordUsage(resume.companyId, "CV_EXTRACTION", result);
    const profile = validateProfile(result.value, resume.extractedText);
    const contact = localContacts(resume.extractedText, resume.company.country ?? undefined);
    await db().$transaction(async tx => {
      const updated = await tx.resumeExtraction.updateMany({ where: { id: extraction.id, generation, status: "PROCESSING", updatedAt: extraction.updatedAt, provider: provider.name, promptVersion: AI_PROMPT_VERSION }, data: { structuredData: json(profile), status: "COMPLETED", model: result.model, errorMessage: null, processedAt: new Date() } });
      if (!updated.count) return;
      const identity = {
        ...(profile.fullName ? { fullName: profile.fullName } : {}),
        ...(contact.email ? { email: contact.email } : {}),
        ...(contact.phone ? { phone: contact.phone } : {}),
      };
      if (Object.values(identity).some(Boolean)) {
        const candidate = resume.candidateId
          ? await tx.candidate.update({ where: { id: resume.candidateId }, data: identity })
          : await tx.candidate.create({ data: { companyId: resume.companyId, ...identity } });
        await tx.resume.update({ where: { id: resume.id }, data: { candidateId: candidate.id } });
        await tx.application.updateMany({ where: { resumeId: resume.id, companyId: resume.companyId }, data: { candidateId: candidate.id } });
      }
    });
    const pending = await db().applicationAnalysis.findMany({ where: { companyId: resume.companyId, application: { resumeId }, status: "PENDING" }, select: { applicationId: true, requirementsHash: true, generation: true } });
    for (const item of pending) await enqueueAnalysis(item.applicationId, item.requirementsHash, item.generation).catch(() => {});
  } catch (error) {
    if (error instanceof AiResponseError && error.usage) await db().aIUsage.create({ data: { companyId: resume.companyId, operationType: "CV_EXTRACTION", provider: provider.name, model: error.model, inputTokens: error.usage.inputTokens, outputTokens: error.usage.outputTokens, requestStatus: "INVALID_RESPONSE" } });
    await db().resumeExtraction.updateMany({ where: { id: extraction.id, generation, status: "PROCESSING", updatedAt: extraction.updatedAt }, data: { status: finalAttempt ? "FAILED" : "PENDING", errorMessage: finalAttempt ? safeError(error) : null } });
    throw error;
  }
}

async function analyze(applicationId: string, requirementsHash: string, generation: number, finalAttempt: boolean) {
  const application = await db().application.findUnique({ where: { id: applicationId }, include: { analysis: true, screeningProject: true, resume: { include: { extraction: true } }, company: { select: { aiExternalEnabled: true } } } });
  if (!application?.analysis || application.analysis.generation !== generation || application.analysis.requirementsHash !== requirementsHash || application.analysis.status === "COMPLETED" || application.analysis.status === "OUTDATED") return;
  const snapshot = requirementsForProject(application.screeningProject);
  if (snapshot.hash !== requirementsHash) {
    await db().applicationAnalysis.updateMany({ where: { id: application.analysis.id, requirementsHash }, data: { status: "OUTDATED" } });
    return;
  }
  if (application.resume.extraction?.status !== "COMPLETED" || !application.resume.extraction.structuredData || !application.resume.extractedText) return;
  const claimed = await db().applicationAnalysis.updateMany({ where: { id: application.analysis.id, generation, requirementsHash, status: "PENDING" }, data: { status: "PROCESSING", errorMessage: null } });
  if (!claimed.count) return;
  const analysis = await db().applicationAnalysis.findUniqueOrThrow({ where: { id: application.analysis.id } });
  try {
    const activeModel = provider.name === "gemini" ? config.GEMINI_MODEL : "mock";
    if (analysis.provider !== provider.name || analysis.model !== activeModel || analysis.promptVersion !== AI_PROMPT_VERSION) throw new Error("AI worker provider configuration mismatch");
    if (provider.name === "gemini" && !application.company.aiExternalEnabled) throw new Error("External AI processing is disabled for this company");
    if (application.resume.extraction.provider !== provider.name || application.resume.extraction.model !== activeModel) throw new Error("AI worker provider configuration mismatch");
    const profile = validateProfile(application.resume.extraction.structuredData, application.resume.extractedText);
    const result = await provider.reviewQualifications(qualificationOnly(profile), snapshot.requirements);
    await recordUsage(application.companyId, "REQUIREMENT_ANALYSIS", result);
    const review = validateReview(result.value, snapshot.requirements, application.resume.extractedText);
    await db().applicationAnalysis.updateMany({ where: { id: analysis.id, generation, status: "PROCESSING", requirementsHash, updatedAt: analysis.updatedAt }, data: {
      requirementResults: json(review.requirements), professionalSummary: review.professionalSummary,
      relevantExperience: json(review.relevantExperience), clarificationQuestions: json(review.clarificationQuestions), interviewQuestions: json(review.interviewQuestions),
      status: "COMPLETED", errorMessage: null, processedAt: new Date(), model: result.model,
    } });
  } catch (error) {
    if (error instanceof AiResponseError && error.usage) await db().aIUsage.create({ data: { companyId: application.companyId, operationType: "REQUIREMENT_ANALYSIS", provider: provider.name, model: error.model, inputTokens: error.usage.inputTokens, outputTokens: error.usage.outputTokens, requestStatus: "INVALID_RESPONSE" } });
    await db().applicationAnalysis.updateMany({ where: { id: analysis.id, generation, status: "PROCESSING", requirementsHash, updatedAt: analysis.updatedAt }, data: { status: finalAttempt ? "FAILED" : "PENDING", errorMessage: finalAttempt ? safeError(error) : null } });
    throw error;
  }
}

async function recover() {
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000);
  const extractions = await db().resumeExtraction.findMany({ where: { OR: [{ status: "PENDING" }, { status: "PROCESSING", updatedAt: { lt: staleBefore } }] }, select: { id: true, resumeId: true, generation: true, status: true }, take: 100 });
  for (const item of extractions) {
    if (item.status === "PROCESSING") await db().resumeExtraction.updateMany({ where: { id: item.id, status: "PROCESSING" }, data: { status: "PENDING" } });
    const job = await aiQueue().getJob(extractionJobId(item.resumeId, item.generation));
    if (job && await job.isFailed()) { await db().resumeExtraction.updateMany({ where: { id: item.id, status: "PENDING" }, data: { status: "FAILED", errorMessage: "AI processing failed after retries." } }); continue; }
    await enqueueExtraction(item.resumeId, item.generation);
  }
  const analyses = await db().applicationAnalysis.findMany({ where: { OR: [{ status: "PENDING" }, { status: "PROCESSING", updatedAt: { lt: staleBefore } }] }, select: { id: true, applicationId: true, requirementsHash: true, generation: true, status: true, application: { select: { resume: { select: { extraction: { select: { status: true } } } } } } }, take: 100 });
  for (const item of analyses) {
    if (item.application.resume.extraction?.status !== "COMPLETED") continue;
    if (item.status === "PROCESSING") await db().applicationAnalysis.updateMany({ where: { id: item.id, status: "PROCESSING" }, data: { status: "PENDING" } });
    const job = await aiQueue().getJob(analysisJobId(item.applicationId, item.requirementsHash, item.generation));
    if (job && await job.isFailed()) { await db().applicationAnalysis.updateMany({ where: { id: item.id, status: "PENDING" }, data: { status: "FAILED", errorMessage: "AI processing failed after retries." } }); continue; }
    await enqueueAnalysis(item.applicationId, item.requirementsHash, item.generation);
  }
}

export async function startAiWorker(connection: IORedis) {
  const worker = new Worker<AiJob>(AI_QUEUE_NAME, async job => {
    const finalAttempt = job.attemptsMade + 1 >= Number(job.opts.attempts ?? 3);
    if (job.data.operation === "extract") await extract(job.data.resumeId, job.data.generation ?? 0, finalAttempt);
    else await analyze(job.data.applicationId, job.data.requirementsHash, job.data.generation ?? 0, finalAttempt);
  }, { connection, concurrency: config.AI_WORKER_CONCURRENCY });
  worker.on("error", error => console.error("AI worker error", error.name));
  worker.on("failed", (job, error) => console.error("AI job failed", job?.name ?? "unknown", error.name));
  await worker.waitUntilReady();
  await recover();
  const timer = setInterval(() => { void recover().catch(() => console.error("AI queue recovery failed")); }, 30000);
  console.log(`AI worker ready (provider ${provider.name}, model ${provider.name === "gemini" ? config.GEMINI_MODEL : "mock"}, concurrency ${config.AI_WORKER_CONCURRENCY})`);
  return async () => { clearInterval(timer); await worker.close(); await aiQueue().close(); };
}
