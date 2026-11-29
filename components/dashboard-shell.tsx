"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { useState } from "react";
import { BriefcaseBusiness, ChevronLeft, ChevronRight, CircleUserRound, Inbox, LayoutDashboard, LogOut, Menu, Plug, Settings, Users, X } from "lucide-react";
import { Brand } from "@/components/brand";
import { Avatar } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

const navigation = [
  { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { label: "Screening projects", href: "/dashboard/projects", icon: BriefcaseBusiness },
  { label: "Candidates", href: "/dashboard/candidates", icon: Users },
  { label: "Smart Inbox", href: "/dashboard/inbox", icon: Inbox },
  { label: "Integrations", href: "/dashboard/integrations", icon: Plug },
];
const secondary = [
  { label: "Company profile", href: "/dashboard/company", icon: CircleUserRound },
  { label: "Settings", href: "/dashboard/settings", icon: Settings },
];

export function DashboardShell({ children, name, company, role }: { children: React.ReactNode; name: string; company: string; role: string }) {
  const path = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const links = (items: typeof navigation) => items.map(item => {
    const active = path === item.href || (item.href !== "/dashboard" && path.startsWith(item.href));
    return <Link key={item.href} href={item.href} title={collapsed ? item.label : undefined} onClick={() => setMobileOpen(false)} className={cn("flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium", active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}><item.icon size={19} className="shrink-0" />{!collapsed && <span>{item.label}</span>}</Link>;
  });
  return <div className="min-h-screen">{mobileOpen && <button className="fixed inset-0 z-30 bg-slate-950/30 md:hidden" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}<aside className={cn("fixed inset-y-0 left-0 z-40 flex flex-col border-r bg-white p-3 transition-[width,transform] md:translate-x-0", collapsed ? "w-[76px]" : "w-[248px]", mobileOpen ? "translate-x-0" : "-translate-x-full")}><div className="flex h-14 items-center justify-between px-2"><Brand compact={collapsed} /><button className="md:hidden" onClick={() => setMobileOpen(false)} aria-label="Close navigation"><X size={20} /></button></div><nav className="mt-5 flex flex-1 flex-col gap-1">{links(navigation)}<div className="my-4 border-t" />{links(secondary)}</nav>{!collapsed && <div className="mb-3 rounded-xl bg-slate-50 p-3"><div className="flex items-center gap-3"><Avatar name={name} /><div className="min-w-0"><p className="truncate text-sm font-semibold">{name}</p><p className="truncate text-xs text-slate-500">{company} · {role.toLowerCase()}</p></div></div></div>}<button className="flex h-10 items-center gap-3 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100" onClick={async () => { await signOut({ redirect: false }); router.push("/login"); router.refresh(); }}><LogOut size={18} />{!collapsed && "Log out"}</button><button className="absolute -right-3 top-20 hidden size-6 place-items-center rounded-full border bg-white text-slate-500 shadow-sm md:grid" onClick={() => setCollapsed(!collapsed)} aria-label="Toggle sidebar">{collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}</button></aside><div className={cn("transition-[margin]", collapsed ? "md:ml-[76px]" : "md:ml-[248px]")}><header className="sticky top-0 z-20 flex h-[70px] items-center justify-between border-b bg-white/95 px-4 backdrop-blur md:px-7"><button className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><Menu size={22} /></button><div className="ml-auto flex items-center gap-3"><span className="hidden text-sm text-slate-500 sm:inline">{company}</span><Avatar name={name} className="size-9" /></div></header><main className="mx-auto max-w-[1500px] p-4 md:p-7">{children}</main></div></div>;
}
