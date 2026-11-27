"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FileText, RefreshCw, RotateCcw, Trash2, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/primitives";

type ProcessingStatus = "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
type Application = {
  id: string; source: "MANUAL_UPLOAD" | "GMAIL"; createdAt: string;
  candidate: { fullName: string | null } | null;
  resume: { id: string; originalFileName: string; fileSize: number; mimeType: string; processingStatus: ProcessingStatus; processingError: string | null }; analysis: { status: ProcessingStatus | "OUTDATED"; provider: string } | null;
};
type UploadItem = { id: string; file: File; state: "ready" | "uploading" | "success" | "duplicate" | "failed"; progress: number; error?: string; queued?: boolean };

function sizeLabel(bytes: number) { return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`; }
function statusBadge(status: ProcessingStatus) {
  const tones = { PENDING: "amber", PROCESSING: "blue", COMPLETED: "green", FAILED: "red" } as const;
  return <Badge tone={tones[status]}>{status.charAt(0) + status.slice(1).toLowerCase()}</Badge>;
}

export function CvApplicationsPanel({ projectId, maxFileSize, maxBatchSize, active }: { projectId: string; maxFileSize: number; maxBatchSize: number; active: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedText, setSelectedText] = useState<{ name: string; text: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch(`/api/screening-projects/${projectId}/applications`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load applications");
      setApplications(await response.json()); setError("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load applications"); }
    finally { setLoading(false); }
  }, [projectId]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!applications.some(item => item.resume.processingStatus === "PENDING" || item.resume.processingStatus === "PROCESSING")) return;
    const timer = setInterval(() => { void refresh(); }, 3000);
    return () => clearInterval(timer);
  }, [applications, refresh]);

  function addFiles(files: FileList | File[]) {
    const incoming = Array.from(files);
    setItems(previous => {
      const room = Math.max(0, maxBatchSize - previous.length);
      const added = incoming.slice(0, room).map(file => {
        const validType = /\.(pdf|docx)$/i.test(file.name);
        const validSize = file.size > 0 && file.size <= maxFileSize;
        return { id: crypto.randomUUID(), file, state: validType && validSize ? "ready" : "failed", progress: 0, error: !validType ? "Only PDF and DOCX files are supported." : !validSize ? "File must be 10 MB or smaller." : undefined } as UploadItem;
      });
      if (incoming.length > room) setError(`Only ${maxBatchSize} files can be selected per batch.`);
      return [...previous, ...added];
    });
  }

  function updateItem(id: string, patch: Partial<UploadItem>) { setItems(previous => previous.map(item => item.id === id ? { ...item, ...patch } : item)); }
  function uploadOne(item: UploadItem) {
    return new Promise<void>(resolve => {
      updateItem(item.id, { state: "uploading", progress: 0, error: undefined });
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `/api/screening-projects/${projectId}/resumes`);
      xhr.responseType = "json";
      xhr.upload.onprogress = event => { if (event.lengthComputable) updateItem(item.id, { progress: Math.round(event.loaded / event.total * 100) }); };
      xhr.onload = () => {
        const data = xhr.response ?? {};
        if (xhr.status >= 200 && xhr.status < 300) updateItem(item.id, { state: data.result === "duplicate" ? "duplicate" : "success", progress: 100, queued: data.queued });
        else updateItem(item.id, { state: "failed", error: data.error ?? "Upload failed" });
        resolve();
      };
      xhr.onerror = () => { updateItem(item.id, { state: "failed", error: "Network error. Retry the upload." }); resolve(); };
      const form = new FormData(); form.append("file", item.file); xhr.send(form);
    });
  }
  async function startUpload() {
    const queue = items.filter(item => item.state === "ready" || (item.state === "failed" && item.file.size <= maxFileSize && /\.(pdf|docx)$/i.test(item.file.name)));
    if (!queue.length) return;
    setUploading(true); setError("");
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => { while (next < queue.length) { const item = queue[next++]; await uploadOne(item); } }));
    setUploading(false); await refresh();
  }
  async function viewText(application: Application) {
    try {
      const response = await fetch(`/api/applications/${application.id}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load extracted text");
      const detail = await response.json();
      setSelectedText({ name: application.resume.originalFileName, text: detail.resume.extractedText ?? "No extracted text is available yet." });
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load extracted text"); }
  }
  async function retry(resumeId: string) {
    try {
      const response = await fetch(`/api/resumes/${resumeId}/retry`, { method: "POST" });
      if (!response.ok) { const body = await response.json(); throw new Error(body.error ?? "Could not retry processing"); }
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not retry processing"); }
  }
  async function remove(application: Application) {
    if (!window.confirm(`Remove ${application.resume.originalFileName} from this project?`)) return;
    try {
      const response = await fetch(`/api/applications/${application.id}`, { method: "DELETE" });
      if (!response.ok) { const body = await response.json(); throw new Error(body.error ?? "Could not remove application"); }
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not remove application"); }
  }
  const totalBytes = items.reduce((sum, item) => sum + item.file.size, 0);
  const completedBytes = items.reduce((sum, item) => sum + item.file.size * (["success", "duplicate", "failed"].includes(item.state) ? 1 : item.progress / 100), 0);
  const overallProgress = totalBytes ? Math.round(completedBytes / totalBytes * 100) : 0;
  const counts = { success: items.filter(item => item.state === "success").length, duplicate: items.filter(item => item.state === "duplicate").length, failed: items.filter(item => item.state === "failed").length };

  return <><Card className="overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b p-5"><div><h2 className="font-bold">Applications</h2><p className="mt-1 text-sm text-slate-500">Original CVs and extracted text for human review. Use qualification analysis below for evidence-based review.</p></div><Button onClick={() => { setItems([]); setOpen(true); }} disabled={!active}><UploadCloud size={17} />Upload CVs</Button></div>{!active && <p className="px-5 pt-4 text-sm text-amber-700">Restore this project to upload CVs.</p>}{error && <p role="alert" className="m-5 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}{loading ? <p className="p-8 text-center text-sm text-slate-500">Loading applications...</p> : applications.length ? <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead className="border-b bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Original file", "Candidate", "Source", "Uploaded", "Size", "Processing", "Analysis", "Actions"].map(value => <th key={value} className="px-4 py-3">{value}</th>)}</tr></thead><tbody>{applications.map(application => <tr key={application.id} className="border-b last:border-0"><td className="px-4 py-4 font-semibold">{application.resume.originalFileName}</td><td className="px-4 py-4">{application.candidate?.fullName ?? "Unknown"}</td><td className="px-4 py-4">{application.source === "MANUAL_UPLOAD" ? "Manual upload" : "Gmail"}</td><td className="px-4 py-4 text-slate-500">{new Date(application.createdAt).toLocaleDateString("en")}</td><td className="px-4 py-4">{sizeLabel(application.resume.fileSize)}</td><td className="px-4 py-4">{statusBadge(application.resume.processingStatus)}{application.resume.processingError && <p className="mt-1 max-w-52 text-xs text-red-600">{application.resume.processingError}</p>}</td><td className="px-4 py-4 text-slate-500">{application.analysis?.status === "COMPLETED" && application.analysis.provider === "mock" ? "Mock preview" : application.analysis?.status.toLowerCase() ?? "Not analyzed"}</td><td className="px-4 py-4"><div className="flex gap-1"><a href={`/api/resumes/${application.resume.id}/file`} className="rounded-lg p-2 text-blue-700 hover:bg-blue-50" aria-label={`Download ${application.resume.originalFileName}`}><Download size={17} /></a><button onClick={() => void viewText(application)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`View text for ${application.resume.originalFileName}`}><FileText size={17} /></button>{application.resume.processingStatus === "FAILED" && <button onClick={() => void retry(application.resume.id)} className="rounded-lg p-2 text-blue-700 hover:bg-blue-50" aria-label={`Retry processing ${application.resume.originalFileName}`}><RotateCcw size={17} /></button>}<button onClick={() => void remove(application)} className="rounded-lg p-2 text-red-600 hover:bg-red-50" aria-label={`Remove ${application.resume.originalFileName}`}><Trash2 size={17} /></button></div></td></tr>)}</tbody></table></div> : <p className="p-8 text-center text-sm text-slate-500">No CVs have been uploaded to this project.</p>}</Card>
  {open && <div role="dialog" aria-modal="true" aria-label="Upload CVs" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><Card className="max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6"><div className="flex items-start justify-between"><div><h2 className="text-xl font-bold">Upload CVs</h2><p className="mt-1 text-sm text-slate-500">PDF or DOCX, up to {Math.round(maxFileSize / 1024 / 1024)} MB each and {maxBatchSize} files per batch.</p></div><button onClick={() => setOpen(false)} aria-label="Close upload dialog" disabled={uploading}><X size={20} /></button></div><input ref={input} type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple className="hidden" onChange={event => { if (event.target.files) addFiles(event.target.files); event.target.value = ""; }} /><div className={`mt-5 rounded-xl border-2 border-dashed p-8 text-center ${dragging ? "border-blue-500 bg-blue-50" : "border-slate-300"}`} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}><UploadCloud className="mx-auto text-blue-600" size={30} /><p className="mt-2 text-sm text-slate-600">Drag and drop files here</p><Button type="button" variant="outline" className="mt-3" onClick={() => input.current?.click()}>Choose files</Button></div>{items.length > 0 && <><div className="mt-5 flex justify-between text-sm"><span>Overall batch progress</span><strong>{overallProgress}%</strong></div><div className="mt-2 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600" style={{ width: `${overallProgress}%` }} /></div><div className="mt-4 max-h-52 divide-y overflow-y-auto rounded-lg border">{items.map(item => <div key={item.id} className="flex items-center gap-3 p-3 text-sm"><FileText size={17} className="shrink-0 text-slate-500" /><div className="min-w-0 flex-1"><p className="truncate font-medium">{item.file.name}</p><p className={item.state === "failed" ? "text-red-600" : "text-slate-500"}>{item.error ?? (item.state === "success" && item.queued === false ? "Uploaded; awaiting queue recovery" : item.state)}</p></div><span>{item.progress}%</span></div>)}</div><p className="mt-3 text-sm text-slate-500">Successful: {counts.success} · Duplicates: {counts.duplicate} · Failed: {counts.failed}</p></>}<div className="mt-6 flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)} disabled={uploading}>Close</Button><Button onClick={() => void startUpload()} disabled={uploading || !items.some(item => item.state === "ready" || (item.state === "failed" && item.file.size <= maxFileSize && /\.(pdf|docx)$/i.test(item.file.name)))}><RefreshCw size={16} />{uploading ? "Uploading..." : counts.failed ? "Upload / retry failed" : "Start upload"}</Button></div></Card></div>}
  {selectedText && <div role="dialog" aria-modal="true" aria-label="Extracted text" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><Card className="max-h-[90vh] w-full max-w-3xl overflow-y-auto p-6"><div className="flex justify-between gap-3"><div><h2 className="text-xl font-bold">Extracted text</h2><p className="mt-1 text-sm text-slate-500">{selectedText.name}</p></div><button onClick={() => setSelectedText(null)} aria-label="Close text preview"><X size={20} /></button></div><pre className="mt-5 whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-5 font-sans text-sm leading-6 text-slate-700">{selectedText.text}</pre></Card></div>}</>;
}
