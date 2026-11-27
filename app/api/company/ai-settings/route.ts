import { getAiSettings, updateAiSettings } from "@/server/services/analysis.service";
import { checkOrigin, handleRoute, json, readJson } from "@/server/http";

export async function GET() { return handleRoute(async () => json(await getAiSettings())); }
export async function PATCH(request: Request) { return handleRoute(async () => { checkOrigin(request); return json(await updateAiSettings(await readJson(request))); }); }
