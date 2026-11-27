import { Mail } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/primitives";

export function GmailIntegration() {
  return <><PageHeader title="Integrations" description="Connect CV collection sources when integrations become available." /><Card className="max-w-3xl p-8"><div className="flex items-center gap-4"><span className="grid size-12 place-items-center rounded-xl bg-red-50 text-red-600"><Mail size={23} /></span><div><h2 className="font-bold">Gmail</h2><p className="mt-1 text-sm text-slate-500">Disconnected · Gmail integration is planned for a later phase.</p></div></div></Card></>;
}
