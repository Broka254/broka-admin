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
  critical: "border-rose-400/30 text-rose-300",
  warning: "border-amber-300/30 text-amber-200",
  opportunity: "border-[#947bff]/35 text-[#c9beff]",
  info: "border-white/12 text-slate-300",
  positive: "border-emerald-400/30 text-emerald-300",
};

/**
 * Jarvis contextual dock / slide-over. Shows the holographic BROKA core,
 * honest rule signals from the current workspace window, prompt suggestions,
 * and a quick composer that hands off to /assistant with ?ask=... prefilled.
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
    loading: "Checking signals",
    unavailable: "Feed unavailable",
    error: "Feed unreachable",
    empty: "No signals",
    ready: attention ? `${attention} need attention` : "Ready",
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
      <div className="relative flex items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <JarvisOrbBadge size={22} tone={orbTone} />
          <h2 id="jarvis-context-title" className="font-display text-[13px] font-bold tracking-[-0.01em] text-white">
            JARVIS
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-2 py-0.5 text-[10px] font-semibold text-slate-200">
            <span
              className="nx-pulse-dot"
              data-tone={state === "ready" ? "success" : state === "error" ? "danger" : state === "unavailable" ? "warning" : "muted"}
              data-live={state === "ready" ? "true" : "false"}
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

      {/* Prominent holographic core showcase */}
      <div className="relative flex flex-col items-center border-b border-white/[0.06] bg-[radial-gradient(ellipse_at_50%_42%,rgba(148,123,255,0.2),rgba(85,221,242,0.06)_48%,transparent_75%)] px-4 pb-4 pt-5 text-center">
        <div className="relative grid place-items-center">
          <span className="pointer-events-none absolute -inset-3 rounded-full border border-[#55ddf2]/20" aria-hidden="true" />
          <JarvisOrbBadge size={88} tone={orbTone} />
        </div>
        <p className="mt-3 font-display text-sm font-bold text-white">BROKA Intelligence</p>
        <p className="mt-1 text-[11px] leading-4 text-slate-400">
          {state === "loading" ? (
            <span className="inline-flex items-center gap-1.5"><Loader2 size={11} className="animate-spin" aria-hidden="true" />Reading rule engine…</span>
          ) : state === "unavailable" ? (
            <>Insight feed not deployed yet for {contextLabel}.</>
          ) : state === "error" ? (
            <>Insight feed unreachable for {contextLabel}.</>
          ) : state === "empty" ? (
            <>No rule signals flagged in {contextLabel} ({windowDays}d).</>
          ) : (
            <>
              {attention ? (
                <><strong className="text-white">{attention} signal{attention === 1 ? "" : "s"}</strong> need review in {contextLabel}.</>
              ) : (
                <>No critical or warning signals in {contextLabel}.</>
              )}
            </>
          )}
        </p>
      </div>

      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
        {state === "loading" ? (
          <div className="space-y-2" aria-busy="true">
            <div className="skeleton h-12" />
            <div className="skeleton h-12" />
          </div>
        ) : null}

        {ranked.length ? (
          <ul className="deck-stagger space-y-2" aria-label="Rule signals from the backend">
            {ranked.slice(0, 4).map((insight) => <InsightRow key={insight.id} insight={insight} />)}
          </ul>
        ) : null}

        {prompts.length ? (
          <div className="space-y-1.5">
            <p className="px-1 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">Suggested questions</p>
            <div className="deck-stagger space-y-1.5">
              {prompts.slice(0, 3).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => setQuestion(prompt)}
                  className="nx-jarvis-chip focus-ring"
                >
                  <Sparkles size={12} className="shrink-0 text-[#a895ff]" aria-hidden="true" />
                  <span className="truncate">{prompt}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="space-y-1.5 pt-1">
          <p className="px-1 text-[9px] font-bold uppercase tracking-[0.18em] text-slate-500">Workspaces</p>
          <div className="deck-stagger space-y-1.5">
            <Link href="/intelligence#insights" className="nx-jarvis-chip focus-ring transition hover:-translate-y-px">
              <Sparkles size={13} className="text-[#c9beff]" aria-hidden="true" /> All founder insights <ArrowUpRight size={12} className="ml-auto text-slate-500" aria-hidden="true" />
            </Link>
            <Link href="/complaints" className="nx-jarvis-chip focus-ring transition hover:-translate-y-px">
              <MessageSquareWarning size={13} className="text-amber-200" aria-hidden="true" /> Trust desk and complaints <ArrowUpRight size={12} className="ml-auto text-slate-500" aria-hidden="true" />
            </Link>
            <Link href="/market" className="nx-jarvis-chip focus-ring transition hover:-translate-y-px">
              <Store size={13} className="text-[#8fe6f5]" aria-hidden="true" /> Marketplace intelligence <ArrowUpRight size={12} className="ml-auto text-slate-500" aria-hidden="true" />
            </Link>
            <Link href="/assistant" className="nx-jarvis-chip focus-ring transition hover:-translate-y-px">
              <JarvisOrbBadge size={16} /> Open Jarvis workspace <ArrowUpRight size={12} className="ml-auto text-slate-500" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>

      <form onSubmit={ask} className="border-t border-white/[0.07] px-4 py-3">
        <label htmlFor="jarvis-context-question" className="sr-only">Ask Jarvis a question</label>
        <div className="nx-jarvis-input transition focus-within:border-[#947bff]/50 focus-within:shadow-[0_0_26px_rgba(139,117,255,0.2)]">
          <Sparkles size={13} className="shrink-0 text-[#55ddf2]" aria-hidden="true" />
          <input
            id="jarvis-context-question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask JARVIS anything…"
            autoComplete="off"
          />
          <button type="submit" className="nx-jarvis-send" aria-label="Ask Jarvis in the Jarvis workspace">
            <Send size={14} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 flex items-start gap-1 text-[9.5px] leading-4 text-slate-500">
          <InfoTip label="How this question is answered">Opens Jarvis with your question prefilled. Jarvis answers from verified backend figures and states its method; nothing is generated on this page.</InfoTip>
          <span className="pl-0.5">Verified figures only. Sending opens Jarvis.</span>
        </p>
      </form>
    </aside>
  );
}

