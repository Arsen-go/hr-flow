import "dotenv/config";
import { Worker } from "bullmq";
import IORedis from "ioredis";
import { db } from "@/server/db";
import { CV_QUEUE_NAME, cvQueue, enqueueResume, type CvJob } from "@/server/queues/cv.queue";
import { resumeStorage } from "@/server/storage/storage";
import { extractResumeText } from "@/server/services/text-extraction.service";
import { startAiWorker } from "./process-ai";
import { startGmailWorker } from "./process-gmail";
import { queueApplicationAnalysisForCompany } from "@/server/services/analysis.service";

function concurrency() {
  const value = Number(process.env.CV_WORKER_CONCURRENCY ?? 2);
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, 8) : 2;
}

function safeError(error: unknown) {
  const message = error instanceof Error ? error.message : "Unable to extract text from this document.";
  return ["No extractable text was found. OCR is not supported yet.", "Encrypted documents are not supported.", "Document processing timed out.", "Extracted text exceeds the processing limit."].includes(message)
    ? message : "Unable to extract text from this document.";
}

async function processResume(resumeId: string, attempt: number, attempts: number) {
  const resume = await db().resume.findUnique({ where: { id: resumeId } });
  if (!resume || resume.processingStatus === "COMPLETED") return;
  const claimed = await db().resume.update({ where: { id: resume.id }, data: { processingStatus: "PROCESSING", processingError: null } });
  try {
    const bytes = await resumeStorage.read(claimed.storageKey);
    const extractedText = await extractResumeText(bytes, claimed.mimeType);
    const completed = await db().resume.updateMany({ where: { id: claimed.id, processingStatus: "PROCESSING", updatedAt: claimed.updatedAt }, data: { extractedText, processingStatus: "COMPLETED", processingError: null, processedAt: new Date() } });
    if (completed.count) {
      const incoming = await db().incomingAttachment.findMany({ where: { companyId: claimed.companyId, resumeId: claimed.id, applicationId: { not: null }, assignmentStatus: { in: ["AUTO_ASSIGNED", "MANUALLY_ASSIGNED"] } }, select: { applicationId: true } });
      const company = await db().company.findUnique({ where: { id: claimed.companyId }, select: { autoAnalyzeIncoming: true } });
      if (company?.autoAnalyzeIncoming) for (const item of incoming) if (item.applicationId) await queueApplicationAnalysisForCompany(item.applicationId, claimed.companyId).catch(() => {});
    }
  } catch (error) {
    const finalAttempt = attempt >= attempts;
    await db().resume.updateMany({ where: { id: claimed.id, processingStatus: "PROCESSING", updatedAt: claimed.updatedAt }, data: { processingStatus: finalAttempt ? "FAILED" : "PENDING", processingError: finalAttempt ? safeError(error) : null } });
    throw error;
  }
}

async function recoverPending() {
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000);
  const resumes = await db().resume.findMany({
    where: { OR: [{ processingStatus: "PENDING" }, { processingStatus: "PROCESSING", updatedAt: { lt: staleBefore } }] },
    select: { id: true, processingStatus: true },
    orderBy: { createdAt: "asc" }, take: 100,
  });
  for (const resume of resumes) {
    const old = await cvQueue().getJob(resume.id);
    if (old && await old.isFailed()) {
      await db().resume.updateMany({ where: { id: resume.id, processingStatus: { in: ["PENDING", "PROCESSING"] } }, data: { processingStatus: "FAILED", processingError: "Processing failed after retries." } });
      continue;
    }
    await enqueueResume(resume.id);
  }
}

async function main() {
  if (!process.env.DATABASE_URL || !process.env.REDIS_URL) throw new Error("DATABASE_URL and REDIS_URL are required");
  const connection = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
  connection.on("error", () => {});
  const worker = new Worker<CvJob>(CV_QUEUE_NAME, async job => {
    await processResume(job.data.resumeId, job.attemptsMade + 1, Number(job.opts.attempts ?? 3));
  }, { connection, concurrency: concurrency() });
  worker.on("error", error => console.error("CV worker error", error.name));
  worker.on("failed", (job, error) => {
    console.error("CV extraction attempt failed", job?.id ?? "unknown", error.name);
    if (job && job.attemptsMade >= Number(job.opts.attempts ?? 3)) {
      void db().resume.updateMany({ where: { id: job.data.resumeId, processingStatus: { in: ["PENDING", "PROCESSING"] } }, data: { processingStatus: "FAILED", processingError: safeError(error) } }).catch(() => {});
    }
  });
  await worker.waitUntilReady();
  const stopAiWorker = await startAiWorker(connection);
  const stopGmailWorker = await startGmailWorker(connection);
  await recoverPending();
  const timer = setInterval(() => { void recoverPending().catch(() => console.error("CV queue recovery failed")); }, 30000);
  console.log(`CV worker ready (concurrency ${concurrency()})`);
  async function shutdown() {
    clearInterval(timer);
    await stopAiWorker();
    await stopGmailWorker();
    await worker.close();
    await cvQueue().close();
    await connection.quit();
    await db().$disconnect();
  }
  process.once("SIGINT", () => { void shutdown().then(() => process.exit(0)); });
  process.once("SIGTERM", () => { void shutdown().then(() => process.exit(0)); });
}

main().catch(error => { console.error("CV worker startup failed", error instanceof Error ? error.name : "unknown"); process.exit(1); });
