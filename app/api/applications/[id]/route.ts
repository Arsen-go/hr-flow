import { z } from "zod";
import { NextResponse } from "next/server";
import { deleteApplication, getApplication } from "@/server/services/resume.service";
import { checkOrigin, handleRoute, json } from "@/server/http";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  return handleRoute(async () => json(await getApplication(z.uuid().parse((await context.params).id))));
}

export async function DELETE(request: Request, context: Context) {
  return handleRoute(async () => {
    checkOrigin(request);
    await deleteApplication(z.uuid().parse((await context.params).id));
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  });
}
