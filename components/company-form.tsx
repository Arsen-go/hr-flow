"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { Company, CompanyRole } from "@/generated/prisma/client";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Input } from "@/components/ui/primitives";
import { companyUpdateSchema } from "@/lib/validations/company";

export function CompanyForm({ company, role }: { company: Company; role: CompanyRole }) {
  const router = useRouter();
  const editable = role === "OWNER" || role === "ADMIN";
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage("");
    const form = new FormData(event.currentTarget);
    const input = { name: form.get("name"), website: form.get("website") || null, industry: form.get("industry") || null, country: form.get("country") || null, timezone: form.get("timezone") };
    const parsed = companyUpdateSchema.safeParse(input);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check the fields."); return; }
    setPending(true);
    try {
      const response = await fetch("/api/company", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      if (!response.ok) { const body = await response.json(); throw new Error(body.issues?.[0]?.message ?? body.error ?? "Could not save company"); }
      setMessage("Company profile saved."); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save company"); }
    finally { setPending(false); }
  }
  return <Card className="max-w-4xl p-5 md:p-7"><div className="flex items-center gap-4 border-b pb-6"><span className="grid size-16 place-items-center rounded-xl bg-slate-100 text-slate-500"><Building2 size={27} /></span><div><h2 className="font-bold">{company.name}</h2><p className="mt-1 text-sm text-slate-500">{role.toLowerCase()} access · Team invitations are planned for a later phase.</p></div></div><form onSubmit={save} className="mt-6 grid gap-5 sm:grid-cols-2"><label className="text-sm font-semibold">Company name<Input name="name" className="mt-2" defaultValue={company.name} disabled={!editable} required /></label><label className="text-sm font-semibold">Website<Input name="website" type="url" className="mt-2" defaultValue={company.website ?? ""} disabled={!editable} placeholder="https://example.com" /></label><label className="text-sm font-semibold">Industry<Input name="industry" className="mt-2" defaultValue={company.industry ?? ""} disabled={!editable} /></label><label className="text-sm font-semibold">Country<Input name="country" className="mt-2" defaultValue={company.country ?? ""} disabled={!editable} /></label><label className="text-sm font-semibold sm:col-span-2">Time zone<Input name="timezone" className="mt-2" defaultValue={company.timezone} disabled={!editable} list="timezones" required /><datalist id="timezones"><option value="UTC" /><option value="Asia/Yerevan" /><option value="Europe/London" /><option value="America/New_York" /></datalist></label>{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 sm:col-span-2">{error}</p>}{message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 sm:col-span-2">{message}</p>}{editable && <div className="sm:col-span-2"><Button disabled={pending}>{pending ? "Saving..." : "Save changes"}</Button></div>}</form></Card>;
}
