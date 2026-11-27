"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) { return <div className="grid min-h-[60vh] place-items-center text-center"><div><p className="text-xl font-bold">Projects could not be loaded</p><p className="mt-2 text-slate-500">Please try again. Your data has not been changed.</p><Button className="mt-5" onClick={reset}>Try again</Button></div></div> }
