import { registerUser } from "@/server/services/auth.service";
import { checkOrigin, handleRoute, json, readJson } from "@/server/http";

export async function POST(request: Request) {
  return handleRoute(async () => {
    checkOrigin(request);
    const account = await registerUser(await readJson(request));
    return json(account, 201);
  });
}
