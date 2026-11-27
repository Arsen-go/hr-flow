import { DashboardShell } from "@/components/dashboard-shell";
import { requirePageMembership } from "@/server/services/page-access.service";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const member = await requirePageMembership();
  return <DashboardShell name={member.user.name} company={member.company.name} role={member.role}>{children}</DashboardShell>;
}
