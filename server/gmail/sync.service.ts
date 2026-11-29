import "server-only";
import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { MAX_CV_SIZE, validateResumeFile } from "@/server/services/resume-validation.service";
import { resumeStorage } from "@/server/storage/storage";
import { enqueueResume } from "@/server/queues/cv.queue";
import { db } from "@/server/db";
import { HttpError } from "@/server/http";
import { GmailApiError, getProfile, gmailRequest } from "./client";
import { routeByLabels } from "./routing";
import { supportedAttachmentParts, type GmailAttachmentPart } from "./sync.logic";

type MessageList = { messages?: { id: string; threadId?: string }[]; nextPageToken?: string; resultSizeEstimate?: number };
type GmailPart = GmailAttachmentPart;
type GmailMessage = { id: string; historyId?: string; internalDate?: string; labelIds?: string[]; payload?: { headers?: { name: string; value: string }[]; parts?: GmailPart[]; filename?: string; mimeType?: string; body?: { attachmentId?: string; size?: number } } };
type GmailHistory = { history?: { messages?: { id: string }[]; messagesAdded?: { message: { id: string } }[]; labelsAdded?: { message: { id: string } }[] }[]; nextPageToken?: string; historyId?: string };

function header(message: GmailMessage, name: string) { return message.payload?.headers?.find(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())?.value ?? ""; }
function senderAddress(value: string) { return value.match(/<([^>]+)>/)?.[1] ?? value; }
function decoded(value: string) { return Buffer.from(value.replace(/-/g, "+").replace(/_/g, "/"), "base64"); }
function safeMessage(error: unknown) {
  if (error instanceof GmailApiError && (error.status === 429 || error.reason?.toLowerCase().includes("ratelimit") || error.reason?.toLowerCase().includes("userlimit"))) return "Gmail rate limit reached. HireFlow will retry synchronization.";
  if (error instanceof GmailApiError && error.status === 403) return "Gmail access was denied. Check the account authorization and reconnect if needed.";
  if (error instanceof Error && error.message.includes("authorization must be renewed")) return "Gmail authorization expired or was revoked. Reconnect the account.";
  return "Gmail synchronization failed. Retry or reconnect the account.";
}

async function createEmail(connection: { id: string; companyId: string }, message: GmailMessage) {
  const receivedAt = new Date(Number(message.internalDate ?? Date.now()));
  return db().incomingEmail.upsert({
    where: { connectionId_gmailMessageId: { connectionId: connection.id, gmailMessageId: message.id } },
    create: { companyId: connection.companyId, connectionId: connection.id, gmailMessageId: message.id, sender: senderAddress(header(message, "from")).slice(0, 320), subject: header(message, "subject").slice(0, 1000), receivedAt: Number.isFinite(receivedAt.getTime()) ? receivedAt : new Date(), labelIds: message.labelIds ?? [], gmailHistoryId: message.historyId ?? null },
    update: { labelIds: message.labelIds ?? [], gmailHistoryId: message.historyId ?? null },
  });
}

