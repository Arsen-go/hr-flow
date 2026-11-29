"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, ExternalLink, RefreshCw, Search } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge, Card, Input } from "@/components/ui/primitives";

type Project = { id: string; name: string };
type Item = {
  id: string; originalFileName: string; mimeType: string; fileSize: number; assignmentStatus: string; routingMethod: string | null; assignmentReason: string | null; matchedLabelIds: unknown;
  email: { sender: string; subject: string; receivedAt: string; labelIds: unknown; connection: { email: string } };
  project: Project | null;
  resume: { id: string; processingStatus: string; processingError: string | null; candidate: { fullName: string | null } | null } | null;
  applicationId?: string | null;
};
type Payload = { items: Item[]; projects: Project[]; allProjects: Project[]; page: number; totalFiltered: number; hasMore: boolean; stats: { total: number; automaticallyAssigned: number; unassigned: number; manuallyAssigned: number; failedProcessing: number } };
type Detail = Item & { email: Item["email"] & { gmailMessageId: string }; resume: (NonNullable<Item["resume"]> & { extractedText: string | null; extraction?: { status: string; structuredData: unknown } | null }) | null };
type GmailLabel = { id: string; name: string };

async function api<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(value.error ?? "Request failed");
  return value as T;
}

const statusTone = (status: string): "slate" | "green" | "amber" | "red" | "blue" => status === "AUTO_ASSIGNED" || status === "MANUALLY_ASSIGNED" ? "green" : status === "NEEDS_REVIEW" ? "amber" : status === "FAILED" ? "red" : status === "PROCESSING" ? "blue" : "slate";

