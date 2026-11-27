import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";
import { listProjects } from "@/server/services/project.service";
import { requirePageMembership } from "@/server/services/page-access.service";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; created?: string }> }) {
  await requirePageMembership();
  const params = await searchParams;
  const status = params.status === "ARCHIVED" ? "ARCHIVED" : params.status === "ACTIVE" ? "ACTIVE" : undefined;
  const projects = await listProjects(status);
  const q = (params.q ?? "").trim().toLowerCase();
  const visible = projects.filter(project => project.name.toLowerCase().includes(q) || project.jobTitle.toLowerCase().includes(q));
  return <><PageHeader title="Screening projects" description="Organize private screening for existing external vacancies." actions={<Button asChild><Link href="/dashboard/projects/new"><Plus size={17} />New project</Link></Button>} />{params.created === "1" && <p role="status" className="mb-5 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Screening project created.</p>}<Card><form className="flex flex-col gap-3 border-b p-4 sm:flex-row"><input name="q" defaultValue={params.q ?? ""} placeholder="Search projects..." className="h-10 flex-1 rounded-lg border px-3 text-sm" /><select name="status" defaultValue={status ?? "ALL"} className="h-10 rounded-lg border bg-white px-3 text-sm"><option value="ALL">All projects</option><option value="ACTIVE">Active</option><option value="ARCHIVED">Archived</option></select><Button>Search</Button></form>{visible.length ? <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Project", "Job title", "Status", "CVs", "Updated"].map(label => <th key={label} className="px-5 py-3">{label}</th>)}</tr></thead><tbody>{visible.map(project => <tr key={project.id} className="border-b last:border-0"><td className="px-5 py-4"><Link href={`/dashboard/projects/${project.id}`} className="font-semibold text-blue-700 hover:underline">{project.name}</Link></td><td className="px-5 py-4">{project.jobTitle}</td><td className="px-5 py-4">{project.status === "ACTIVE" ? "Active" : "Archived"}</td><td className="px-5 py-4">{project._count.applications}</td><td className="px-5 py-4 text-slate-500">{project.updatedAt.toLocaleDateString("en", { timeZone: "UTC" })}</td></tr>)}</tbody></table></div> : <p className="p-8 text-center text-sm text-slate-500">No projects found.</p>}</Card></>;
}
