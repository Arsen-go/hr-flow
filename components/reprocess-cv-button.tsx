"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function ReprocessCvButton({ resumeId, status }: { resumeId: string; status: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (status !== "PENDING" && status !== "PROCESSING") return;
    const timer = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(timer);
  }, [router, status]);
  async function reprocess() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/resumes/${resumeId}/reprocess`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not reprocess CV");
      setMessage(result.queued ? "CV reprocessing queued." : "CV reprocessing is pending queue recovery.");
      router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not reprocess CV"); }
    finally { setBusy(false); }
  }
  return <div className="mt-4"><Button size="sm" variant="outline" onClick={() => void reprocess()} disabled={busy || status === "PROCESSING"}>{busy ? "Queuing..." : "Reprocess CV"}</Button>{message && <p role="status" className="mt-2 text-xs text-slate-600">{message}</p>}</div>;
}
