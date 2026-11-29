import { z } from "zod";
import { checkOrigin, handleRoute, json, readJson } from "@/server/http";
import { assignIncomingAttachment } from "@/server/services/incoming.service";

type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context) { return handleRoute(async () => { checkOrigin(request); return json(await assignIncomingAttachment(z.uuid().parse((await context.params).id), await readJson(request))); }); }