async function createAttachment(connection: { id: string; companyId: string }, message: GmailMessage, emailId: string, part: GmailPart) {
  const partId = part.partId ?? part.body?.attachmentId;
  if (!partId || !part.filename) return;
  const existing = await db().incomingAttachment.findUnique({ where: { emailId_gmailPartId: { emailId, gmailPartId: partId } } });
  if (existing && (existing.resumeId || !["FAILED", "PENDING", "PROCESSING"].includes(existing.assignmentStatus))) return;
  const fileSize = part.body?.size ?? 0;
  const base = { companyId: connection.companyId, emailId, gmailPartId: partId, originalFileName: part.filename.slice(0, 255), mimeType: (part.mimeType ?? "application/octet-stream").slice(0, 255), fileSize };
  const attachment = existing
    ? await db().incomingAttachment.update({ where: { id: existing.id }, data: { ...base, assignmentStatus: "PENDING", processingError: null } })
    : await db().incomingAttachment.create({ data: { ...base, assignmentStatus: "PENDING" } });
  if (fileSize > MAX_CV_SIZE) {
    await db().incomingAttachment.update({ where: { id: attachment.id }, data: { assignmentStatus: "FAILED", processingError: "Attachment exceeds the 10 MB CV file limit." } });
    return;
  }
  try {
    const payload = await gmailRequest<{ data?: string }>(connection.id, `messages/${encodeURIComponent(message.id)}/attachments/${encodeURIComponent(part.body?.attachmentId ?? "")}`);
    if (!payload.data) throw new Error("Empty attachment");
    const bytes = decoded(payload.data);
    if (!bytes.length || bytes.length > MAX_CV_SIZE) throw new Error("Attachment size is invalid");
    const mimeType = await validateResumeFile(part.filename, bytes);
    const fileHash = createHash("sha256").update(bytes).digest("hex");
    const existingResume = await db().resume.findUnique({ where: { companyId_fileHash: { companyId: connection.companyId, fileHash } } });
    let storageKey: string | null = null;
    if (!existingResume) storageKey = await resumeStorage.save(connection.companyId, bytes);
    let keepFile = false;
    try {
      const resume = await db().$transaction(async tx => tx.resume.upsert({
        where: { companyId_fileHash: { companyId: connection.companyId, fileHash } },
        create: { companyId: connection.companyId, originalFileName: part.filename!, storageKey: storageKey!, mimeType, fileSize: bytes.length, fileHash },
        update: {},
      }));
      keepFile = storageKey !== null && resume.storageKey === storageKey;
      await db().incomingAttachment.update({ where: { id: attachment.id }, data: { resumeId: resume.id, fileSize: bytes.length, mimeType, assignmentStatus: "PENDING", processingError: null } });
      if (resume.processingStatus === "PENDING") await enqueueResume(resume.id).catch(() => {});
      await routeByLabels(attachment.id, connection.companyId, connection.id, (message.labelIds ?? []).filter(id => !["INBOX", "UNREAD", "STARRED", "IMPORTANT", "SENT", "DRAFT", "SPAM", "TRASH", "CATEGORY_PERSONAL", "CATEGORY_SOCIAL", "CATEGORY_PROMOTIONS", "CATEGORY_UPDATES", "CATEGORY_FORUMS"].includes(id)));
    } finally { if (storageKey && !keepFile) await resumeStorage.remove(storageKey).catch(() => {}); }
  } catch (error) {
    const messageText = error instanceof Error && error.message.includes("DOCX") ? "Attachment is not a valid DOCX document." : error instanceof Error && error.message.includes("PDF") ? "Attachment is not a valid PDF document." : "Unable to validate or store this CV attachment.";
    await db().incomingAttachment.updateMany({ where: { id: attachment.id, companyId: connection.companyId, resumeId: null }, data: { assignmentStatus: "FAILED", processingError: messageText } });
    if (!(error instanceof HttpError && error.status < 500)) throw error;
  }
}

async function processMessage(connection: { id: string; companyId: string }, messageId: string, collectionDays: number) {
  let message: GmailMessage;
  try { message = await gmailRequest<GmailMessage>(connection.id, `messages/${encodeURIComponent(messageId)}?format=full`); }
  catch (error) { if (error instanceof GmailApiError && error.status === 404) return; throw error; }
  const existingEmail = await db().incomingEmail.findUnique({ where: { connectionId_gmailMessageId: { connectionId: connection.id, gmailMessageId: messageId } }, select: { id: true } });
  if (!existingEmail && Number(message.internalDate ?? 0) < Date.now() - collectionDays * 86_400_000) return;
  const parts = [...(message.payload?.parts ?? [])];
  if (message.payload?.filename) parts.unshift({ partId: "0", filename: message.payload.filename, mimeType: message.payload.mimeType, body: message.payload.body });
  const supported = supportedAttachmentParts(parts);
  if (!supported.length) return;
  const email = await createEmail(connection, message);
  for (const part of supported) {
    await createAttachment(connection, message, email.id, part);
    const attachment = await db().incomingAttachment.findUnique({ where: { emailId_gmailPartId: { emailId: email.id, gmailPartId: part.partId ?? part.body?.attachmentId ?? "" } }, select: { id: true, assignmentStatus: true } });
    if (attachment && (attachment.assignmentStatus === "PENDING" || attachment.assignmentStatus === "NEEDS_REVIEW")) {
      await db().incomingAttachment.update({ where: { id: attachment.id }, data: { assignmentStatus: "PENDING" } });
      await routeByLabels(attachment.id, connection.companyId, connection.id, (message.labelIds ?? []).filter(id => !id.startsWith("CATEGORY_") && !["INBOX", "UNREAD", "STARRED", "IMPORTANT", "SENT", "DRAFT", "SPAM", "TRASH"].includes(id)));
    }
  }
}

