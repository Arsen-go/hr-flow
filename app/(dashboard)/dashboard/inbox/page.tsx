import { PageHeader } from "@/components/page-header";
import { SmartInbox } from "@/components/smart-inbox";
import { requirePageMembership } from "@/server/services/page-access.service";

export default async function SmartInboxPage() {
  await requirePageMembership();
  return <SmartInbox />;
}
