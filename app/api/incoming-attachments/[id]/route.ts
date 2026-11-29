import { z } from "zod";
import { checkOrigin, handleRoute, HttpError, json, readJson } from "@/server/http";
import { getIncomingAttachment, ignoreIncomingAttachment } from "@/server/services/incoming.service";

type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) { return handleRoute(async () => json(await getIncomingAttachment(z.uuid().parse((await context.params).id)))); }
export async function PATCH(request: Request, context: Context) { return handleRoute(async () => { checkOrigin(request); const body = await readJson(request); if ((body as { action?: string })?.action !== "ignore") throw new HttpError(400, "Unsupported action"); return json(await ignoreIncomingAttachment(z.uuid().parse((await context.params).id))); }); }
