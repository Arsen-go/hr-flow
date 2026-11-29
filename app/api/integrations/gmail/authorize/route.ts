import { cookies } from "next/headers";
import { handleRoute, HttpError, json, checkOrigin } from "@/server/http";
import { authorizationUrl, createOAuthState, GMAIL_STATE_COOKIE } from "@/server/gmail/oauth";
import { encryptToken } from "@/server/gmail/crypto";
import { requireMembership, requireRole } from "@/server/services/access.service";

export async function POST(request: Request) {
  return handleRoute(async () => {
    checkOrigin(request);
    const member = await requireMembership();
    requireRole(member.role, ["OWNER", "ADMIN"]);
    let state: string;
    try { state = createOAuthState(member.companyId, member.userId); }
    catch { throw new HttpError(503, "Configure Google OAuth and Gmail token encryption on the server first"); }
    const cookieStore = await cookies();
    cookieStore.set(GMAIL_STATE_COOKIE, state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/integrations/gmail/callback", maxAge: 600 });
    try { encryptToken("configuration-check"); return json({ authorizationUrl: authorizationUrl(state) }); }
    catch { throw new HttpError(503, "Configure Google OAuth on the server first"); }
  });
}
