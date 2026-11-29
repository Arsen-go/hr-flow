import { z } from "zod";
import { checkOrigin, handleRoute, json } from "@/server/http";
import { retryIncomingAttachment } from "@/server/services/incoming.service";

type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context) { return handleRoute(async () => { checkOrigin(request); return json(await retryIncomingAttachment(z.uuid().parse((await context.params).id)), 202); }); }
