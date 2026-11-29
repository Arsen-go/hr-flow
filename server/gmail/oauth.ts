import "server-only";
import { decryptToken, encryptToken } from "./crypto";
import { db } from "@/server/db";

export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export { GMAIL_STATE_COOKIE, createOAuthState, verifyOAuthState } from "./oauth-state";

function boundedConfig(name: string, fallback: number, max: number) {
  const parsed = Number(process.env[name] ?? fallback);
  return Number.isSafeInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback;
}

function oauthConfig() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI) throw new Error("Gmail OAuth is not configured on this server");
  return { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, redirectUri: GOOGLE_REDIRECT_URI };
}

export function authorizationUrl(state: string) {
  const config = oauthConfig();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code", scope: GMAIL_SCOPE, access_type: "offline", prompt: "consent", state }).toString();
  return url.toString();
}

export async function exchangeCode(code: string) {
  const config = oauthConfig();
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: config.redirectUri, grant_type: "authorization_code" }), cache: "no-store", signal: AbortSignal.timeout(20_000) });
  const value = await response.json() as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
  if (!response.ok || !value.access_token) throw new Error("Google authorization code exchange failed");
  return { accessToken: value.access_token, refreshToken: value.refresh_token ?? null, expiresAt: new Date(Date.now() + Math.max(0, value.expires_in ?? 3600) * 1000) };
}

export async function refreshConnection(connectionId: string) {
  const connection = await db().gmailConnection.findUnique({ where: { id: connectionId } });
  if (!connection) throw new Error("Gmail connection not found");
  let refreshToken: string;
  try {
    if (!connection.encryptedRefreshToken) throw new Error("Missing token");
    refreshToken = decryptToken(connection.encryptedRefreshToken);
  }
  catch { await markReauth(connectionId, "Stored Gmail authorization could not be decrypted. Reconnect the account."); throw new Error("Gmail authorization must be renewed"); }
  const config = oauthConfig();
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }), cache: "no-store", signal: AbortSignal.timeout(20_000) });
  const value = await response.json() as { access_token?: string; expires_in?: number; error?: string };
  if (!response.ok || !value.access_token) {
    if (value.error === "invalid_grant") await markReauth(connectionId, "Gmail authorization expired or was revoked. Reconnect the account.");
    throw new Error(value.error === "invalid_grant" ? "Gmail authorization must be renewed" : "Unable to refresh Gmail authorization");
  }
  await db().gmailConnection.update({ where: { id: connectionId }, data: { encryptedAccessToken: encryptToken(value.access_token), accessTokenExpiresAt: new Date(Date.now() + Math.max(0, value.expires_in ?? 3600) * 1000), status: "CONNECTED", syncError: null } });
  return value.access_token;
}

async function markReauth(connectionId: string, reason: string) {
  await db().gmailConnection.updateMany({ where: { id: connectionId }, data: { status: "REAUTH_REQUIRED", syncStatus: "FAILED", syncError: reason, syncLockUntil: null } });
}

export async function accessToken(connectionId: string, forceRefresh = false) {
  const connection = await db().gmailConnection.findUnique({ where: { id: connectionId } });
  if (!connection) throw new Error("Gmail connection not found");
  if (!forceRefresh && connection.status === "CONNECTED" && connection.encryptedAccessToken && connection.accessTokenExpiresAt && connection.accessTokenExpiresAt.getTime() > Date.now() + 60_000) {
    try { return decryptToken(connection.encryptedAccessToken); }
    catch { await markReauth(connectionId, "Stored Gmail authorization could not be decrypted. Reconnect the account."); }
  }
  return refreshConnection(connectionId);
}

export async function storeConnection(companyId: string, accountEmail: string, access: string, refresh: string | null, expiresAt: Date) {
  const prior = await db().gmailConnection.findUnique({ where: { companyId_email: { companyId, email: accountEmail } } });
  const encryptedRefreshToken = refresh ? encryptToken(refresh) : prior?.encryptedRefreshToken;
  if (!encryptedRefreshToken) throw new Error("Google did not return offline access. Reconnect and approve offline access.");
  return db().gmailConnection.upsert({
    where: { companyId_email: { companyId, email: accountEmail } },
    create: { companyId, email: accountEmail, encryptedAccessToken: encryptToken(access), encryptedRefreshToken, accessTokenExpiresAt: expiresAt, status: "CONNECTED", syncError: null, syncIntervalMinutes: boundedConfig("GMAIL_SYNC_INTERVAL_MINUTES", 5, 60), initialSyncDays: boundedConfig("GMAIL_INITIAL_SYNC_DAYS", 7, 365) },
    update: { encryptedAccessToken: encryptToken(access), encryptedRefreshToken, accessTokenExpiresAt: expiresAt, status: "CONNECTED", syncStatus: "IDLE", syncError: null, syncLockUntil: null },
  });
}

export async function revokeConnection(connectionId: string) {
  const connection = await db().gmailConnection.findUnique({ where: { id: connectionId } });
  if (!connection) return;
  if (connection.encryptedRefreshToken) {
    try {
      const token = decryptToken(connection.encryptedRefreshToken);
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "", cache: "no-store", signal: AbortSignal.timeout(10_000) });
    } catch { /* Local credentials are deleted even if Google's revocation endpoint is unavailable. */ }
  }
  await db().gmailConnection.update({ where: { id: connectionId }, data: { status: "DISCONNECTED", syncStatus: "IDLE", encryptedAccessToken: null, encryptedRefreshToken: null, accessTokenExpiresAt: null, syncLockUntil: null, syncError: null } });
}
