import { z } from "zod";
import { getProject } from "@/server/services/project.service";
import { uploadResume } from "@/server/services/resume.service";
import { MAX_CV_SIZE } from "@/server/services/resume-validation.service";
import { checkOrigin, handleRoute, HttpError, json } from "@/server/http";

type Context = { params: Promise<{ id: string }> };

async function readUpload(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) throw new HttpError(415, "Use multipart form data");
  const limit = MAX_CV_SIZE + 1024 * 1024;
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > limit) throw new HttpError(413, "File is too large");
  if (!request.body) throw new HttpError(400, "Missing upload body");
  const chunks: Uint8Array[] = [];
  const reader = request.body.getReader();
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) { await reader.cancel(); throw new HttpError(413, "File is too large"); }
    chunks.push(value);
  }
  const body = Buffer.concat(chunks.map(chunk => Buffer.from(chunk)), size);
  let form: FormData;
  try { form = await new Request(request.url, { method: "POST", headers: { "content-type": request.headers.get("content-type") ?? "" }, body }).formData(); }
  catch { throw new HttpError(400, "Invalid upload body"); }
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Select one PDF or DOCX file");
  if (file.size > MAX_CV_SIZE) throw new HttpError(413, "Each CV must be 10 MB or smaller");
  return { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) };
}

export async function POST(request: Request, context: Context) {
  return handleRoute(async () => {
    checkOrigin(request);
    const projectId = z.uuid().parse((await context.params).id);
    await getProject(projectId);
    const file = await readUpload(request);
    const result = await uploadResume(projectId, file.name, file.bytes);
    return json(result, result.result === "duplicate" ? 200 : 201);
  });
}
