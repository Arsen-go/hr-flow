import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AccessError } from "@/server/services/access.service";
import { RegistrationConflictError } from "@/server/services/auth.service";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function readJson(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 65536) throw new HttpError(413, "Request is too large");
  try { return await request.json() as unknown; } catch { throw new HttpError(400, "Invalid JSON body"); }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function checkOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  try {
    const source = new URL(origin);
    const host = request.headers.get("host") ?? new URL(request.url).host;
    const protocol = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? new URL(request.url).protocol.slice(0, -1);
    if (!(["http:", "https:"].includes(source.protocol)) || source.host !== host || source.protocol !== `${protocol}:`) throw new Error("Origin mismatch");
  } catch { throw new HttpError(403, "Invalid request origin"); }
}

export async function handleRoute(action: () => Promise<Response>) {
  try { return await action(); }
  catch (error) {
    if (error instanceof AccessError || error instanceof HttpError) return json({ error: error.message }, error.status);
    if (error instanceof RegistrationConflictError) return json({ error: "An account with this email already exists" }, 409);
    if (error instanceof ZodError) return json({ error: "Validation failed", issues: error.issues.map(issue => ({ path: issue.path.join("."), message: issue.message })) }, 400);
    console.error("Request failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "An unexpected error occurred" }, 500);
  }
}
