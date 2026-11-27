import { createProject, listProjects } from "@/server/services/project.service";
import { checkOrigin, handleRoute, HttpError, json, readJson } from "@/server/http";

export async function GET(request: Request) {
  return handleRoute(async () => {
    const value = new URL(request.url).searchParams.get("status");
    if (value && value !== "ACTIVE" && value !== "ARCHIVED") throw new HttpError(400, "Invalid status");
    return json(await listProjects(value === "ACTIVE" || value === "ARCHIVED" ? value : undefined));
  });
}

export async function POST(request: Request) {
  return handleRoute(async () => {
    checkOrigin(request);
    return json(await createProject(await readJson(request)), 201);
  });
}
