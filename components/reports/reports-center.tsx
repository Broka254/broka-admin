"use client";

import Link from "next/link";
import { CalendarClock, CalendarDays, Radar, RefreshCw, Sparkles } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";

import { ReportViewer } from "@/components/reports/report-viewer";
import { Chip, DataFreshness, PageHeader, Segmented } from "@/components/intelligence/visuals";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { isEndpointMissing, useAdminDetail, useAdminResource } from "@/hooks/use-admin-resource";
import { useGenerateReport } from "@/hooks/use-intelligence";
import type { ReportKind, ReportMeta } from "@/lib/api/intelligence-schemas";
import { formatDateTime } from "@/lib/format";
import { relativeTime, SEVERITY_META } from "@/lib/intelligence";
import { cn } from "@/lib/utils";

const KINDS: Array<{ value: ReportKind; label: string }> = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

const KIND_NOUN: Record<ReportKind, string> = { daily: "day", weekly: "week", monthly: "month" };

function asKind(value: string | null): ReportKind {
  return value === "daily" || value === "monthly" ? value : "weekly";
}

function todayLocal(): string {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

function ArchiveItem({ report, active, onOpen }: { report: ReportMeta; active: boolean; onOpen: () => void }) {
  const critical = report.insight_counts.critical ?? 0;
  const warning = report.insight_counts.warning ?? 0;
  const positive = report.insight_counts.positive ?? 0;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-current={active ? "true" : undefined}
        className={cn("focus-ring glint group relative w-full overflow-hidden rounded-2xl border p-4 text-left transition duration-200 hover:-translate-y-0.5", active ? "border-[#8b75ff]/50 bg-[#8b75ff]/[0.1] shadow-[0_0_28px_rgba(139,117,255,0.16)]" : "border-white/[0.07] bg-black/20 hover:border-[#8b75ff]/30 hover:shadow-[0_16px_40px_-18px_rgba(0,0,0,0.7)]")}
      >
        <span className={cn("absolute inset-y-3 left-0 w-[2px] rounded-full", active ? "bg-gradient-to-b from-[#8b75ff] to-[#54d7e9]" : "bg-white/[0.08]")} aria-hidden="true" />
        <span className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-[#a895ff]"><span className="hud-sigil" aria-hidden="true" />{report.kind}</span>
          <span className="text-[10px] text-slate-600">{relativeTime(report.generated_at)}</span>
        </span>
        <span className="mt-1.5 block text-sm font-semibold text-white">{report.period_label ?? report.title}</span>
        <span className="mt-1 line-clamp-2 block text-xs leading-5 text-slate-400">{report.headline}</span>
        <span className="mt-2 flex flex-wrap gap-1.5">
          {critical ? <Chip tone={SEVERITY_META.critical.tone}>{critical} act now</Chip> : null}
          {warning ? <Chip tone={SEVERITY_META.warning.tone}>{warning} watch</Chip> : null}
          {positive ? <Chip tone={SEVERITY_META.positive.tone}>{positive} working</Chip> : null}
          {report.generated_by === "system" ? <Chip>auto</Chip> : <Chip tone="info">manual</Chip>}
        </span>
      </button>
    </li>
  );
}

export function ReportsCenter() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const kind = asKind(searchParams.get("kind"));
  const selectedId = searchParams.get("id");
  const preview = searchParams.get("view") === "preview";
  const [periodDate, setPeriodDate] = useState("");

  const listQuery = useMemo(() => new URLSearchParams({ kind, limit: "30" }), [kind]);
  const previewQuery = useMemo(() => new URLSearchParams({ kind }), [kind]);
  const archive = useAdminResource("reports", listQuery);
  const live = useAdminResource("reportPreview", previewQuery, preview);
  const fallbackId = !preview && !selectedId ? archive.data?.items[0]?.id ?? "" : "";
  const detailId = selectedId ?? fallbackId;
  const detail = useAdminDetail("reportDetail", detailId, !preview && Boolean(detailId));
  const generate = useGenerateReport();

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === "") next.delete(key); else next.set(key, value);
    }
    const search = next.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    generate.mutate(
      periodDate ? { kind, period_date: periodDate } : { kind },
      { onSuccess: (report) => { setPeriodDate(""); update({ id: report.id, view: null }); } },
    );
  }

  const schedule = archive.data?.schedule;
  const missing = isEndpointMissing(archive.error);
  const shown = preview ? live : detail;

  return (
    <div className="space-y-6">
      <PageHeader
        accent="violet"
        eyebrow="Founder reports"
        title="The business, in writing"
        icon={<CalendarDays size={14} />}
        description="Daily, weekly and monthly reports written automatically when each period closes, with the figures frozen as they stood. Weekly and monthly reports are announced in the Alert Centre. Download, print or paste the digest into your team chat."
        meta={<DataFreshness
          label="Report archive"
          state={archive.isLoading ? "loading" : missing ? "unavailable" : archive.isError ? "error" : "ready"}
          windowLabel={`${kind} reports`}
          source="GET /admin/reports for stored reports. A live preview is computed now and is never stored."
        />}
        actions={<>
          <Segmented label="Report kind" value={kind} options={KINDS} onChange={(value) => update({ kind: value === "weekly" ? null : value, id: null })} />
          {schedule ? <StatusBadge tone={schedule.enabled ? "success" : "warning"}>{schedule.enabled ? `Automatic · ${schedule.timezone}` : "Automatic reports off"}</StatusBadge> : null}
          <Link href="/reports/builder" className="focus-ring rounded-lg border border-[#8b75ff]/35 bg-[#8b75ff]/10 px-3 py-1.5 text-xs font-semibold text-[#ded8ff]">Build a custom report</Link>
        </>}
      />

      {missing ? <ResourceState state="unavailable" message="Reports need the upgraded BROKA API (GET /admin/reports). They start appearing after the backend deploy and the first closed period." /> : null}

      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="serial shrink-0">RPT · ARCHIVE</span>
        <span className="coord-ticks min-w-0 flex-1" />
        <span className="serial hidden shrink-0 sm:inline">FOUNDER DECK</span>
      </div>

      <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
        <aside className="space-y-4" aria-label="Report archive">
          <div className="flex items-center gap-3" aria-hidden="true">
            <span className="serial shrink-0">INDEX</span>
            <span className="coord-ticks min-w-0 flex-1" />
            <span className="deck-chip">{kind}</span>
          </div>
          <button
            type="button"
            onClick={() => update({ view: preview ? null : "preview", id: null })}
            aria-pressed={preview}
            className={cn("focus-ring glint group relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border p-4 text-left transition duration-200 hover:-translate-y-0.5", preview ? "border-cyan-300/45 bg-cyan-300/[0.08] shadow-[0_0_30px_rgba(84,215,233,0.14)]" : "border-white/[0.07] bg-black/20 hover:border-cyan-300/30")}
          >
            <span className="orbit-ring orbit-ring--slow" style={{ width: 150, height: 150, right: -46, top: -62 }} aria-hidden="true" />
            <span className="hologram relative grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-cyan-300/25 bg-cyan-300/10 text-cyan-200" aria-hidden="true"><Radar size={18} /></span>
            <span className="relative">
              <span className="block text-sm font-semibold text-white">This {KIND_NOUN[kind]} so far</span>
              <span className="mt-0.5 block text-xs text-slate-400">Live preview, computed now and never stored</span>
            </span>
          </button>

          <form onSubmit={submit} className="hud-frame hud-frame--dim deck-inset relative overflow-hidden p-4">
            <div className="spectrum-line mb-3" aria-hidden="true" />
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-200"><Sparkles size={13} className="text-[#a895ff]" aria-hidden="true" />Generate a {kind} report</p>
            <p className="mt-1 text-[11px] leading-4 text-slate-500">Leave the date empty for the last closed {KIND_NOUN[kind]}, or pick any day inside a past {KIND_NOUN[kind]}. Re-generating replaces that period&apos;s report.</p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="text-[11px] text-slate-400">
                <span className="flex items-center gap-1"><CalendarDays size={11} aria-hidden="true" />Day in the period</span>
                <input type="date" value={periodDate} max={todayLocal()} onChange={(event) => setPeriodDate(event.target.value)} className="mt-1 block rounded-lg border border-white/10 bg-[#080a14] px-3 py-2 text-xs text-slate-100 [color-scheme:dark]" />
              </label>
              <button type="submit" disabled={generate.isPending} className="focus-ring deck-button glint text-xs disabled:opacity-50">
                {generate.isPending ? <RefreshCw size={12} className="animate-spin" aria-hidden="true" /> : <CalendarClock size={12} aria-hidden="true" />}
                {generate.isPending ? "Writing…" : "Generate"}
              </button>
            </div>
            {generate.isError ? <p role="alert" className="mt-2 text-xs text-rose-300">{generate.error.message}</p> : null}
          </form>

          {archive.isLoading ? <ResourceState state="loading" message="Loading the archive…" /> : archive.isError && !missing ? (
            <ResourceState state="error" message={archive.error.message} action={<button type="button" onClick={() => void archive.refetch()} className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200">Retry</button>} />
          ) : archive.data && !archive.data.items.length ? (
            <p className="rounded-2xl border border-dashed border-white/10 p-5 text-center text-xs leading-5 text-slate-500">No {kind} reports yet. The first one is written when the current {KIND_NOUN[kind]} closes, or generate one above.</p>
          ) : archive.data ? (
            <ul className="deck-stagger space-y-2">
              {archive.data.items.map((report) => (
                <ArchiveItem key={report.id ?? report.period_start} report={report} active={!preview && (detailId === report.id)} onOpen={() => update({ id: report.id, view: null })} />
              ))}
            </ul>
          ) : null}
          {archive.data && archive.data.total > archive.data.items.length ? <p className="text-[11px] text-slate-600">Showing the latest {archive.data.items.length} of {archive.data.total}.</p> : null}
        </aside>

        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-3" aria-hidden="true">
            <span className="serial shrink-0">{preview ? "LIVE STAGE" : "REPORT STAGE"}</span>
            <span className="coord-ticks min-w-0 flex-1" />
            <span className="serial hidden shrink-0 sm:inline">PRINT-SAFE</span>
          </div>
          {shown.isLoading ? <ResourceState state="loading" message={preview ? `Computing this ${KIND_NOUN[kind]} so far…` : "Opening the report…"} /> : shown.isError ? (
            <ResourceState state="error" message={shown.error.message} />
          ) : shown.data ? (
            <ReportViewer report={shown.data} />
          ) : !missing ? (
            <ResourceState state="empty" message="Choose a report from the archive or open the live preview." />
          ) : null}
          {shown.data ? <p className="print-hidden mt-3 text-[11px] text-slate-600">Period {formatDateTime(shown.data.period_start)} to {formatDateTime(shown.data.period_end)} (end exclusive). Figures exclude staff accounts.</p> : null}
        </div>
      </div>
    </div>
  );
}
