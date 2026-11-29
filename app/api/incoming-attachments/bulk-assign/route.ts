import { checkOrigin, handleRoute, json, readJson } from "@/server/http";
import { bulkAssignIncomingAttachments } from "@/server/services/incoming.service";

export async function POST(request: Request) { return handleRoute(async () => { checkOrigin(request); return json(await bulkAssignIncomingAttachments(await readJson(request))); }); }