function InsightRow({ insight }: { insight: Insight }) {
  const meta = SEVERITY_META[insight.severity];
  const Icon = SEVERITY_ICON[insight.severity];
  const href = insight.action && isInternalHref(insight.action.href) ? insight.action.href : null;
  const body = (
    <div className="nx-row">
      <span className={cn("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border bg-white/[0.03]", SEVERITY_ICON_CLASS[insight.severity])} aria-hidden="true">
        <Icon size={12} className={meta.text} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11.5px] font-semibold leading-snug text-slate-100">{insight.title}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[9.5px] uppercase tracking-[0.1em] text-slate-500">
          <span className={meta.text}>{meta.label}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate normal-case tracking-normal">{insight.area.replaceAll("_", " ")}</span>
        </span>
      </span>
      {href ? <ArrowUpRight size={12} className="mt-1 shrink-0 text-slate-500" aria-hidden="true" /> : null}
    </div>
  );
  if (href) return <li><Link href={href} className="focus-ring block rounded-xl">{body}</Link></li>;
  return <li>{body}</li>;
}

export function JarvisContextLine({ label, detail }: { label: string; detail: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#947bff]/20 bg-[#947bff]/[0.06] px-3 py-2">
      <span className="grid h-6 w-6 place-items-center rounded-full border border-[#947bff]/40 bg-[#947bff]/15 text-[#ded8ff]" aria-hidden="true">
        <JarvisOrbBadge size={14} />
      </span>
      <p className="text-[11px] font-semibold text-slate-200">{label}</p>
      <span className="hidden h-3 w-px bg-white/10 sm:block" aria-hidden="true" />
      <p className="text-[10.5px] text-slate-500">{detail}</p>
    </div>
  );
}

export function insightUpdatedLabel(generatedAt: string | null | undefined): string {
  return generatedAt ? `rule signals generated ${relativeTime(generatedAt)}` : "rule signals";
}
