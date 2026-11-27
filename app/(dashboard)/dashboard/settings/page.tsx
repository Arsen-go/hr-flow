import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/primitives";
import { requirePageMembership } from "@/server/services/page-access.service";
import { getAiSettings } from "@/server/services/analysis.service";
import { AiSettingsPanel } from "@/components/ai-settings-panel";

export default async function SettingsPage() {
  const member = await requirePageMembership();
  const aiSettings = await getAiSettings();
  return <><PageHeader title="Settings" description="Your account and workspace details." /><Card className="max-w-3xl p-6"><h2 className="font-bold">Personal profile</h2><dl className="mt-5 grid gap-5 text-sm sm:grid-cols-2"><div><dt className="text-slate-500">Full name</dt><dd className="mt-1 font-semibold">{member.user.name}</dd></div><div><dt className="mt-1 text-slate-500">Email</dt><dd className="mt-1 font-semibold">{member.user.email}</dd></div><div><dt className="text-slate-500">Company</dt><dd className="mt-1 font-semibold">{member.company.name}</dd></div><div><dt className="text-slate-500">Role</dt><dd className="mt-1 font-semibold">{member.role}</dd></div></dl><p className="mt-6 text-sm text-slate-500">Profile editing and team management are planned for a later phase.</p></Card><AiSettingsPanel initial={aiSettings} /></>;
}
