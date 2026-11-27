import "server-only";
import { redirect } from "next/navigation";
import { AccessError, requireMembership } from "@/server/services/access.service";

export async function requirePageMembership() {
  try { return await requireMembership(); }
  catch (error) { if (error instanceof AccessError && error.status === 401) redirect("/login"); throw error; }
}
