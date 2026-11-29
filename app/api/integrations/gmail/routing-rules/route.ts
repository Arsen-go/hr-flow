import { checkOrigin, handleRoute, json, readJson } from "@/server/http";
import { getRoutingRules, updateRoutingRules } from "@/server/services/incoming.service";

export async function GET() { return handleRoute(async () => json(await getRoutingRules())); }
export async function PUT(request: Request) { return handleRoute(async () => { checkOrigin(request); return json(await updateRoutingRules(await readJson(request))); }); }
