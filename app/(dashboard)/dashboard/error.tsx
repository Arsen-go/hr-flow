"use client";

import { Button } from "@/components/ui/button";

export default function DashboardError({ reset }: { reset: () => void }) {
  return <div className="grid min-h-[60vh] place-items-center text-center"><div><h1 className="text-xl font-bold">Workspace could not be loaded</h1><p className="mt-2 text-sm text-slate-500">Check the database connection, then try again.</p><Button className="mt-5" onClick={reset}>Try again</Button></div></div>;
}
