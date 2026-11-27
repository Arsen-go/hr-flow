import { z } from "zod";
import { getApplicationAnalysis } from "@/server/services/analysis.service";
import { handleRoute, json } from "@/server/http";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => json(await getApplicationAnalysis(z.uuid().parse((await params).id))));
}
