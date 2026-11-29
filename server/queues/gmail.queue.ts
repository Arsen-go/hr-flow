import { Queue } from "bullmq";
import IORedis from "ioredis";

export const GMAIL_QUEUE_NAME = "gmail-inbox-sync";
export type GmailJob = { connectionId: string };
const globalQueue = globalThis as unknown as { gmailQueue?: Queue<GmailJob>; gmailRedis?: IORedis };

export function gmailQueue() {
  if (!globalQueue.gmailQueue) {
    const connection = new IORedis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379", { maxRetriesPerRequest: 1, enableOfflineQueue: false, connectTimeout: 3000, lazyConnect: true });
    connection.on("error", () => {});
    globalQueue.gmailRedis = connection;
    globalQueue.gmailQueue = new Queue<GmailJob>(GMAIL_QUEUE_NAME, { connection });
    globalQueue.gmailQueue.on("error", () => {});
  }
  return globalQueue.gmailQueue;
}

export async function enqueueGmailSync(connectionId: string) {
  const jobId = `gmail-sync-${connectionId}`;
  const old = await gmailQueue().getJob(jobId);
  if (old && await old.isFailed()) await old.remove();
  await gmailQueue().add("sync", { connectionId }, { jobId, attempts: 5, backoff: { type: "exponential", delay: 15000 }, removeOnComplete: true, removeOnFail: 1000 });
}
