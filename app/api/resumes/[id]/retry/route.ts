import { z } from "zod";
import { retryResume } from "@/server/services/resume.service";
import { checkOrigin, handleRoute, json } from "@/server/http";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    checkOrigin(request);
    return json(await retryResume(z.uuid().parse((await params).id)), 202);
  });
}
