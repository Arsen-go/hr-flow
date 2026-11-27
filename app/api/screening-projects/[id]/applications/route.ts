import { z } from "zod";
import { listProjectApplications } from "@/server/services/resume.service";
import { handleRoute, json } from "@/server/http";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => json(await listProjectApplications(z.uuid().parse((await params).id))));
}
