"use client";

import { useMemo } from "react";

import { TimeseriesBody, type AnalyticsChartDef } from "@/components/dashboard/analytics/marketplace-analytics";
import { DataFreshness, Panel } from "@/components/intelligence/visuals";
import { useClientNow } from "@/hooks/use-client-now";
import { useTimeseries } from "@/hooks/use-timeseries";
import { coverageNote } from "@/lib/activity-format";

export const ENGAGEMENT_CHARTS: AnalyticsChartDef[] = [
  {
    key: "active_users",
    title: "Active accounts",
    subtitle: "Distinct accounts with foreground activity per UTC day",
    additive: false,
    href: "/analytics/users",
    linkLabel: "User intelligence",
  },
  { key: "signups", title: "Sign-ups", subtitle: "New accounts per day", href: "/users", linkLabel: "Open users" },
];

const EMPTY_TREND_RANGE = { from: "", to: "", bucket: "day" as const };

/** The same range MarketplaceActivity asks for, so the two share one request. */
export function trendRange(windowDays: number, now: Date = new Date()) {
  const toMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const from = new Date(toMs - windowDays * 86_400_000);
  const to = new Date(toMs);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), bucket: "day" as const };
}

export function EngagementTrends({ windowDays }: { windowDays: number }) {
  const now = useClientNow();
  const range = useMemo(() => (now ? trendRange(windowDays, now) : EMPTY_TREND_RANGE), [windowDays, now]);
  const ready = Boolean(now);
  const query = useTimeseries(range, ready);
  const coverage = query.data?.coverage?.active_users_started_on ?? null;
  return (
    <Panel
      tag="GRW/TR"
      eyebrow="Growth and engagement"
      title={`Active accounts and sign-ups, last ${windowDays} days`}
      description={coverageNote(coverage)}
    >
      <div className="deck-enter space-y-3">
        <DataFreshness
          label="Server-computed series"
          state={!ready || query.isLoading ? "loading" : query.isError ? "error" : "ready"}
          windowLabel={ready ? `${range.from} → ${range.to} · day` : undefined}
          source="GET /admin/analytics/timeseries: active_users and signups."
        />
        <TimeseriesBody
          isLoading={!ready || query.isLoading}
          isError={query.isError}
          error={query.error}
          series={query.data?.series}
          charts={ENGAGEMENT_CHARTS}
          emptyMessage="No sign-ups or measured activity in this window."
        />
      </div>
    </Panel>
  );
}