async function fullSync(connectionId: string, days: number) {
  const after = new Date(Date.now() - days * 86_400_000);
  const qDate = `${after.getUTCFullYear()}/${String(after.getUTCMonth() + 1).padStart(2, "0")}/${String(after.getUTCDate()).padStart(2, "0")}`;
  let pageToken: string | undefined;
  let count = 0;
  do {
    const params = new URLSearchParams({ q: `has:attachment after:${qDate} -in:sent -in:drafts -in:spam -in:trash`, maxResults: "100" });
    if (pageToken) params.set("pageToken", pageToken);
    const result = await gmailRequest<MessageList>(connectionId, `messages?${params}`);
    const connection = await db().gmailConnection.findUniqueOrThrow({ where: { id: connectionId }, select: { id: true, companyId: true } });
    for (const item of result.messages ?? []) { await processMessage(connection, item.id, days); count++; }
    pageToken = result.nextPageToken;
  } while (pageToken);
  return count;
}

async function incrementalSync(connectionId: string, historyId: string) {
  let pageToken: string | undefined;
  let latestHistoryId = historyId;
  const ids = new Set<string>();
  do {
    const params = new URLSearchParams({ startHistoryId: historyId, maxResults: "500" });
    if (pageToken) params.set("pageToken", pageToken);
    const result = await gmailRequest<GmailHistory>(connectionId, `history?${params}`);
    for (const item of result.history ?? []) {
      for (const message of item.messages ?? []) ids.add(message.id);
      for (const entry of item.messagesAdded ?? []) ids.add(entry.message.id);
      for (const entry of item.labelsAdded ?? []) ids.add(entry.message.id);
    }
    latestHistoryId = result.historyId ?? latestHistoryId;
    pageToken = result.nextPageToken;
  } while (pageToken);
  const connection = await db().gmailConnection.findUniqueOrThrow({ where: { id: connectionId }, select: { id: true, companyId: true, initialSyncDays: true } });
  for (const messageId of ids) await processMessage(connection, messageId, connection.initialSyncDays);
  return { count: ids.size, historyId: latestHistoryId };
}

export async function syncGmailConnection(connectionId: string) {
  const now = new Date();
  const connection = await db().gmailConnection.findFirst({ where: { id: connectionId, status: { in: ["CONNECTED", "ERROR"] }, OR: [{ syncLockUntil: null }, { syncLockUntil: { lt: now } }] } });
  if (!connection) return { skipped: true };
  const claimed = await db().gmailConnection.updateMany({ where: { id: connection.id, OR: [{ syncLockUntil: null }, { syncLockUntil: { lt: now } }] }, data: { syncLockUntil: new Date(Date.now() + 10 * 60_000), syncStatus: "SYNCING", syncError: null, lastSyncAttemptAt: now } });
  if (!claimed.count) return { skipped: true };
  try {
    const profile = await getProfile(connectionId);
    let count: number;
    let historyId: string;
    if (!connection.historyId) { count = await fullSync(connectionId, connection.initialSyncDays); historyId = profile.historyId; }
    else {
      try { const result = await incrementalSync(connectionId, connection.historyId); count = result.count; historyId = result.historyId || profile.historyId; }
      catch (error) {
        if (!(error instanceof GmailApiError && error.status === 404)) throw error;
        count = await fullSync(connectionId, connection.initialSyncDays);
        historyId = profile.historyId;
      }
    }
    await db().gmailConnection.update({ where: { id: connectionId }, data: { email: profile.emailAddress.toLocaleLowerCase(), historyId, syncStatus: "IDLE", status: "CONNECTED", syncError: null, lastSuccessfulSyncAt: new Date(), syncLockUntil: null } });
    return { skipped: false, processedMessages: count };
  } catch (error) {
    const reason = safeMessage(error);
    const rateLimited = error instanceof GmailApiError && (error.status === 429 || Boolean(error.reason?.toLowerCase().includes("ratelimit")) || Boolean(error.reason?.toLowerCase().includes("userlimit")));
    await db().gmailConnection.updateMany({ where: { id: connectionId }, data: { syncStatus: "FAILED", syncError: reason, syncLockUntil: null, ...(error instanceof GmailApiError && [401, 403].includes(error.status) && !rateLimited ? { status: "REAUTH_REQUIRED" } : {}) } });
    throw error;
  }
}

export async function fetchGmailLabels(connectionId: string) {
  const result = await (await import("./client")).getLabels(connectionId);
  return (result.labels ?? []).filter(label => label.type === "user").map(({ id, name }) => ({ id, name }));
}

export function connectionIntervalMinutes(value: number) { return Math.max(1, Math.min(60, Math.trunc(value))); }
