"use client";

import { Activity, ArrowRight, RefreshCw, ShieldAlert, Store } from "lucide-react";
import Link from "next/link";
import { Suspense, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { KpiGrid } from "@/components/dashboard/kpi-grid";
import { FinancialIntelligence } from "@/components/dashboard/financial-intelligence";
import { MarketplaceActivity } from "@/components/dashboard/analytics/marketplace-activity";
import { MarketplaceMovement } from "@/components/dashboard/marketplace-movement";
import { OperationsAndRisk } from "@/components/dashboard/operations-risk";
import { PriorityQueue } from "@/components/dashboard/priority-queue";
import { EngagementTrends } from "@/components/dashboard/command-center/engagement-trends";
import { ExecutiveOverview } from "@/components/dashboard/command-center/executive-overview";
import { LiveActivityStrip } from "@/components/dashboard/user-intelligence/user-intelligence-view";
import { PulseHero, PulseTiles, TargetsPanel, TrustStrip, type PulseWindow } from "@/components/intelligence/founder-pulse";
import { Panel, SectionHeading } from "@/components/intelligence/visuals";
import { StatusBadge, UnavailablePanel } from "@/components/ui/primitives";
import { JarvisContextPanel } from "@/components/nexus/jarvis-context";
import { NexusLenses } from "@/components/nexus/lenses";
import { NexusMetricStrip } from "@/components/nexus/metric-strip";
import { NexusPlatformOverview } from "@/components/nexus/platform-overview";
import { NexusQuickActions } from "@/components/nexus/quick-actions";
import { isEndpointMissing, useAdminResource } from "@/hooks/use-admin-resource";
import { useAlertsStream } from "@/hooks/use-alerts-stream";
import { useClientNow } from "@/hooks/use-client-now";
import { useTimeseries } from "@/hooks/use-timeseries";
import { trendRange } from "@/components/dashboard/command-center/engagement-trends";
import type { AdminIdentity } from "@/types/broka";

function rangeFromSearch(value: string | null): PulseWindow {
  return value === "30" ? "30" : "7";
}

function OverviewBody({ admin }: { admin: AdminIdentity }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const range = rangeFromSearch(searchParams.get("pulse"));
  const windowDays = Number(range);
  const windowQuery = useMemo(() => new URLSearchParams({ window_days: range }), [range]);
  // One read gives the grouped figures, the decision feed and the pulse the
  // other sections render, so the pulse is computed once per refresh.
  const command = useAdminResource("commandCenter", windowQuery);
  // When that read fails - an older backend without it (404) or an error -
  // the sections that existed before it keep working from their own
  // endpoints, so one new aggregate cannot take the whole page down.
  const legacy = command.isError;
  const commandMissing = isEndpointMissing(command.error);
  const legacyPulse = useAdminResource("intelligencePulse", windowQuery, legacy);
  const legacyInsights = useAdminResource("intelligenceInsights", windowQuery, legacy);
  const summary = useAdminResource("summary");
  const health = useAdminResource("health");
  const snapshot = useAdminResource("opsSnapshot");
  const serviceHealth = useAdminResource("serviceHealth");
  const stream = useAlertsStream();

  const now = useClientNow();
  // The same range EngagementTrends and MarketplaceActivity request, so React
  // Query serves one response to all three panels.
  const trendRangeValue = useMemo(
    () => (now ? trendRange(windowDays, now) : { from: "", to: "", bucket: "day" as const }),
    [windowDays, now],
  );
  const trendSeries = useTimeseries(trendRangeValue, Boolean(now));

  const pulseData = command.data?.pulse ?? legacyPulse.data;
  const pulseLoading = command.isLoading || (legacy && legacyPulse.isLoading);
  const pulseError = legacy ? legacyPulse.error : command.error;
  const insightsData = command.data?.decisions ?? legacyInsights.data;
  const insightsLoading = command.isLoading || (legacy && legacyInsights.isLoading);
  const insightsError = legacy ? legacyInsights.error : command.error;
  const retryPulse = () => void (legacy ? legacyPulse.refetch() : command.refetch());

  function changeRange(value: PulseWindow) {
    const next = new URLSearchParams(searchParams.toString());
    if (value === "30") next.set("pulse", "30"); else next.delete("pulse");
    const search = next.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
  }

  const summaryState = summary.isLoading ? "loading" : summary.isError ? "error" : summary.data ? "ready" : "schema-unavailable" as const;
  const snapshotMissing = isEndpointMissing(snapshot.error);
  const snapshotState = snapshot.isLoading ? "loading" : snapshotMissing ? "not-deployed" : snapshot.isError ? "error" : snapshot.data ? "ready" : "unavailable" as const;
  const healthState = serviceHealth.isLoading ? "loading" : isEndpointMissing(serviceHealth.error) ? "not-deployed" : serviceHealth.isError ? "error" : serviceHealth.data ? "ready" : "unavailable" as const;
  const intelligenceMissing = legacy && isEndpointMissing(legacyPulse.error);
  const apiState = health.isLoading ? "checking" : health.isSuccess ? "healthy" : "failed";
  const connectionBadge = {
    checking: { tone: "neutral" as const, label: "Checking backend" },
    healthy: { tone: "success" as const, label: "Backend healthy" },
    failed: { tone: "danger" as const, label: "Backend health failed" },
  }[apiState];
  const liveBadge = stream.status === "connected" ? { tone: "success" as const, label: "Alert stream live" } : stream.status === "connecting" ? { tone: "warning" as const, label: "Stream connecting" } : { tone: "neutral" as const, label: "Stream offline" };

  // Marketplace lens: supply, demand and the deals they become.
  const marketplaceLens = (
    <>
      <section aria-labelledby="marketplace-title" className="deck-enter space-y-4">
        <SectionHeading
          id="marketplace-title"
          eyebrow="Marketplace intelligence"
          title="Supply, demand and activity"
          description="Counts the pulse measured in this window; a missing figure stays missing."
          actions={<Link href="/market" className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white">Marketplace <ArrowRight size={12} aria-hidden="true" /></Link>}
        />
        <div className="spectrum-line" aria-hidden="true" />
        {pulseLoading ? <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5" aria-busy="true">{Array.from({ length: 10 }, (_, index) => <div key={index} className="skeleton h-[148px]" />)}</div> : null}
        {!pulseLoading && !pulseData && pulseError ? (intelligenceMissing
          ? <UnavailablePanel title="Founder intelligence needs the upgraded BROKA API" detail="GET /admin/intelligence/pulse is not served by the connected backend yet. The verified platform totals still work; the pulse, North Star indicators and targets appear after the backend deploy." />
          : <UnavailablePanel title="The marketplace pulse could not be loaded" detail={pulseError instanceof Error ? pulseError.message : "The marketplace pulse could not be loaded."} action={<button type="button" onClick={retryPulse} className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-200"><RefreshCw size={12} aria-hidden="true" />Retry</button>} />) : null}
        {pulseData ? <PulseTiles pulse={pulseData} /> : null}
        <MarketplaceMovement snapshot={snapshot.data} state={snapshotState} />
        <MarketplaceActivity windowDays={windowDays} />
      </section>

      <section aria-labelledby="engagement-title" className="deck-enter space-y-3">
        <SectionHeading id="engagement-title" eyebrow="Growth and engagement" title="How use and sign-ups are moving" />
        <EngagementTrends windowDays={windowDays} />
      </section>
    </>
  );

  // Money lens: earned, spent, and progress against the founder's targets.
  const moneyLens = (
    <>
      <section aria-labelledby="money-title" className="deck-enter space-y-3">
        <SectionHeading
          id="money-title"
          eyebrow="Revenue and financial performance"
          title="What BROKA earned and spent"
          description="Commission is recognised from released deals; it is not reconciled bank cash."
        />
        {pulseData ? <FinancialIntelligence pulse={pulseData} /> : (
          <Panel eyebrow="Financial intelligence" title="Platform economics">
            <div className="space-y-2" aria-busy="true"><div className="skeleton h-20" /><div className="skeleton h-20" /></div>
          </Panel>
        )}
      </section>
      {pulseData ? <TargetsPanel pulse={pulseData} /> : null}
    </>
  );

  // Trust and operations lens: complaints deadlines, dependency probes and queues.
  const trustLens = (
    <>
      <section aria-labelledby="trust-title" className="deck-enter space-y-3">
        <SectionHeading id="trust-title" eyebrow="Trust and safety" title="Complaints and their deadlines" description="Flagged, suspended and restricted accounts, disputes and fraud are in the verified totals lens." />
        {pulseData ? (
          <Panel
            eyebrow="Trust"
            title="Complaints desk"
            description="First-reply deadlines: urgent 4h, high 24h, normal 72h, low 5 days. Age and deadline, not colour alone."
            actions={<Link href="/complaints" className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white">Open desk <ArrowRight size={12} aria-hidden="true" /></Link>}
          >
            <TrustStrip pulse={pulseData} />
          </Panel>
        ) : (
          <Panel eyebrow="Trust" title="Complaints desk">
            <p className="text-xs text-slate-500">The complaints summary arrives with the intelligence pulse. <Link href="/complaints" className="text-slate-300 underline decoration-white/20 underline-offset-2">Open the complaints desk</Link> for the live queue.</p>
          </Panel>
        )}
      </section>
      <section aria-labelledby="health-title" className="deck-enter space-y-3">
        <SectionHeading id="health-title" eyebrow="System health" title="Services, queues and risk" />
        <OperationsAndRisk snapshot={snapshot.data} health={serviceHealth.data} pulse={pulseData} snapshotState={snapshotState} healthState={healthState} />
      </section>
    </>
  );

  // Verified totals lens: the former always-on sections, one click away.
  const totalsLens = (
    <>
      {commandMissing ? (
        <UnavailablePanel
          compact
          title="The grouped Command Center figures need the upgraded BROKA API"
          detail="GET /admin/command-center is not served by the connected backend yet. The sections below read their own endpoints until it is."
        />
      ) : (
        <ExecutiveOverview data={command.data} isLoading={command.isLoading} error={command.error} onRetry={() => void command.refetch()} />
      )}

      <section aria-labelledby="live-activity-title" className="deck-enter space-y-3">
        <SectionHeading
          id="live-activity-title"
          eyebrow="Real-time activity"
          title="Who is in the app now"
          description="Foreground heartbeats only. The full picture, with DAU, WAU, MAU and retention, is on User intelligence."
          actions={<Link href="/analytics/users" className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:text-white">User intelligence <ArrowRight size={12} aria-hidden="true" /></Link>}
        />
        <LiveActivityStrip />
      </section>

      <KpiGrid state={summaryState} summary={summary.data} />
    </>
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="deck-enter grid gap-4 xl:grid-cols-[minmax(0,1fr)_344px]">
        <div className="min-w-0 space-y-4">
          <PulseHero
            pulse={pulseData}
            adminName={admin.displayName}
            range={range}
            onRangeChange={changeRange}
            status={<>
              <StatusBadge tone={connectionBadge.tone}>{connectionBadge.label}</StatusBadge>
              <StatusBadge tone={liveBadge.tone}>{liveBadge.label}</StatusBadge>
            </>}
          />
          <NexusMetricStrip
            command={command.data}
            summary={summary.data}
            series={trendSeries.data?.series}
            windowDays={windowDays}
          />
        </div>

        <div className="min-w-0 xl:self-start">
          <JarvisContextPanel
            contextLabel="the Command Center"
            windowDays={windowDays}
            className="xl:max-h-[600px]"
          />
          <NexusQuickActions className="mt-4" />
        </div>
      </div>

      <NexusPlatformOverview
        series={trendSeries.data?.series}
        windowDays={windowDays}
        onWindowChange={(days) => changeRange(days === 30 ? "30" : "7")}
        isLoading={!now || trendSeries.isLoading}
        isError={trendSeries.isError}
        error={trendSeries.error}
        onRetry={() => void trendSeries.refetch()}
        health={serviceHealth.data}
        generatedAt={trendSeries.data?.to ?? command.data?.generated_at}
      />

      <section aria-label="Platform highlights" className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Link href="/alerts" className="nx-panel-quiet focus-ring group flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:border-rose-400/40 hover:shadow-[0_14px_34px_-16px_rgba(239,68,68,0.4)]">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-rose-400/35 bg-rose-500/15 text-rose-300 shadow-[0_0_18px_-4px_rgba(239,68,68,0.4)]" aria-hidden="true">
            <ShieldAlert size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Attention &amp; alerts</p>
            <p className="mt-0.5 truncate font-display text-[15px] font-bold text-white">
              {insightsData ? `${insightsData.counts.critical ?? 0} critical · ${insightsData.counts.warning ?? 0} warnings` : "Inspect alert queue"}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-400/80">
              {snapshot.data ? `${snapshot.data.disputes.cases_active} active disputes · ${snapshot.data.fraud.events_open} open fraud` : "Real-time backend signal ledger"}
            </p>
          </div>
          <span className="shrink-0 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition group-hover:border-rose-300/35 group-hover:text-white">View →</span>
        </Link>

        <Link href="/market" className="nx-panel-quiet focus-ring group flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:border-[#00D4FF]/45 hover:shadow-[0_14px_34px_-16px_rgba(0,212,255,0.4)]">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#00D4FF]/35 bg-[#00D4FF]/15 text-[#7ceeff] shadow-[0_0_18px_-4px_rgba(0,212,255,0.4)]" aria-hidden="true">
            <Store size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Marketplace supply</p>
            <p className="mt-0.5 truncate font-display text-[15px] font-bold text-white">
              {pulseData ? `${pulseData.balance.active_sellers.toLocaleString("en-KE")} active sellers` : "Marketplace rankings"}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-400/80">
              {pulseData ? `${pulseData.balance.active_buyers.toLocaleString("en-KE")} buyers in ${windowDays}d window` : "Listings, conversion & county balance"}
            </p>
          </div>
          <span className="shrink-0 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition group-hover:border-[#00D4FF]/40 group-hover:text-white">Open →</span>
        </Link>

        <Link href="/service-health" className="nx-panel-quiet focus-ring group flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:border-[#22C55E]/40 hover:shadow-[0_14px_34px_-16px_rgba(34,197,94,0.38)]">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300 shadow-[0_0_18px_-4px_rgba(34,197,94,0.38)]" aria-hidden="true">
            <Activity size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">System activity</p>
            <p className="mt-0.5 truncate font-display text-[15px] font-bold text-white">
              {serviceHealth.data
                ? `${serviceHealth.data.checks.filter((c) => c.status === "ok").length} of ${serviceHealth.data.checks.length} checks healthy`
                : apiState === "healthy"
                  ? "Core API verified"
                  : "Check service health"}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-400/80">
              {stream.status === "connected" ? "Live alert stream connected" : "Dependency probes & worker diagnostics"}
            </p>
          </div>
          <span className="shrink-0 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-slate-200 transition group-hover:border-emerald-300/35 group-hover:text-white">Inspect →</span>
        </Link>
      </section>

      <section id="decisions" aria-labelledby="decisions-title" className="deck-enter scroll-mt-24 space-y-3">
        <SectionHeading
          id="decisions-title"
          eyebrow="Priority decisions"
          title="What needs a decision"
          description="Ranked by severity from backend signals and live queues. Each item names its evidence; none acts on an account by itself."
        />
        <div className="spectrum-line" aria-hidden="true" />
        <PriorityQueue
          insights={insightsData}
          insightsLoading={insightsLoading}
          insightsError={insightsError}
          onRetryInsights={retryPulse}
          snapshot={snapshot.data}
          health={serviceHealth.data}
          snapshotState={snapshotState}
          windowDays={windowDays}
        />
      </section>

      <NexusLenses
        label="Command Center detail"
        lenses={[
          { id: "marketplace", label: "Marketplace & growth", hint: "Supply, demand, deals and engagement", render: () => marketplaceLens },
          { id: "money", label: "Money", hint: "Revenue, costs and founder targets", render: () => moneyLens },
          { id: "trust", label: "Trust & operations", hint: "Complaints, dependency probes and queues", render: () => trustLens },
          { id: "totals", label: "Verified totals", hint: "Executive overview, live presence and summary counts", render: () => totalsLens },
        ]}
      />
    </div>
  );
}

export function Overview({ admin }: { admin: AdminIdentity }) {
  return <Suspense fallback={null}><OverviewBody admin={admin} /></Suspense>;
}
