import Link from "next/link";
import { Layers3 } from "lucide-react";
import { appConfig } from "@/lib/config";

export function Brand({ compact = false }: { compact?: boolean }) {
  return <Link href="/" className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900"><span className="grid size-9 place-items-center rounded-lg bg-blue-600 text-white"><Layers3 size={19} /></span>{!compact && appConfig.name}</Link>;
}
