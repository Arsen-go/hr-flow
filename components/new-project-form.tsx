"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Archive, RotateCcw, Save } from "lucide-react";
import type { ScreeningProject } from "@/generated/prisma/client";
import { screeningProjectSchema } from "@/lib/validations/project";
import { Button } from "@/components/ui/button";
import { Card, Input, Textarea } from "@/components/ui/primitives";

function lines(value: unknown) { return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").join("\n") : ""; }
function splitLines(value: FormDataEntryValue | null) { return String(value ?? "").split("\n").map(item => item.trim()).filter(Boolean); }

export function NewProjectForm({ project }: { project?: ScreeningProject }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState(project?.status ?? "ACTIVE");

  async function send(body: unknown, method: "POST" | "PATCH") {
    const response = await fetch(project ? `/api/screening-projects/${project.id}` : "/api/screening-projects", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.issues?.[0]?.message ?? data.error ?? "Could not save the project");
    return data as ScreeningProject;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice("");
    const form = new FormData(event.currentTarget);
    const input = {
      name: form.get("name"), jobTitle: form.get("jobTitle"), jobDescription: form.get("jobDescription"),
      requiredQualifications: splitLines(form.get("requiredQualifications")),
      preferredQualifications: splitLines(form.get("preferredQualifications")), status,
    };
    const result = screeningProjectSchema.safeParse(input);
    if (!result.success) { setError(result.error.issues[0]?.message ?? "Check the form fields."); return; }
    setPending(true);
    try {
      const saved = await send(result.data, project ? "PATCH" : "POST");
      if (project) { setNotice("Project updated."); router.refresh(); }
      else router.push(`/dashboard/projects/${saved.id}?created=1`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save the project"); }
    finally { setPending(false); }
  }

  async function toggleArchive() {
    if (!project) return;
    setPending(true); setError(""); setNotice("");
    const next = status === "ACTIVE" ? "ARCHIVED" : "ACTIVE";
    try { await send({ status: next }, "PATCH"); setStatus(next); setNotice(next === "ARCHIVED" ? "Project archived." : "Project restored."); router.refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not change status"); }
    finally { setPending(false); }
  }

  return <form onSubmit={save} className="grid gap-6 xl:grid-cols-[1fr_280px]"><div className="space-y-6">{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}{notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}<Card className="p-5 md:p-6"><h2 className="font-bold">Project details</h2><p className="mt-1 text-sm text-slate-500">This private project represents an existing vacancy.</p><div className="mt-5 grid gap-5 sm:grid-cols-2"><label className="text-sm font-semibold">Project name<Input name="name" className="mt-2" defaultValue={project?.name} required maxLength={160} /></label><label className="text-sm font-semibold">Existing job title<Input name="jobTitle" className="mt-2" defaultValue={project?.jobTitle} required maxLength={160} /></label></div></Card><Card className="p-5 md:p-6"><h2 className="font-bold">Job requirements</h2><p className="mt-1 text-sm text-slate-500">Enter the job description and reviewable qualifications.</p><label className="mt-5 block text-sm font-semibold">Job description<Textarea name="jobDescription" className="mt-2 min-h-52" defaultValue={project?.jobDescription} required minLength={20} maxLength={30000} /></label><div className="mt-5 grid gap-5 md:grid-cols-2"><label className="text-sm font-semibold">Required qualifications<span className="block text-xs font-normal text-slate-500">One per line</span><Textarea name="requiredQualifications" className="mt-2" defaultValue={lines(project?.requiredQualifications)} /></label><label className="text-sm font-semibold">Preferred qualifications<span className="block text-xs font-normal text-slate-500">One per line</span><Textarea name="preferredQualifications" className="mt-2" defaultValue={lines(project?.preferredQualifications)} /></label></div></Card></div><aside><Card className="sticky top-24 p-5"><h2 className="font-bold">Project status</h2><p className="mt-2 text-sm">{status === "ACTIVE" ? "Active" : "Archived"}</p><Button className="mt-6 w-full" disabled={pending}><Save size={16} />{pending ? "Saving..." : project ? "Save changes" : "Create screening project"}</Button>{project && <Button type="button" variant="outline" className="mt-3 w-full" disabled={pending} onClick={toggleArchive}>{status === "ACTIVE" ? <Archive size={16} /> : <RotateCcw size={16} />}{status === "ACTIVE" ? "Archive project" : "Restore project"}</Button>}<p className="mt-5 border-t pt-4 text-xs leading-5 text-slate-500">Private to your company. This does not publish a job posting.</p></Card></aside></form>;
}
