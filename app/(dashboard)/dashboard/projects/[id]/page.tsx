import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { NewProjectForm } from "@/components/new-project-form";
import { AccessError } from "@/server/services/access.service";
import { getProject } from "@/server/services/project.service";
import { requirePageMembership } from "@/server/services/page-access.service";
import { CvApplicationsPanel } from "@/components/cv-applications-panel";
import { AiProjectPanel } from "@/components/ai-project-panel";
import { MAX_BATCH_SIZE, MAX_CV_SIZE } from "@/server/services/resume-validation.service";

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  await requirePageMembership();
  const { id } = await params;
  let project;
  try { project = await getProject(id); }
  catch (error) { if (error instanceof AccessError && error.status === 404) notFound(); throw error; }
  const query = await searchParams;
  return <><PageHeader eyebrow="Screening projects" title={project.name} description={`${project.jobTitle} · Created ${project.createdAt.toLocaleDateString("en", { timeZone: "UTC" })}`} />{query.created === "1" && <p role="status" className="mb-5 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Screening project created.</p>}<div className="space-y-6"><CvApplicationsPanel projectId={project.id} maxFileSize={MAX_CV_SIZE} maxBatchSize={MAX_BATCH_SIZE} active={project.status === "ACTIVE"} /><AiProjectPanel projectId={project.id} /><NewProjectForm project={project} /></div></>;
}
