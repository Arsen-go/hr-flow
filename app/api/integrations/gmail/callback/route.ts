import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/server/db";
import { enqueueGmailSync } from "@/server/queues/gmail.queue";
import { getProfileForToken } from "@/server/gmail/client";
import { exchangeCode, GMAIL_STATE_COOKIE, storeConnection, verifyOAuthState } from "@/server/gmail/oauth";
import { AccessError, requireMembership } from "@/server/services/access.service";

function result(request: Request, status: string) { return NextResponse.redirect(new URL(`/dashboard/integrations?gmail=${encodeURIComponent(status)}`, request.url)); }

export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const cookieStore = await cookies();
  const cookieState = cookieStore.get(GMAIL_STATE_COOKIE)?.value ?? "";
  cookieStore.set(GMAIL_STATE_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/integrations/gmail/callback", maxAge: 0 });
  const session = await auth();
  if (!session?.user?.id || !state || state !== cookieState) return result(request, "oauth_state_invalid");
  try {
    const member = await requireMembership();
    if (member.userId !== session.user.id || !verifyOAuthState(state, member.companyId, member.userId)) return result(request, "oauth_state_invalid");
    if (url.searchParams.has("error")) return result(request, "authorization_denied");
    const code = url.searchParams.get("code");
    if (!code) return result(request, "authorization_failed");
    const tokens = await exchangeCode(code);
    const profile = await getProfileForToken(tokens.accessToken);
    const accountEmail = profile.emailAddress.toLocaleLowerCase();
    const active = await db().gmailConnection.findFirst({ where: { companyId: member.companyId, status: { not: "DISCONNECTED" }, email: { not: accountEmail } }, select: { id: true } });
    if (active) return result(request, "one_account_limit");
    await storeConnection(member.companyId, accountEmail, tokens.accessToken, tokens.refreshToken, tokens.expiresAt);
    const connection = await db().gmailConnection.findUniqueOrThrow({ where: { companyId_email: { companyId: member.companyId, email: accountEmail } }, select: { id: true } });
    await enqueueGmailSync(connection.id).catch(() => {});
    return result(request, "connected");
  } catch (error) {
    if (error instanceof AccessError) return result(request, "session_expired");
    return result(request, "connection_failed");
  }
}
