import Link from "next/link";
import { ArrowUpRight, BriefcaseBusiness, FileText, Inbox, Mail, Plus } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/primitives";
import { listProjects, projectStats } from "@/server/services/project.service";
import { requirePageMembership } from "@/server/services/page-access.service";

export default async function DashboardPage() {
  const member = await requirePageMembership();
  const [stats, projects] = await Promise.all([projectStats(), listProjects("ACTIVE")]);
  const firstName = member.user.name.split(" ")[0];
  const cards = [
    ["Active projects", stats.active, BriefcaseBusiness],
    ["Archived projects", stats.archived, BriefcaseBusiness],
    ["Total CVs", stats.cvs, FileText],
    ["Parsed CVs", stats.processed, FileText],
    ["Analyzed applications", stats.analyzed, Inbox],
    ["Pending analyses", stats.pendingAnalysis, Inbox],
    ["Failed analyses", stats.failedAnalysis, Inbox],
  ] as const;
  return <><PageHeader title={`Welcome, ${firstName}`} description="Your private screening workspace." actions={<Button asChild><Link href="/dashboard/projects/new"><Plus size={17} />New project</Link></Button>} /><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([label, value, Icon]) => <Card key={label}><CardContent><span className="grid size-10 place-items-center rounded-lg bg-blue-50 text-blue-700"><Icon size={19} /></span><p className="mt-5 text-3xl font-bold">{value}</p><p className="mt-1 text-sm font-medium text-slate-700">{label}</p></CardContent></Card>)}</div><div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_.8fr]"><Card><div className="flex items-center justify-between border-b p-5"><div><h2 className="font-bold">Active screening projects</h2><p className="mt-1 text-sm text-slate-500">Existing external vacancies, visible only to your company.</p></div><Button asChild variant="ghost" size="sm"><Link href="/dashboard/projects">View all</Link></Button></div>{projects.length ? <div className="divide-y">{projects.slice(0, 5).map(project => <Link key={project.id} href={`/dashboard/projects/${project.id}`} className="flex items-center justify-between p-5 hover:bg-slate-50"><div><p className="font-semibold">{project.name}</p><p className="mt-1 text-sm text-slate-500">{project.jobTitle}</p></div><ArrowUpRight size={18} className="text-slate-400" /></Link>)}</div> : <div className="p-8 text-center text-sm text-slate-500">No screening projects yet. Create one to organize an existing vacancy.</div>}</Card><div className="space-y-6"><Card className="p-5"><div className="flex items-center gap-3"><Mail className="text-red-500" size={22} /><div><h2 className="font-bold">Gmail disconnected</h2><p className="text-sm text-slate-500">Gmail integration is planned for a later phase.</p></div></div></Card><Card className="p-5"><h2 className="font-bold">CV collection</h2><p className="mt-2 text-sm text-slate-500">{stats.cvs ? `${stats.cvs} CV applications have been collected. ${stats.processed} have extracted text.` : "No CVs have been collected. Upload them from a screening project."}</p></Card></div></div></>;
}
