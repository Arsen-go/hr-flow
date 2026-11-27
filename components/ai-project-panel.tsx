"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge, Card } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";

type Status = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "OUTDATED";
type Item = { id: string; candidate: { fullName: string | null } | null; resume: { id: string; originalFileName: string; processingStatus: Status; extraction: { status: Status; errorMessage: string | null; provider: string; model: string } | null }; analysis: { status: Status; errorMessage: string | null; provider: string; model: string } | null };
type Progress = { total: number; analyzed: number; pending: number; failed: number; outdated: number; notAnalyzed: number };

export function AiProjectPanel({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<Item[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    const [applications, counts] = await Promise.all([
      fetch(`/api/screening-projects/${projectId}/applications`, { cache: "no-store" }),
      fetch(`/api/screening-projects/${projectId}/analysis/progress`, { cache: "no-store" }),
    ]);
    if (!applications.ok || !counts.ok) throw new Error("Could not load analysis progress");
    setItems(await applications.json()); setProgress(await counts.json()); setLoading(false);
  }, [projectId]);
  useEffect(() => { void refresh().catch(error => { setMessage(error.message); setLoading(false); }); }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => { void refresh().catch(() => {}); }, 5000);
    return () => clearInterval(timer);
  }, [refresh]);
  async function action(url: string, key: string) {
    setBusy(key); setMessage("");
    try {
      const response = await fetch(url, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Analysis could not be queued");
      setMessage(key.startsWith("reprocess-") ? "CV reprocessing queued. Existing analysis will be refreshed." : result.waitingForText ? `${result.queued} queued; ${result.waitingForText} waiting for document text.` : "Analysis queued. Results will appear here.");
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Analysis could not be queued"); }
    finally { setBusy(null); }
  }
  return <Card className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-5"><div><h2 className="font-bold">Qualification analysis</h2><p className="mt-1 text-sm text-slate-500">Evidence for human review. No scores or automatic decisions.</p></div><Button onClick={() => void action(`/api/screening-projects/${projectId}/analyze`, "all")} disabled={busy !== null || !items.length}>{busy === "all" ? "Queuing..." : "Analyze All"}</Button></div>{progress && <div className="flex flex-wrap gap-3 border-b p-5 text-sm text-slate-600"><span>Analyzed: {progress.analyzed}</span><span>Pending: {progress.pending}</span><span>Failed: {progress.failed}</span><span>Outdated: {progress.outdated}</span><span>Not analyzed: {progress.notAnalyzed}</span></div>}{message && <p role="status" className="px-5 pt-4 text-sm text-slate-700">{message}</p>}{items.length ? <div className="divide-y">{items.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5"><div><Link href={`/dashboard/applications/${item.id}`} className="font-semibold text-blue-700 hover:underline">{item.candidate?.fullName ?? item.resume.originalFileName}</Link><div className="mt-1 flex flex-wrap gap-2 text-xs"><Badge tone={item.resume.processingStatus === "COMPLETED" ? "green" : item.resume.processingStatus === "FAILED" ? "red" : "amber"}>Document: {item.resume.processingStatus.toLowerCase()}</Badge><Badge tone={item.resume.extraction?.status === "COMPLETED" ? "green" : item.resume.extraction?.status === "FAILED" ? "red" : "slate"}>CV extraction: {item.resume.extraction?.status.toLowerCase() ?? "not started"}{item.resume.extraction && ` · ${item.resume.extraction.provider}/${item.resume.extraction.model}${item.resume.extraction.provider === "mock" ? " simulated" : ""}`}</Badge><Badge tone={item.analysis?.status === "COMPLETED" ? "green" : item.analysis?.status === "FAILED" ? "red" : item.analysis?.status === "OUTDATED" ? "amber" : "slate"}>Analysis: {item.analysis?.status === "COMPLETED" && item.analysis.provider === "mock" ? "mock preview" : item.analysis?.status.toLowerCase() ?? "not started"}{item.analysis && ` · ${item.analysis.provider}/${item.analysis.model}`}</Badge></div>{(item.analysis?.errorMessage || item.resume.extraction?.errorMessage) && <p className="mt-1 text-xs text-red-700">{item.analysis?.errorMessage ?? item.resume.extraction?.errorMessage}</p>}</div><div className="flex gap-2"><Button size="sm" variant="outline" disabled={busy !== null || item.resume.processingStatus !== "COMPLETED" || item.resume.extraction?.status === "PROCESSING"} onClick={() => void action(`/api/resumes/${item.resume.id}/reprocess`, `reprocess-${item.id}`)}>Reprocess CV</Button>{item.analysis?.status === "FAILED" || item.analysis?.status === "OUTDATED" || item.resume.extraction?.status === "FAILED" ? <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void action(`/api/applications/${item.id}/analysis/retry`, item.id)}>Retry</Button> : <Button size="sm" variant="outline" disabled={busy !== null || item.resume.processingStatus !== "COMPLETED" || item.analysis?.status === "PROCESSING" || item.analysis?.status === "PENDING"} onClick={() => void action(`/api/applications/${item.id}/analyze`, item.id)}>{busy === item.id ? "Queuing..." : "Analyze CV"}</Button>}</div></div>)}</div> : <p className="p-6 text-sm text-slate-500">{loading ? "Loading applications..." : "Upload CVs to begin analysis."}</p>}</Card>;
}
