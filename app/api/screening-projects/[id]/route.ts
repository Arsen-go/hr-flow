import { z } from "zod";
import { getProject, updateProject } from "@/server/services/project.service";
import { checkOrigin, handleRoute, json, readJson } from "@/server/http";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return handleRoute(async () => json(await getProject(z.uuid().parse((await context.params).id))));
}

export async function PATCH(request: Request, context: Context) {
  return handleRoute(async () => {
    checkOrigin(request);
    return json(await updateProject(z.uuid().parse((await context.params).id), await readJson(request)));
  });
}
