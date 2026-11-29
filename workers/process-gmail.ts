import { Worker } from "bullmq";
import type IORedis from "ioredis";
import { db } from "@/server/db";
import { GMAIL_QUEUE_NAME, gmailQueue, enqueueGmailSync, type GmailJob } from "@/server/queues/gmail.queue";
import { syncGmailConnection } from "@/server/gmail/sync.service";

function intervalMinutes() {
  const value = Number(process.env.GMAIL_SYNC_INTERVAL_MINUTES ?? 5);
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, 60) : 5;
}

async function scheduleDueConnections() {
  const connections = await db().gmailConnection.findMany({ where: { status: "CONNECTED", OR: [{ lastSyncAttemptAt: null }, { lastSyncAttemptAt: { lte: new Date(Date.now() - 60_000) } }] }, select: { id: true, syncIntervalMinutes: true, lastSyncAttemptAt: true }, take: 200 });
  for (const connection of connections) {
    const interval = Math.max(1, Math.min(60, connection.syncIntervalMinutes || intervalMinutes()));
    if (!connection.lastSyncAttemptAt || connection.lastSyncAttemptAt.getTime() <= Date.now() - interval * 60_000) await enqueueGmailSync(connection.id).catch(() => {});
  }
}

export async function startGmailWorker(connection: IORedis) {
  const worker = new Worker<GmailJob>(GMAIL_QUEUE_NAME, async job => syncGmailConnection(job.data.connectionId), { connection, concurrency: 2 });
  worker.on("error", error => console.error("Gmail worker error", error.name));
  worker.on("failed", (job, error) => console.error("Gmail synchronization failed", job?.name ?? "unknown", error.name));
  await worker.waitUntilReady();
  await scheduleDueConnections();
  const timer = setInterval(() => { void scheduleDueConnections().catch(() => console.error("Gmail sync scheduler failed")); }, 30_000);
  console.log(`Gmail worker ready (automatic sync interval ${intervalMinutes()} minutes)`);
  return async () => { clearInterval(timer); await worker.close(); await gmailQueue().close(); };
}
