import { Queue } from "bullmq";
import IORedis from "ioredis";

export const CV_QUEUE_NAME = "cv-text-extraction";
export type CvJob = { resumeId: string };

const globalQueue = globalThis as unknown as { cvQueue?: Queue<CvJob>; cvRedis?: IORedis };

export function cvQueue() {
  if (!globalQueue.cvQueue) {
    const connection = new IORedis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379", {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 3000,
      lazyConnect: true,
    });
    connection.on("error", () => {});
    globalQueue.cvRedis = connection;
    globalQueue.cvQueue = new Queue<CvJob>(CV_QUEUE_NAME, { connection });
    globalQueue.cvQueue.on("error", () => {});
  }
  return globalQueue.cvQueue;
}

export async function enqueueResume(resumeId: string) {
  await cvQueue().add("extract-text", { resumeId }, {
    jobId: resumeId,
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: true,
    removeOnFail: 1000,
  });
}

export async function replaceFailedJob(resumeId: string) {
  const old = await cvQueue().getJob(resumeId);
  if (old && await old.isFailed()) await old.remove();
  await enqueueResume(resumeId);
}
