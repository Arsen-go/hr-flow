import { z } from "zod";
import { getResumeFile } from "@/server/services/resume.service";
import { handleRoute } from "@/server/http";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const file = await getResumeFile(z.uuid().parse((await params).id));
    const safeName = file.originalFileName.replace(/[\r\n]/g, " ").replace(/[\\/"]/g, "_");
    const encodedName = encodeURIComponent(safeName);
    const preview = new URL(request.url).searchParams.get("preview") === "1" && file.mimeType === "application/pdf";
    return new Response(new Uint8Array(file.bytes), { headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(file.bytes.length),
      "Content-Disposition": `${preview ? "inline" : "attachment"}; filename="resume"; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      ...(preview ? { "Content-Security-Policy": "sandbox" } : {}),
    } });
  });
}
