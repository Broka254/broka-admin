import { AlertCircle, CheckCircle2, CircleDashed, Info, LockKeyhole, ShieldX, WifiOff } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type Tone = "neutral" | "success" | "warning" | "danger" | "info";

const toneClasses: Record<Tone, string> = {
  neutral: "border-white/10 bg-white/[0.035] text-slate-300",
  success: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300",
  warning: "border-amber-300/25 bg-amber-300/10 text-amber-200",
  danger: "border-rose-400/25 bg-rose-400/10 text-rose-200",
  info: "border-cyan-300/20 bg-cyan-300/10 text-cyan-200",
};

export function StatusBadge({ children, tone = "neutral", className }: { children: ReactNode; tone?: Tone; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]", toneClasses[tone], className)}><span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />{children}</span>;
}

export function SectionEyebrow({ children }: { children: ReactNode }) {
  return <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-[#a895ff]">{children}</p>;
}

export function UnavailablePanel({ title, detail, action, compact = false }: { title: string; detail: string; action?: ReactNode; compact?: boolean }) {
  return <div className={cn("contract-panel", compact ? "p-4" : "p-6")}><div className="flex items-start gap-3"><div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-cyan-300/15 bg-cyan-300/10 text-cyan-200"><Info size={16} aria-hidden="true" /></div><div className="min-w-0"><p className="text-sm font-semibold text-slate-100">{title}</p><p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">{detail}</p>{action ? <div className="mt-4">{action}</div> : null}</div></div></div>;
}

type ResourceStateName = "loading" | "error" | "empty" | "unavailable" | "unauthorized" | "forbidden";

export function ResourceState({ state, message, action }: { state: ResourceStateName; message: string; action?: ReactNode }) {
  const icon = {
    loading: <CircleDashed className="animate-spin" size={18} aria-hidden="true" />,
    error: <WifiOff size={18} aria-hidden="true" />,
    empty: <CheckCircle2 size={18} aria-hidden="true" />,
    unavailable: <AlertCircle size={18} aria-hidden="true" />,
    unauthorized: <LockKeyhole size={18} aria-hidden="true" />,
    forbidden: <ShieldX size={18} aria-hidden="true" />,
  }[state];
  const tone = state === "error" || state === "forbidden" ? "danger" : state === "unavailable" ? "warning" : "info";
  return (
    <div className="relative flex min-h-40 items-center justify-center overflow-hidden rounded-xl border border-dashed border-white/10 bg-black/10 p-5 text-center" role={state === "loading" ? "status" : undefined} aria-busy={state === "loading" || undefined}>
      <span className="orbit-ring orbit-ring--slow" style={{ width: 190, height: 190, inset: "50% auto auto 50%", margin: "-95px 0 0 -95px" }} aria-hidden="true" />
      <div className="relative">
        <div className={cn("mx-auto grid h-10 w-10 place-items-center rounded-full", toneClasses[tone])}>{icon}</div>
        <p className="mt-3 text-sm font-medium text-slate-200">{message}</p>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden="true" />;
}

export function SkeletonPanel({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("nx-panel space-y-3 p-5", className)} aria-hidden="true">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-3 w-72 max-w-full" />
      <div className="grid gap-3 pt-2 sm:grid-cols-2">
        {Array.from({ length: rows }, (_, index) => <Skeleton key={index} className="h-20" />)}
      </div>
    </div>
  );
}

export { toneClasses };
