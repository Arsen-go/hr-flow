import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/server/db";
import { requirePageMembership } from "@/server/services/page-access.service";

export default async function CandidatePage({ params }: { params: Promise<{ id: string }> }) {
  const member = await requirePageMembership();
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) notFound();
  const application = await db().application.findFirst({ where: { candidateId: id.data, companyId: member.companyId }, orderBy: { createdAt: "desc" }, select: { id: true } });
  if (!application) notFound();
  redirect(`/dashboard/applications/${application.id}`);
}
