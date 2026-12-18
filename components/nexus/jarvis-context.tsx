"use client";

import {
  ArrowUpRight,
  CircleAlert,
  Loader2,
  MessageSquareWarning,
  Send,
  ShieldAlert,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";

import { InfoTip } from "@/components/ui/tooltip";
import { isEndpointMissing, useAdminResource } from "@/hooks/use-admin-resource";
import type { Insight, InsightSeverity } from "@/lib/api/intelligence-schemas";
import { SEVERITY_META, SEVERITY_ORDER, isInternalHref, relativeTime } from "@/lib/intelligence";
import { cn } from "@/lib/utils";
import { JarvisOrbBadge } from "@/components/jarvis/jarvis-orb-badge";

const SEVERITY_RANK: Record<InsightSeverity, number> = Object.fromEntries(
  SEVERITY_ORDER.map((severity, index) => [severity, index]),
) as Record<InsightSeverity, number>;

const SEVERITY_ICON: Record<InsightSeverity, typeof ShieldAlert> = {
  critical: ShieldAlert,
  warning: CircleAlert,
  opportunity: Sparkles,
  info: Sparkles,
  positive: Sparkles,
};

const SEVERITY_ICON_CLASS: Record<InsightSeverity, string> = {
  critical: "border-rose-400/35 bg-rose-500/15 text-rose-300",
  warning: "border-amber-300/35 bg-amber-400/14 text-amber-200",
  opportunity: "border-[#7C3AED]/40 bg-[#7C3AED]/18 text-[#d4c8ff]",
  info: "border-[#00D4FF]/30 bg-[#00D4FF]/12 text-[#8fe6f5]",
  positive: "border-emerald-400/35 bg-emerald-400/14 text-emerald-300",
};

const WORKSPACE_TILES = [
  {
    href: "/intelligence#insights",
    label: "Insights",
    hint: "Founder signals",
    icon: Sparkles,
    tileClass: "border-[#7C3AED]/30 bg-[linear-gradient(155deg,rgba(124,58,237,0.18),rgba(13,17,38,0.82))] hover:border-[#947bff]/60",
    iconClass: "border-[#947bff]/45 bg-[#7C3AED]/25 text-[#dfd8ff]",
  },
  {
    href: "/complaints",
    label: "Trust Desk",
    hint: "SLA complaints",
    icon: MessageSquareWarning,
    tileClass: "border-[#F59E0B]/28 bg-[linear-gradient(155deg,rgba(245,158,11,0.14),rgba(13,17,38,0.82))] hover:border-[#F59E0B]/55",
    iconClass: "border-amber-300/40 bg-amber-400/20 text-amber-200",
  },
  {
    href: "/market",
    label: "Marketplace",
    hint: "Supply & demand",
    icon: Store,
    tileClass: "border-[#00D4FF]/28 bg-[linear-gradient(155deg,rgba(0,212,255,0.14),rgba(13,17,38,0.82))] hover:border-[#00D4FF]/55",
    iconClass: "border-[#00D4FF]/40 bg-[#00D4FF]/18 text-[#8fe6f5]",
  },
  {
    href: "/assistant",
    label: "JARVIS Hub",
    hint: "Full workspace",
    icon: null,
    tileClass: "border-[#947bff]/38 bg-[linear-gradient(145deg,rgba(124,58,237,0.22),rgba(0,212,255,0.12)_65%,rgba(10,14,32,0.88))] hover:border-[#00D4FF]/60",
    iconClass: "border-[#00D4FF]/35 bg-[#06091a]/60 text-white",
  },
] as const;

/**
 * Jarvis contextual dock / slide-over. Shows the seamless holographic BROKA core,
 * prominent quick composer, honest rule signals from the current workspace window,
 * prompt suggestions, and tinted workspace tiles handing off to /assistant.
 */
export function JarvisContextPanel({
  contextLabel = "this workspace",
  windowDays = 7,
  areas,
  prompts = [],
  onClose,
  className,
}: {
  contextLabel?: string;
  windowDays?: number;
  areas?: readonly string[] | null;
  prompts?: readonly string[];
  onClose?: () => void;
  className?: string;
}) {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const query = useMemo(() => new URLSearchParams({ window_days: String(windowDays) }), [windowDays]);
  const insights = useAdminResource("intelligenceInsights", query);

  const ranked = useMemo(() => {
    const all = insights.data?.insights ?? [];
    const list = areas ? all.filter((insight) => areas.includes(insight.area)) : [...all];
    return list
      .map((insight, index) => ({ insight, index }))
      .sort((a, b) => {
        const severity = SEVERITY_RANK[a.insight.severity] - SEVERITY_RANK[b.insight.severity];
        return severity !== 0 ? severity : a.index - b.index;
      })
      .map(({ insight }) => insight);
  }, [insights.data, areas]);

  const attention = ranked.filter((insight) => insight.severity === "critical" || insight.severity === "warning").length;
  const missing = isEndpointMissing(insights.error);
  const state = insights.isLoading ? "loading" : missing ? "unavailable" : insights.isError ? "error" : ranked.length ? "ready" : "empty";

  const statusCopy = {
    loading: "Checking",
    unavailable: "Unavailable",
    error: "Unreachable",
    empty: "No signals",
    ready: attention ? `${attention} flagged` : "Ready",
  }[state];

  const statusBadgeClass = {
    loading: "border-[#00D4FF]/30 bg-[#00D4FF]/10 text-[#9ceeff]",
    unavailable: "border-[#F59E0B]/30 bg-[#F59E0B]/10 text-amber-200",
    error: "border-rose-400/35 bg-rose-500/12 text-rose-200",
    empty: "border-white/[0.12] bg-white/[0.04] text-slate-300",
    ready: attention ? "border-[#F59E0B]/35 bg-[#F59E0B]/12 text-amber-100" : "border-[#22C55E]/35 bg-[#22C55E]/12 text-emerald-200",
  }[state];

  const orbTone =
    state === "error"
      ? "attention"
      : state === "unavailable"
        ? "unavailable"
        : state === "loading"
          ? "checking"
          : state === "ready"
            ? "live"
            : "idle";

  function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();
    if (!text) return;
    router.push(`/assistant?ask=${encodeURIComponent(text)}`);
  }

  return (
    <aside className={cn("nx-jarvis flex flex-col", className)} aria-labelledby="jarvis-context-title">
      {/* Subtle cosmic nebula texture */}
      <img
        src="/brand/nexus-aurora.webp"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-64 w-full object-cover opacity-28 mix-blend-screen"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-[radial-gradient(ellipse_80%_75%_at_50%_28%,rgba(124,58,237,0.34),rgba(0,212,255,0.12)_48%,transparent_78%)]"
      />

      <div className="relative z-10 flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <JarvisOrbBadge size={22} tone={orbTone} />
          <h2 id="jarvis-context-title" className="font-display text-[13.5px] font-bold tracking-[0.02em] text-white">
            JARVIS
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold", statusBadgeClass)}>
            <span
              className="nx-pulse-dot"
              data-tone={state === "ready" ? (attention ? "warning" : "success") : state === "error" ? "danger" : state === "unavailable" ? "warning" : state === "loading" ? "cyan" : "muted"}
              data-live={state === "ready" || state === "loading" ? "true" : "false"}
              aria-hidden="true"
            />
            {statusCopy}
          </span>
          {onClose ? (
            <button type="button" onClick={onClose} className="focus-ring rounded-md p-1 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="Close Jarvis panel">
              <X size={15} aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Seamless holographic core showcase */}
      <div className="relative z-10 flex flex-col items-center px-4 pb-3 pt-4 text-center">
        <JarvisOrbBadge size={118} tone={orbTone} seamless />
        <p className="mt-1 font-display text-[15px] font-bold tracking-[-0.015em] text-white">
          BROKA <span className="bg-gradient-to-r from-[#b9aaff] to-[#55ddf2] bg-clip-text text-transparent">Intelligence</span>
        </p>
        <p className="mt-0.5 max-w-[260px] text-[11.5px] leading-4 text-slate-300/80">
          {state === "loading" ? (
            <span className="inline-flex items-center gap-1.5 text-[#a9e8f5]">
              <Loader2 size={11} className="animate-spin" aria-hidden="true" />
              Reading rule engine…
            </span>
          ) : state === "unavailable" ? (
            <>Insight feed not deployed yet for {contextLabel}.</>
          ) : state === "error" ? (
            <>Insight feed unreachable for {contextLabel}.</>
          ) : state === "empty" ? (
            <>No rule signals flagged in {contextLabel} ({windowDays}d).</>
          ) : attention ? (
            <><strong className="text-white">{attention} signal{attention === 1 ? "" : "s"}</strong> need review in {contextLabel}.</>
          ) : (
            <>No critical or warning signals in {contextLabel}.</>
          )}
        </p>
      </div>

      {/* Prominent glowing composer right beneath the orb */}
      <form onSubmit={ask} className="relative z-10 border-b border-white/[0.07] px-4 pb-3.5">
        <label htmlFor="jarvis-context-question" className="sr-only">Ask Jarvis a question</label>
        <div className="nx-jarvis-input transition focus-within:border-[#00D4FF]/65 focus-within:shadow-[0_0_26px_rgba(124,58,237,0.38)]">
          <Sparkles size={13} className="shrink-0 text-[#55ddf2]" aria-hidden="true" />
          <input
            id="jarvis-context-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask JARVIS anything…"
            autoComplete="off"
          />
          <button type="submit" className="nx-jarvis-send" aria-label="Ask Jarvis in the Jarvis workspace">
            <Send size={13} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-1.5 flex items-center justify-center gap-1 text-[9.5px] leading-3 text-slate-400/80">
          <InfoTip label="How this question is answered">Opens Jarvis with your question prefilled. Jarvis answers from verified backend figures and states its method; nothing is generated on this page.</InfoTip>
          <span>Verified figures only. Sending opens Jarvis.</span>
        </p>
      </form>

      <div className="scroll-thin relative z-10 min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {state === "loading" ? (
          <div className="space-y-2" aria-busy="true" aria-label="Loading rule signals">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.028] px-3 py-2.5"
              >
                <span className="skeleton h-7 w-7 shrink-0 rounded-lg" />
                <span className="min-w-0 flex-1 space-y-1.5">
                  <span className="skeleton block h-2.5 w-3/4 rounded-full" />
                  <span className="skeleton block h-2 w-1/2 rounded-full" />
                </span>
                <span className="skeleton h-3 w-3 shrink-0 rounded" />
              </div>
            ))}
          </div>
        ) : null}

        {ranked.length ? (
          <ul className="deck-stagger space-y-2" aria-label="Rule signals from the backend">
            {ranked.slice(0, 4).map((insight) => <InsightRow key={insight.id} insight={insight} />)}
          </ul>
        ) : null}

        {prompts.length ? (
          <div className="space-y-1.5">
            <p className="px-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-400">Suggested questions</p>
            <div className="deck-stagger space-y-1.5">
              {prompts.slice(0, 3).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setQuestion(prompt)}
                  className="nx-jarvis-chip focus-ring"
                >
                  <Sparkles size={12} className="shrink-0 text-[#55ddf2]" aria-hidden="true" />
                  <span className="truncate">{prompt}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="space-y-2">
          <p className="px-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-400">Workspaces</p>
          <div className="deck-stagger grid grid-cols-2 gap-2">
            {WORKSPACE_TILES.map((tile) => {
              const Icon = tile.icon;
              return (
                <Link
                  key={tile.href}
                  href={tile.href}
                  className={cn(
                    "focus-ring group flex flex-col gap-2 rounded-xl border p-2.5 transition hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-10px_rgba(124,58,237,0.45)]",
                    tile.tileClass,
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className={cn("grid h-7 w-7 place-items-center rounded-lg border", tile.iconClass)} aria-hidden="true">
                      {Icon ? <Icon size={14} /> : <JarvisOrbBadge size={16} />}
                    </span>
                    <ArrowUpRight size={12} className="text-slate-400 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-white" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[11.5px] font-semibold text-white">{tile.label}</p>
                    <p className="truncate text-[9.5px] text-slate-400">{tile.hint}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}

function InsightRow({ insight }: { insight: Insight }) {
  const meta = SEVERITY_META[insight.severity];
  const Icon = SEVERITY_ICON[insight.severity];
  const href = insight.action && isInternalHref(insight.action.href) ? insight.action.href : null;
  const body = (
    <div className="nx-row">
      <span className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border", SEVERITY_ICON_CLASS[insight.severity])} aria-hidden="true">
        <Icon size={13} className={meta.text} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11.5px] font-semibold leading-snug text-slate-100">{insight.title}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[9.5px] uppercase tracking-[0.1em] text-slate-400">
          <span className={meta.text}>{meta.label}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate normal-case tracking-normal">{insight.area.replaceAll("_", " ")}</span>
        </span>
      </span>
      {href ? <ArrowUpRight size={12} className="mt-1 shrink-0 text-slate-400" aria-hidden="true" /> : null}
    </div>
  );
  if (href) return <li><Link href={href} className="focus-ring block rounded-xl">{body}</Link></li>;
  return <li>{body}</li>;
}

export function JarvisContextLine({ label, detail }: { label: string; detail: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#7C3AED]/28 bg-[#7C3AED]/[0.08] px-3 py-2">
      <span className="grid h-6 w-6 place-items-center rounded-full border border-[#947bff]/40 bg-[#7C3AED]/18 text-[#ded8ff]" aria-hidden="true">
        <JarvisOrbBadge size={14} />
      </span>
      <p className="text-[11px] font-semibold text-slate-200">{label}</p>
      <span className="hidden h-3 w-px bg-white/10 sm:block" aria-hidden="true" />
      <p className="text-[10.5px] text-slate-400">{detail}</p>
    </div>
  );
}

export function insightUpdatedLabel(generatedAt: string | null | undefined): string {
  return generatedAt ? `rule signals generated ${relativeTime(generatedAt)}` : "rule signals";
}
