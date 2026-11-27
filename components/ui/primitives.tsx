import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) { return <div className={cn("rounded-xl border bg-white shadow-[0_1px_2px_rgba(16,24,40,.04)]", className)} {...props} />; }
export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) { return <div className={cn("p-5 pb-0", className)} {...props} />; }
export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) { return <div className={cn("p-5", className)} {...props} />; }
export function Badge({ children, tone = "slate", className }: { children: React.ReactNode; tone?: "slate" | "blue" | "green" | "amber" | "red" | "purple"; className?: string }) {
  const tones = { slate: "bg-slate-100 text-slate-700", blue: "bg-blue-50 text-blue-700", green: "bg-emerald-50 text-emerald-700", amber: "bg-amber-50 text-amber-700", red: "bg-red-50 text-red-700", purple: "bg-violet-50 text-violet-700" };
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", tones[tone], className)}>{children}</span>;
}
export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) { return <input className={cn("h-11 w-full rounded-lg border bg-white px-3.5 text-sm outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100", className)} {...props} />; }
export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) { return <textarea className={cn("min-h-28 w-full resize-y rounded-lg border bg-white px-3.5 py-3 text-sm outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100", className)} {...props} />; }
export function Progress({ value, className }: { value: number; className?: string }) { return <div className={cn("h-2 overflow-hidden rounded-full bg-slate-100", className)}><div className="h-full rounded-full bg-blue-600" style={{ width: `${value}%` }} /></div>; }
export function Avatar({ name, className }: { name: string; className?: string }) { const letters = name.split(" ").map(x => x[0]).join("").slice(0,2); return <div className={cn("flex size-10 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-bold text-blue-700", className)}>{letters}</div>; }
export function Switch({ checked = false, label }: { checked?: boolean; label: string }) { return <button type="button" role="switch" aria-checked={checked} aria-label={label} className={cn("relative h-6 w-11 rounded-full", checked ? "bg-blue-600" : "bg-slate-300")}><span className={cn("absolute top-1 size-4 rounded-full bg-white shadow", checked ? "left-6" : "left-1")} /></button>; }
