"use client";

import { X } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useFocusTrap } from "@/hooks/use-focus-trap";
import { cn } from "@/lib/utils";

export const inputClass =
  "mt-1.5 w-full rounded-xl border border-white/10 bg-[#080a14] px-3 py-2.5 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-[#8b75ff]/60 focus:ring-2 focus:ring-[#8b75ff]/15 disabled:opacity-60";

export const secondaryButton =
  "focus-ring inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/20 hover:bg-white/[0.06] disabled:cursor-not-allowed disabled:opacity-50";

export const dangerButton =
  "focus-ring inline-flex items-center justify-center gap-2 rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-400/20 disabled:cursor-not-allowed disabled:opacity-50";

export function Section({ step, title, description, children, aside }: {
  step?: number; title: string; description?: ReactNode; children: ReactNode; aside?: ReactNode;
}) {
  const headingId = useId();
  return (
    <section className="space-y-3" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          {step ? (
            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[#8b75ff]/40 bg-[#8b75ff]/10 text-[11px] font-bold text-[#cfc5ff]" aria-hidden="true">{step}</span>
          ) : null}
          <div>
            <h2 id={headingId} className="text-sm font-semibold text-slate-100">{title}</h2>
            {description ? <p className="mt-0.5 text-xs leading-5 text-slate-400">{description}</p> : null}
          </div>
        </div>
        {aside}
      </div>
      <div className={step ? "sm:pl-9" : undefined}>{children}</div>
    </section>
  );
}

/** A radio choice drawn as a card: a title, a line of detail, and its state. */
export function ChoiceCard({ name, value, checked, onChange, title, detail, icon, disabled, badge }: {
  name: string; value: string; checked: boolean; onChange: (value: string) => void;
  title: string; detail?: ReactNode; icon?: ReactNode; disabled?: boolean; badge?: ReactNode;
}) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn(
        "relative flex cursor-pointer gap-3 rounded-xl border p-3 transition focus-within:ring-2 focus-within:ring-[#8b75ff]/40",
        checked ? "border-[#8b75ff]/60 bg-[#8b75ff]/[0.09]" : "border-white/10 bg-white/[0.02] hover:border-white/20",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <input id={id} type="radio" name={name} value={value} checked={checked} disabled={disabled}
        onChange={() => onChange(value)} className="sr-only" />
      {icon ? <span className={cn("mt-0.5 shrink-0", checked ? "text-[#cfc5ff]" : "text-slate-400")} aria-hidden="true">{icon}</span> : null}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-100">{title}{badge}</span>
        {detail ? <span className="mt-0.5 block text-xs leading-5 text-slate-400">{detail}</span> : null}
      </span>
      <span className={cn("mt-1 h-4 w-4 shrink-0 rounded-full border-2", checked ? "border-[#a895ff] bg-[#a895ff] shadow-[inset_0_0_0_3px_#0b0d1a]" : "border-slate-600")} aria-hidden="true" />
    </label>
  );
}

export function ProgressBar({ percent, tone = "violet", label }: { percent: number; tone?: "violet" | "emerald" | "rose"; label: string }) {
  const color = tone === "emerald" ? "bg-emerald-400" : tone === "rose" ? "bg-rose-400" : "bg-[#a895ff]";
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]" role="progressbar" aria-label={label}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", color)} style={{ width: `${percent}%` }} />
    </div>
  );
}

export function Stat({ label, value, tone = "neutral", hint }: { label: string; value: ReactNode; tone?: "neutral" | "good" | "bad" | "warn"; hint?: string }) {
  const color = tone === "good" ? "text-emerald-200" : tone === "bad" ? "text-rose-200" : tone === "warn" ? "text-amber-200" : "text-slate-100";
  return (
    <div className="rounded-xl border border-white/[0.07] bg-black/20 px-3 py-2.5" title={hint}>
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">{label}</p>
      <p className={cn("mt-1 font-mono text-lg font-semibold tabular-nums", color)}>{value}</p>
    </div>
  );
}

export function Notice({ tone, children, icon }: { tone: "info" | "warning" | "danger" | "success"; children: ReactNode; icon?: ReactNode }) {
  const classes = {
    info: "border-cyan-300/20 bg-cyan-300/[0.06] text-cyan-100",
    warning: "border-amber-300/25 bg-amber-300/[0.07] text-amber-100",
    danger: "border-rose-400/25 bg-rose-400/[0.07] text-rose-100",
    success: "border-emerald-400/25 bg-emerald-400/[0.07] text-emerald-100",
  }[tone];
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("flex items-start gap-2 rounded-xl border p-3 text-xs leading-5", classes)}>
      {icon ? <span className="mt-0.5 shrink-0" aria-hidden="true">{icon}</span> : null}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Renders into document.body, so no transformed or filtered ancestor can
 *  become the overlay's containing block and clip it to part of the page. */
export function BodyPortal({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => setTarget(document.body), []);
  return target ? createPortal(children, target) : null;
}

export function Modal({ open, onClose, title, children, footer, wide, busy }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean; busy?: boolean;
}) {
  const titleId = useId();
  const ref = useFocusTrap<HTMLDivElement>(open, () => { if (!busy) onClose(); });
  if (!open) return null;
  return (
    <BodyPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className={cn("nx-panel relative flex max-h-[90vh] w-full flex-col shadow-2xl", wide ? "max-w-2xl" : "max-w-lg")}>
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
          <h2 id={titleId} className="font-display text-base font-semibold text-white">{title}</h2>
          <button type="button" onClick={onClose} disabled={busy} className="focus-ring rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.07] px-5 py-3">{footer}</div> : null}
      </div>
    </div>
    </BodyPortal>
  );
}
