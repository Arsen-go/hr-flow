"use client";

import { useCallback, useEffect, useState } from "react";
import { Mail, RefreshCw, Unplug } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge, Card, Input } from "@/components/ui/primitives";

type Connection = { id: string; email: string; status: string; syncStatus: string; syncError: string | null; lastSuccessfulSyncAt: string | null; syncIntervalMinutes: number; initialSyncDays: number };
type Project = { id: string; name: string };
type Label = { id: string; name: string };
type Rule = { labelId: string; labelName: string; projectId: string };
type Settings = { syncIntervalMinutes: number; initialSyncDays: number; autoAnalyzeIncoming: boolean };

async function request<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error ?? "Request failed");
  return result as T;
}

export function GmailIntegration() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [settings, setSettings] = useState<Settings>({ syncIntervalMinutes: 5, initialSyncDays: 7, autoAnalyzeIncoming: false });
  const [canManage, setCanManage] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const connected = connections[0];

  const load = useCallback(async () => {
    try {
      const [status, projectResult, ruleResult, savedSettings] = await Promise.all([
        request<{ connections: Connection[]; canManage: boolean }>("/api/integrations/gmail"),
        request<Project[]>("/api/screening-projects?status=ACTIVE"),
        request<{ rules: Rule[] }>("/api/integrations/gmail/routing-rules"),
        request<Settings>("/api/integrations/gmail/settings"),
      ]);
      setConnections(status.connections); setCanManage(status.canManage); setProjects(projectResult); setRules(ruleResult.rules); setSettings(savedSettings);
      if (status.connections[0]?.status === "CONNECTED") {
        const response = await request<{ labels: Label[] }>("/api/integrations/gmail/labels");
        setLabels(response.labels);
      } else setLabels([]);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to load Gmail settings"); }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const state = new URLSearchParams(window.location.search).get("gmail");
    if (state) { setMessage(state === "connected" ? "Gmail account connected. Initial synchronization has been queued." : `Gmail connection: ${state.replaceAll("_", " ")}.`); window.history.replaceState({}, "", "/dashboard/integrations"); }
  }, []);

  async function action(name: string, run: () => Promise<void>) {
    setBusy(name); setMessage("");
    try { await run(); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Action failed"); }
    finally { setBusy(""); }
  }
  function addRule() { setRules(current => [...current, { labelId: "", labelName: "", projectId: "" }]); }
  function updateRule(index: number, patch: Partial<Rule>) { setRules(current => current.map((rule, i) => i === index ? { ...rule, ...patch } : rule)); }

  return <>
    <PageHeader title="Integrations" description="Connect your existing Gmail account and collect CV attachments in Smart Inbox." />
    {message && <p role="status" className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">{message}</p>}
    <div className="space-y-6">
      <Card className="max-w-4xl p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4"><span className="grid size-12 place-items-center rounded-xl bg-red-50 text-red-600"><Mail size={23} /></span><div><h2 className="font-bold">Gmail</h2><p className="mt-1 text-sm text-slate-500">{connected ? connected.email : "Connect the mailbox that already receives candidate CVs."}</p></div></div>
          {connected ? <Badge tone={connected.status === "CONNECTED" ? "green" : "amber"}>{connected.status === "CONNECTED" ? "Connected" : "Reconnect required"}</Badge> : <Badge>Disconnected</Badge>}
        </div>
        {connected && <div className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-600"><p>Sync: {connected.syncStatus.toLocaleLowerCase()} · Last successful sync: {connected.lastSuccessfulSyncAt ? new Date(connected.lastSuccessfulSyncAt).toLocaleString() : "Not yet synced"}</p>{connected.syncError && <p className="mt-1 text-red-700">{connected.syncError}</p>}</div>}
        <div className="mt-5 flex flex-wrap gap-2">
          {canManage && <Button disabled={!!busy} onClick={() => void action("connect", async () => { const result = await request<{ authorizationUrl: string }>("/api/integrations/gmail/authorize", "POST", {}); window.location.assign(result.authorizationUrl); })}>{connected ? "Reconnect Gmail" : "Connect Gmail"}</Button>}
          {connected && <>
            <Button variant="outline" disabled={!!busy || connected.status !== "CONNECTED"} onClick={() => void action("sync", async () => { await request("/api/integrations/gmail/sync", "POST", {}); setMessage("Gmail sync queued."); })}><RefreshCw size={16} />Sync Now</Button>
            {canManage && <Button variant="outline" disabled={!!busy} onClick={() => void action("disconnect", async () => { await request("/api/integrations/gmail", "DELETE", { connectionId: connected.id }); setRules([]); })}><Unplug size={16} />Disconnect</Button>}
          </>}
        </div>
        <p className="mt-5 text-sm leading-6 text-slate-600">HireFlow requests Gmail read-only access to find recent messages with PDF or DOCX attachments, read message sender, subject, date and labels, and download supported CV attachments. It does not send, modify, delete, or label email. Email bodies are not saved.</p>
      </Card>

      {connected && <>
        <Card className="max-w-4xl p-6 sm:p-8"><h2 className="font-bold">Synchronization and processing</h2><p className="mt-1 text-sm text-slate-500">Initial sync searches only the selected recent date range. Later syncs use Gmail history.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-sm font-medium">Automatic sync interval (minutes)<Input className="mt-1" type="number" min={1} max={60} value={settings.syncIntervalMinutes} onChange={event => setSettings({ ...settings, syncIntervalMinutes: Number(event.target.value) })} /></label><label className="text-sm font-medium">Initial lookback (days)<Input className="mt-1" type="number" min={1} max={365} value={settings.initialSyncDays} onChange={event => setSettings({ ...settings, initialSyncDays: Number(event.target.value) })} /></label></div>
          <label className="mt-5 flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" checked={settings.autoAnalyzeIncoming} onChange={event => setSettings({ ...settings, autoAnalyzeIncoming: event.target.checked })} /><span><strong>Automatically analyze assigned CVs</strong><span className="mt-1 block text-slate-500">Disabled by default. Uses the existing AI provider and company external-processing authorization.</span></span></label>
          {canManage && <Button className="mt-5" variant="outline" disabled={!!busy} onClick={() => void action("settings", async () => { await request("/api/integrations/gmail/settings", "PATCH", settings); setMessage("Gmail settings saved."); })}>Save settings</Button>}
        </Card>

        <Card className="max-w-4xl p-6 sm:p-8"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-bold">Gmail label routing</h2><p className="mt-1 text-sm text-slate-500">A single active project match assigns automatically. Conflicting matches stay in Smart Inbox for review.</p></div>{canManage && <Button variant="outline" onClick={addRule}>Add routing rule</Button>}</div>
          {rules.length ? <div className="mt-5 space-y-3">{rules.map((rule, index) => <div key={`${rule.labelId}-${index}`} className="flex flex-wrap items-center gap-2"><select className="h-10 min-w-48 flex-1 rounded-lg border bg-white px-3 text-sm" value={rule.labelId} onChange={event => { const label = labels.find(item => item.id === event.target.value); updateRule(index, { labelId: event.target.value, labelName: label?.name ?? "" }); }}><option value="">Select Gmail label</option>{labels.map(label => <option key={label.id} value={label.id}>{label.name}</option>)}</select><span aria-hidden="true">→</span><select className="h-10 min-w-48 flex-1 rounded-lg border bg-white px-3 text-sm" value={rule.projectId} onChange={event => updateRule(index, { projectId: event.target.value })}><option value="">Select active project</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select>{canManage && <Button variant="ghost" onClick={() => setRules(rules.filter((_, i) => i !== index))}>Remove</Button>}</div>)}</div> : <p className="mt-4 text-sm text-slate-500">No label rules yet. Gmail labels are optional; unmatched CVs appear unassigned in Smart Inbox.</p>}
          {canManage && <Button className="mt-5" variant="outline" disabled={!!busy} onClick={() => void action("rules", async () => { await request("/api/integrations/gmail/routing-rules", "PUT", { rules: rules.filter(rule => rule.labelId && rule.projectId) }); setMessage("Routing rules saved."); })}>Save routing rules</Button>}
        </Card>
      </>}
    </div>
  </>;
}
