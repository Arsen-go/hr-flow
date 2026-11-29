import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const GMAIL_STATE_COOKIE = "hireflow_gmail_oauth_state";

function sign(value: string) {
  const key = process.env.AUTH_SECRET;
  if (!key) throw new Error("AUTH_SECRET is required for Gmail OAuth state");
  return createHmac("sha256", key).update(value).digest("base64url");
}

export function createOAuthState(companyId: string, userId: string) {
  const payload = Buffer.from(JSON.stringify({ companyId, userId, nonce: randomBytes(32).toString("base64url"), issuedAt: Date.now() })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifyOAuthState(state: string, companyId: string, userId: string) {
  const [payload, signature] = state.split(".");
  if (!payload || !signature) return false;
  const expected = sign(payload);
  const receivedBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);
  if (receivedBytes.length !== expectedBytes.length || !timingSafeEqual(receivedBytes, expectedBytes)) return false;
  try {
    const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { companyId: string; userId: string; issuedAt: number; nonce: string };
    return value.companyId === companyId && value.userId === userId && Number.isFinite(value.issuedAt) && Date.now() - value.issuedAt < 10 * 60_000 && value.issuedAt <= Date.now() && Boolean(value.nonce);
  } catch { return false; }
}
