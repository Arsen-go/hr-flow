import { checkOrigin, handleRoute, json, readJson } from "@/server/http";
import { getGmailSettings, updateGmailSettings } from "@/server/services/incoming.service";

export async function GET() { return handleRoute(async () => json(await getGmailSettings())); }
export async function PATCH(request: Request) { return handleRoute(async () => { checkOrigin(request); return json(await updateGmailSettings(await readJson(request))); }); }
