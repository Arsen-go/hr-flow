import { handleRoute, json } from "@/server/http";
import { listIncomingAttachments } from "@/server/services/incoming.service";

export async function GET(request: Request) { return handleRoute(async () => json(await listIncomingAttachments(new URL(request.url).searchParams))); }
