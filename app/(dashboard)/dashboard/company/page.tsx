import { PageHeader } from "@/components/page-header";
import { CompanyForm } from "@/components/company-form";
import { getCompany } from "@/server/services/company.service";
import { requirePageMembership } from "@/server/services/page-access.service";

export default async function CompanyPage() {
  await requirePageMembership();
  const company = await getCompany();
  return <><PageHeader title="Company profile" description="Manage information visible to members of your workspace." /><CompanyForm company={company} role={company.role} /></>;
}
