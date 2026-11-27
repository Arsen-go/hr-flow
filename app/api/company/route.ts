import { getCompany, updateCompany } from "@/server/services/company.service";
import { checkOrigin, handleRoute, json, readJson } from "@/server/http";

export async function GET() {
  return handleRoute(async () => json(await getCompany()));
}

export async function PATCH(request: Request) {
  return handleRoute(async () => {
    checkOrigin(request);
    return json(await updateCompany(await readJson(request)));
  });
}
