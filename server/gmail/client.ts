import "server-only";
import { accessToken } from "./oauth";

export class GmailApiError extends Error {
  constructor(public status: number, public reason: string | null = null) { super("Gmail API request failed"); }
}

function apiError(response: Response) {
  return response.json().catch(() => null).then(value => {
    const reason = value && typeof value === "object" && "error" in value && value.error && typeof value.error === "object" && "errors" in value.error && Array.isArray(value.error.errors) ? value.error.errors[0]?.reason : null;
    return new GmailApiError(response.status, typeof reason === "string" ? reason : null);
  });
}

export async function gmailRequest<T>(connectionId: string, path: string) {
  let token = await accessToken(connectionId);
  let response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (response.status === 401) {
    token = await accessToken(connectionId, true);
    response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/${path}`, { headers: { authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(30_000) });
  }
  if (!response.ok) throw await apiError(response);
  return response.json() as Promise<T>;
}

export type GmailLabel = { id: string; name: string; type: string };
export type GmailLabelsResponse = { labels?: GmailLabel[] };
export type GmailProfile = { emailAddress: string; historyId: string };

export async function getProfile(connectionId: string) { return gmailRequest<GmailProfile>(connectionId, "profile"); }
export async function getLabels(connectionId: string) { return gmailRequest<GmailLabelsResponse>(connectionId, "labels"); }
export async function getProfileForToken(token: string) {
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: { authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw await apiError(response);
  return response.json() as Promise<GmailProfile>;
}
