"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState, type FormEvent } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { loginSchema, registerSchema } from "@/lib/validations/auth";

export function AuthForm({ mode, registered = false }: { mode: "login" | "register"; registered?: boolean }) {
  const router = useRouter();
  const register = mode === "register";
  const [show, setShow] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    const values = register ? { name: form.get("name"), email, password, companyName: form.get("companyName") } : { email, password };
    const result = register ? registerSchema.safeParse(values) : loginSchema.safeParse(values);
    if (!result.success) { setError(result.error.issues[0]?.message ?? "Check the form fields."); return; }
    setPending(true);
    let accountCreated = false;
    try {
      if (register) {
        const response = await fetch("/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(result.data) });
        if (!response.ok) { const body = await response.json(); throw new Error(body.error ?? "Registration failed"); }
        accountCreated = true;
      }
      const signedIn = await signIn("credentials", { email, password, redirect: false });
      if (!signedIn?.ok || signedIn.error) {
        if (register) { router.replace("/login?registered=1"); return; }
        throw new Error("Invalid email or password.");
      }
      router.push("/dashboard");
      router.refresh();
    } catch (cause) {
      if (accountCreated) router.replace("/login?registered=1");
      else setError(cause instanceof Error ? cause.message : "Please try again.");
    }
    finally { setPending(false); }
  }

  return <div className="grid min-h-screen bg-white lg:grid-cols-2"><div className="flex flex-col px-5 py-7 sm:px-10 lg:px-16"><Brand /><div className="mx-auto my-auto w-full max-w-md py-12"><h1 className="text-3xl font-bold tracking-tight text-slate-950">{register ? "Create your workspace" : "Welcome back"}</h1><p className="mt-2 text-slate-500">{register ? "Create a private workspace for screening existing vacancies." : "Sign in to your recruiting workspace."}</p>{registered && <p role="status" className="mt-6 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Account created. Sign in to continue.</p>}<form className="mt-8 space-y-5" onSubmit={submit}>{register && <label className="block text-sm font-semibold">Full name<Input name="name" className="mt-2" required minLength={2} autoComplete="name" /></label>}<label className="block text-sm font-semibold">Work email<Input name="email" className="mt-2" type="email" required autoComplete="email" /></label>{register && <label className="block text-sm font-semibold">Company name<Input name="companyName" className="mt-2" required minLength={2} autoComplete="organization" /></label>}<label className="block text-sm font-semibold">Password<div className="relative mt-2"><Input name="password" type={show ? "text" : "password"} required minLength={register ? 12 : 1} autoComplete={register ? "new-password" : "current-password"} /><button type="button" className="absolute right-3 top-3 text-slate-400" onClick={() => setShow(!show)} aria-label="Toggle password visibility">{show ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>{register && <span className="mt-1 block text-xs font-normal text-slate-500">Use at least 12 characters.</span>}</label>{error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}<Button className="w-full" size="lg" disabled={pending}>{pending ? "Please wait..." : register ? "Create account" : "Sign in"}</Button></form><p className="mt-6 text-center text-sm text-slate-500">{register ? "Already have an account? " : "New to HireFlow? "}<Link href={register ? "/login" : "/register"} className="font-semibold text-blue-600">{register ? "Log in" : "Create an account"}</Link></p></div></div><div className="hidden items-center justify-center bg-slate-950 p-14 text-white lg:flex"><div className="max-w-lg"><p className="text-3xl font-semibold leading-tight">A private workspace for clear, human-led candidate screening.</p><p className="mt-6 text-slate-300">Organize existing vacancies and review documented qualifications with your team.</p></div></div></div>;
}
