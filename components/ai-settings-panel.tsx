"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/primitives";

export function AiSettingsPanel({ initial }: { initial: { aiExternalEnabled: boolean; provider: "mock" | "gemini"; canManage: boolean } }) {
  const [enabled, setEnabled] = useState(initial.aiExternalEnabled);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  async function change() {
    const next = !enabled;
    if (next && !window.confirm("Authorize sending minimized extracted CV text and professional qualifications to Google Gemini for this company? Do not use real applicant data on a free API tier.")) return;
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/company/ai-settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aiExternalEnabled: next }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update AI settings");
      setEnabled(result.aiExternalEnabled); setMessage("AI processing settings updated.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update AI settings"); }
    finally { setSaving(false); }
  }
  return <Card className="mt-6 max-w-3xl p-6"><h2 className="font-bold">AI processing</h2><p className="mt-2 text-sm text-slate-600">Provider: {initial.provider === "gemini" ? "Google Gemini" : "Local mock"}. External processing: {initial.provider === "gemini" && enabled ? "enabled" : "disabled"}.</p><p className="mt-2 text-sm text-slate-500">Analysis starts only when a recruiter selects Analyze CV or Analyze All. Results support human review and never make a hiring decision.</p>{initial.provider === "gemini" && initial.canManage && <Button className="mt-4" variant="outline" onClick={() => void change()} disabled={saving}>{saving ? "Saving..." : enabled ? "Disable external processing" : "Authorize external processing"}</Button>}{initial.provider === "gemini" && !initial.canManage && <p className="mt-3 text-sm text-slate-500">An owner or admin manages external processing authorization.</p>}{message && <p role="status" className="mt-3 text-sm text-slate-700">{message}</p>}</Card>;
}