export function SmartInbox() {
  const [data, setData] = useState<Payload | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [labels, setLabels] = useState<GmailLabel[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [targetProject, setTargetProject] = useState("");
  const [status, setStatus] = useState("ALL");
  const [projectId, setProjectId] = useState("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (status !== "ALL") params.set("status", status);
    if (projectId !== "ALL") params.set("projectId", projectId);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (appliedQuery) params.set("q", appliedQuery);
    params.set("page", String(page));
    const result = await api<Payload>(`/api/incoming-attachments?${params.toString()}`);
    setData(result);
    setSelected(current => current.filter(id => result.items.some(item => item.id === id)));
  }, [status, projectId, from, to, appliedQuery, page]);

  useEffect(() => { void load().catch(error => setMessage(error instanceof Error ? error.message : "Unable to load Smart Inbox")); }, [load]);
  useEffect(() => { void api<{ labels: GmailLabel[] }>("/api/integrations/gmail/labels").then(result => setLabels(result.labels)).catch(() => {}); }, []);

  async function action(name: string, run: () => Promise<void>) {
    setBusy(name); setMessage("");
    try { await run(); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Action failed"); }
    finally { setBusy(""); }
  }
  async function assign(ids: string[]) {
    if (!targetProject) throw new Error("Choose a screening project first");
    if (ids.length === 1) await api(`/api/incoming-attachments/${ids[0]}/assign`, "POST", { projectId: targetProject });
    else await api("/api/incoming-attachments/bulk-assign", "POST", { attachmentIds: ids, projectId: targetProject });
    setSelected([]); setMessage(ids.length === 1 ? "CV assigned." : "Bulk assignment completed.");
    if (detail && ids.includes(detail.id)) setDetail(null);
  }
  async function openDetail(id: string) { try { setDetail(await api<Detail>(`/api/incoming-attachments/${id}`)); } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to load CV details"); } }

  const labelNames = useMemo(() => new Map(labels.map(label => [label.id, label.name])), [labels]);
  const rows = data?.items ?? [];

  return <>
    <PageHeader title="Smart Inbox" description="Review CV attachments collected from connected Gmail accounts, assign projects, and track document processing." actions={<Button variant="outline" disabled={!!busy} onClick={() => void action("sync", async () => { await api("/api/integrations/gmail/sync", "POST", {}); setMessage("Gmail sync queued."); })}><RefreshCw size={16} />Sync Now</Button>} />
    {message && <p role="status" className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">{message}</p>}
    <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[
      ["Total received CVs", data?.stats.total ?? 0], ["Automatically assigned", data?.stats.automaticallyAssigned ?? 0], ["Unassigned", data?.stats.unassigned ?? 0], ["Manually assigned", data?.stats.manuallyAssigned ?? 0], ["Failed processing", data?.stats.failedProcessing ?? 0],
    ].map(([name, value]) => <Card key={name} className="p-4"><p className="text-2xl font-bold">{value}</p><p className="mt-1 text-xs text-slate-500">{name}</p></Card>)}</div>

    <Card className="overflow-hidden">
      <div className="grid gap-3 border-b p-4 md:grid-cols-6">
        <form className="flex gap-2 md:col-span-2" onSubmit={event => { event.preventDefault(); setPage(0); setAppliedQuery(query.trim()); }}><Input aria-label="Search Smart Inbox" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search name, file, sender, subject" /><Button type="submit" size="icon" aria-label="Search"><Search size={17} /></Button></form>
        <select aria-label="Assignment status" className="h-11 rounded-lg border bg-white px-3 text-sm" value={status} onChange={event => { setPage(0); setStatus(event.target.value); }}><option value="ALL">All statuses</option>{["PENDING", "PROCESSING", "AUTO_ASSIGNED", "NEEDS_REVIEW", "MANUALLY_ASSIGNED", "FAILED", "IGNORED"].map(item => <option key={item}>{item}</option>)}</select>
        <select aria-label="Assigned project filter" className="h-11 rounded-lg border bg-white px-3 text-sm" value={projectId} onChange={event => { setPage(0); setProjectId(event.target.value); }}><option value="ALL">All projects</option>{data?.allProjects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select>
        <Input aria-label="Received from date" type="date" value={from} onChange={event => { setPage(0); setFrom(event.target.value); }} />
        <Input aria-label="Received to date" type="date" value={to} onChange={event => { setPage(0); setTo(event.target.value); }} />
      </div>
      {selected.length > 0 && <div className="flex flex-wrap items-center gap-2 border-b bg-blue-50/50 p-3"><span className="mr-2 text-sm text-slate-600">{selected.length} selected</span><select aria-label="Bulk assignment project" className="h-9 rounded-lg border bg-white px-2 text-sm" value={targetProject} onChange={event => setTargetProject(event.target.value)}><option value="">Choose project</option>{data?.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select><Button size="sm" disabled={!!busy || !targetProject} onClick={() => void action("bulk-assign", () => assign(selected))}>Assign selected</Button></div>}
      <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-sm"><thead className="border-b bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="w-10 px-3 py-3"><input type="checkbox" aria-label="Select all visible CVs" checked={rows.length > 0 && rows.every(row => selected.includes(row.id))} onChange={event => setSelected(event.target.checked ? [...new Set([...selected, ...rows.map(row => row.id)])] : selected.filter(id => !rows.some(row => row.id === id)))} /></th>{["CV", "From", "Received", "Gmail labels", "Document", "Assignment", "Project", "Actions"].map(name => <th key={name} className="px-3 py-3">{name}</th>)}</tr></thead><tbody className="divide-y">{rows.map(item => <tr key={item.id} className="align-top"><td className="px-3 py-4"><input type="checkbox" aria-label={`Select ${item.originalFileName}`} checked={selected.includes(item.id)} onChange={event => setSelected(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} /></td><td className="max-w-60 px-3 py-4"><button className="text-left font-semibold text-blue-700 hover:underline" onClick={() => void openDetail(item.id)}>{item.resume?.candidate?.fullName || item.originalFileName}</button><p className="mt-1 break-all text-xs text-slate-500">{item.originalFileName}</p><p className="mt-1 max-w-56 truncate text-xs text-slate-500">{item.email.subject || "(no subject)"}</p></td><td className="px-3 py-4">{item.email.sender}<p className="mt-1 text-xs text-slate-400">{item.email.connection.email}</p></td><td className="whitespace-nowrap px-3 py-4">{new Date(item.email.receivedAt).toLocaleString()}</td><td className="max-w-40 px-3 py-4"><div className="flex flex-wrap gap-1">{(Array.isArray(item.email.labelIds) ? item.email.labelIds : []).filter((id): id is string => typeof id === "string" && labelNames.has(id)).slice(0, 4).map(id => <Badge key={id} tone="slate">{labelNames.get(id)}</Badge>)}</div></td><td className="px-3 py-4"><Badge tone={item.resume?.processingStatus === "COMPLETED" ? "green" : item.resume?.processingStatus === "FAILED" || item.assignmentStatus === "FAILED" ? "red" : "amber"}>{item.resume?.processingStatus?.toLowerCase() ?? (item.assignmentStatus === "FAILED" ? "failed" : "pending")}</Badge></td><td className="px-3 py-4"><Badge tone={statusTone(item.assignmentStatus)}>{item.assignmentStatus.toLowerCase().replaceAll("_", " ")}</Badge><p className="mt-1 max-w-48 text-xs text-slate-500">{item.assignmentReason}</p></td><td className="px-3 py-4">{item.project?.name ?? "Unassigned"}</td><td className="px-3 py-4"><div className="flex flex-wrap gap-1"><Button size="sm" variant="outline" onClick={() => void openDetail(item.id)}>Review</Button>{item.resume?.processingStatus === "FAILED" || item.assignmentStatus === "FAILED" ? <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void action(`retry-${item.id}`, async () => { await api(`/api/incoming-attachments/${item.id}/retry`, "POST"); })}>Retry</Button> : null}{item.assignmentStatus !== "IGNORED" && <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => void action(`ignore-${item.id}`, async () => { await api(`/api/incoming-attachments/${item.id}`, "PATCH", { action: "ignore" }); if (detail?.id === item.id) setDetail(null); })}><Archive size={14} />Ignore</Button>}</div></td></tr>)}</tbody></table></div>
      {rows.length === 0 && <p className="p-10 text-center text-sm text-slate-500">{data ? "No incoming CVs match these filters." : "Loading Smart Inbox…"}</p>}
      {data && <div className="flex items-center justify-between border-t p-4 text-sm text-slate-500"><span>{data.totalFiltered ? `Showing ${page * 100 + 1}–${page * 100 + rows.length} of ${data.totalFiltered}` : "No matching CVs"}</span><div className="flex gap-2"><Button size="sm" variant="outline" disabled={page === 0 || !!busy} onClick={() => setPage(current => Math.max(0, current - 1))}>Previous</Button><Button size="sm" variant="outline" disabled={!data.hasMore || !!busy} onClick={() => setPage(current => current + 1)}>Next</Button></div></div>}
    </Card>

    {detail && <Card className="mt-6 p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{detail.resume?.candidate?.fullName || detail.originalFileName}</h2><p className="mt-1 text-sm text-slate-500">{detail.email.sender} · {new Date(detail.email.receivedAt).toLocaleString()}</p><p className="mt-1 text-sm text-slate-600">Subject: {detail.email.subject || "(no subject)"}</p><p className="mt-1 text-xs text-slate-500">Source account: {detail.email.connection.email}</p></div><Button variant="ghost" onClick={() => setDetail(null)}>Close</Button></div>
      <div className="mt-4 flex flex-wrap items-center gap-2"><Badge tone={statusTone(detail.assignmentStatus)}>{detail.assignmentStatus.toLocaleLowerCase().replaceAll("_", " ")}</Badge><span className="text-sm text-slate-600">{detail.assignmentReason}</span>{detail.resume && <a className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700 hover:underline" href={`/api/resumes/${detail.resume.id}/file`} target="_blank" rel="noreferrer">Open original CV <ExternalLink size={14} /></a>}{detail.applicationId && <Link className="text-sm font-semibold text-blue-700 hover:underline" href={`/dashboard/applications/${detail.applicationId}`}>Open application review</Link>}</div>
      <p className="mt-3 text-xs text-slate-500">Gmail labels: {(Array.isArray(detail.email.labelIds) ? detail.email.labelIds : []).filter((id): id is string => typeof id === "string").map(id => labelNames.get(id) ?? id).join(", ") || "None"}</p>
      {detail.resume?.processingError && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{detail.resume.processingError}</p>}
      {detail.mimeType === "application/pdf" && detail.resume && <iframe src={`/api/resumes/${detail.resume.id}/file?preview=1`} title="Original CV preview" className="mt-5 h-[500px] w-full rounded-lg border" />}
      {detail.resume?.extractedText && <section className="mt-5"><h3 className="font-semibold">Extracted document text</h3><pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-4 font-sans text-sm leading-6 text-slate-700">{detail.resume.extractedText}</pre></section>}
      {!detail.resume?.extractedText && <p className="mt-5 text-sm text-slate-500">Document text is {detail.resume?.processingStatus?.toLowerCase() ?? "not available"}.</p>}
      </Card>}
  </>;
}
