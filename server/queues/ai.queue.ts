import { Queue } from "bullmq";
import IORedis from "ioredis";

export const AI_QUEUE_NAME = "cv-ai-analysis";
export type AiJob = { operation: "extract"; resumeId: string; generation: number } | { operation: "analyze"; applicationId: string; requirementsHash: string; generation: number };
export const extractionJobId = (resumeId: string, generation: number) => `extract-${resumeId}-g${generation}`;
export const analysisJobId = (applicationId: string, requirementsHash: string, generation: number) => `analyze-${applicationId}-${requirementsHash}-g${generation}`;
const globalQueue = globalThis as unknown as { aiQueue?: Queue<AiJob> };

export function aiQueue() {
  if (!globalQueue.aiQueue) {
    const connection = new IORedis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379", { maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 3000, lazyConnect: true });
    connection.on("error", () => {});
    globalQueue.aiQueue = new Queue<AiJob>(AI_QUEUE_NAME, { connection });
    globalQueue.aiQueue.on("error", () => {});
  }
  return globalQueue.aiQueue;
}

export async function enqueueExtraction(resumeId: string, generation: number) {
  await aiQueue().add("extract", { operation: "extract", resumeId, generation }, { jobId: extractionJobId(resumeId, generation), attempts: 3, backoff: { type: "exponential", delay: 5000 }, removeOnComplete: true, removeOnFail: 1000 });
}

export async function enqueueAnalysis(applicationId: string, requirementsHash: string, generation: number) {
  await aiQueue().add("analyze", { operation: "analyze", applicationId, requirementsHash, generation }, { jobId: analysisJobId(applicationId, requirementsHash, generation), attempts: 3, backoff: { type: "exponential", delay: 5000 }, removeOnComplete: true, removeOnFail: 1000 });
}

export async function replaceFailedAiJob(jobId: string, enqueue: () => Promise<void>) {
  const job = await aiQueue().getJob(jobId);
  if (job && await job.isFailed()) await job.remove();
  await enqueue();
}
