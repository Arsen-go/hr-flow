import { z } from "zod";
import { reprocessResume } from "@/server/services/analysis.service";
import { checkOrigin, handleRoute, json } from "@/server/http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => { checkOrigin(request); return json(await reprocessResume(z.uuid().parse((await params).id)), 202); });
}
