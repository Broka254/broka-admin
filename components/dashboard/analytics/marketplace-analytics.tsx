"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { DateRangePicker, type DateRangeSelection } from "@/components/dashboard/date-range-picker";
import { DataFreshness } from "@/components/intelligence/visuals";
import { ResourceState, UnavailablePanel } from "@/components/ui/primitives";
import { AdminRequestError, isEndpointMissing } from "@/hooks/use-admin-resource";
import { useTimeseries } from "@/hooks/use-timeseries";
import { useUrlDateRange } from "@/hooks/use-url-date-range";
import { formatCompact, formatShortDate } from "@/lib/format";
import type { TimeseriesPoint } from "@/lib/api/revenue";

function defaultRange(): DateRangeSelection {
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - 30);
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10), bucket: "day" };
}

export function AnalyticsWindowNote({ selection }: { selection: DateRangeSelection }) {
  return (
    <p className="text-[10px] leading-4 text-slate-600">
      Window {formatShortDate(selection.from)} → {formatShortDate(selection.to)} · {selection.bucket} buckets · stored in the URL so a reload or a shared link reopens it.
    </p>
  );
}

export function MarketplaceAnalytics() {
  const fallback = useMemo(defaultRange, []);
  const [selection, setSelection] = useUrlDateRange(fallback);
  const query = useTimeseries(selection);
  return (
    <section aria-label="Marketplace analytics" className="space-y-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <DateRangePicker {...selection} onChange={setSelection} />
        <DataFreshness
          label="Server-computed series"
          state={query.isLoading ? "loading" : query.isError ? "error" : "ready"}
          windowLabel={`${selection.from} → ${selection.to} · ${selection.bucket}`}
          source="GET /admin/analytics/timeseries. Buckets with no recorded activity are absent; this view never fills them with zeros."
        />
      </div>
      <AnalyticsWindowNote selection={selection} />
      <TimeseriesBody
        isLoading={query.isLoading}
        isError={query.isError}
        error={query.error}
        series={query.data?.series}
        charts={MARKETPLACE_CHARTS}
        emptyMessage="No marketplace series returned for this range."
      />
    </section>
  );
}

export interface AnalyticsChartDef {
  key: string;
  title: string;
  subtitle: string;
  money?: boolean;
  /** False for a series whose buckets must not be summed (distinct active
   * accounts per day): the chart reports its peak instead of a total. */
  additive?: boolean;
  /** Verified workspace where the same records can be inspected. */
  href?: string;
  linkLabel?: string;
}

export const MARKETPLACE_CHARTS: AnalyticsChartDef[] = [
  { key: "gmv_minor", title: "GMV", subtitle: "Gross merchandise value agreed per bucket", money: true, href: "/deals", linkLabel: "Open deals" },
  { key: "deals_agreed", title: "Deals agreed", subtitle: "Agreed deals per bucket", href: "/deals", linkLabel: "Open deals" },
  { key: "listings_created", title: "Listings created", subtitle: "New listings per bucket", href: "/listings", linkLabel: "Open listings" },
  { key: "disputes_opened", title: "Disputes opened", subtitle: "New disputes per bucket", href: "/disputes", linkLabel: "Open disputes" },
];

export function TimeseriesBody({
  isLoading,
  isError,
  error,
  series,
  charts,
  emptyMessage,
}: {
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  series: Record<string, TimeseriesPoint[]> | undefined;
  charts: AnalyticsChartDef[];
  emptyMessage: string;
}) {
  const missing =
    error instanceof AdminRequestError &&
    (isEndpointMissing(error) ||
      error.code === "endpoint_unavailable" ||
      error.code === "path_not_allowlisted" ||
      error.code === "contract_not_registered");
  if (isLoading) return <ResourceState state="loading" message="Loading analytics series." />;
  if (isError && missing) {
    return (
      <UnavailablePanel
        title="Analytics endpoint not deployed"
        detail="The backend does not serve GET /admin/analytics/timeseries yet. These charts will activate automatically once the endpoint is deployed."
        compact
      />
    );
  }
  if (isError) {
    return (
      <ResourceState
        state="error"
        message={error instanceof Error ? error.message : "Unable to load analytics data."}
      />
    );
  }
  // A series whose every bucket is null was not measured (active_users before
  // tracking began): it is missing, not a chart of nothing.
  const available = charts.filter((chart) => (series?.[chart.key] ?? []).some((point) => point.v !== null));
  if (available.length === 0) return <ResourceState state="empty" message={emptyMessage} />;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 xl:grid-cols-2">
        {available.map((chart) => (
          <SeriesChart
            key={chart.key}
            def={chart}
            points={series?.[chart.key] ?? []}
          />
        ))}
      </div>
      <p className="text-[10px] leading-4 text-slate-400">
        {available.length} of {charts.length} series returned data. A missing series is shown as unavailable, never as a flat zero line.
      </p>
    </div>
  );
}

export function SeriesChart({ def, points }: { def: AnalyticsChartDef; points: TimeseriesPoint[] }) {
  const rows = useMemo(
    () => points.map((point) => ({ t: point.t, v: point.v })),
    [points],
  );
  const formatValue = (value: number) =>
    def.money ? formatCompact(value) : new Intl.NumberFormat("en", { notation: "compact" }).format(value);
  const first = points[0];
  const last = points[points.length - 1];
  // A null bucket was not measured: it adds nothing to the total and can
  // never be the highest value.
  const measured = points.flatMap((point) => (point.v === null ? [] : [point.v]));
  const total = measured.reduce((sum, value) => sum + value, 0);
  const highest = measured.length ? Math.max(...measured) : 0;
  const additive = def.additive !== false;
  // Every measured bucket is zero: real data, but an axis-only chart reads as
  // broken. Name it inside the plot area instead of leaving blank axes.
  const allZero = measured.length > 0 && measured.every((value) => value === 0);
  const summary = `${def.title}: ${points.length} ${points.length === 1 ? "bucket" : "buckets"} from ${formatShortDate(first.t)} to ${formatShortDate(last.t)}.${additive ? ` Total ${formatValue(total)}.` : ""} Highest ${formatValue(highest)}.${allZero ? " No activity was recorded in any measured bucket." : ""}`;
  return (
    <figure className="data-panel hud-frame hud-frame--dim group flex flex-col p-4 transition duration-200 hover:-translate-y-0.5 hover:border-[#8b75ff]/30">
      <figcaption className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#a895ff]">{def.title}</p>
          <h3 className="mt-1 font-display text-[15px] font-bold tracking-[-0.02em] text-white">{def.subtitle}</h3>
        </div>
        <span className="serial shrink-0 rounded-full border border-white/[0.08] bg-black/25 px-2 py-0.5 tabular-nums">{points.length} pts</span>
      </figcaption>
      <div className="spectrum-line mt-2.5" aria-hidden="true" />
      <div
        className="chart-aura relative mt-3 h-52"
        data-testid={`timeseries-chart-${def.key}`}
        role="img"
        aria-label={summary}
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`fill-${def.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8b75ff" stopOpacity={0.26} />
                <stop offset="48%" stopColor="#54d7e9" stopOpacity={0.2} />
                <stop offset="100%" stopColor="#54d7e9" stopOpacity={0.015} />
              </linearGradient>
              <linearGradient id={`stroke-${def.key}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#8b75ff" />
                <stop offset="100%" stopColor="#54d7e9" />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(190,203,232,0.08)" vertical={false} />
            <XAxis
              dataKey="t"
              tickFormatter={(value: string) => formatShortDate(value)}
              tick={{ fill: "#8491ac", fontSize: 11 }}
              axisLine={{ stroke: "rgba(190,203,232,0.16)" }}
              tickLine={false}
              minTickGap={28}
            />
            <YAxis
              domain={[0, "dataMax"]}
              allowDecimals={false}
              tickFormatter={formatValue}
              tick={{ fill: "#8491ac", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={48}
            />
            <Tooltip
              labelFormatter={(value: string) => formatShortDate(String(value))}
              formatter={(value) => [
                def.money ? formatCompact(Number(value)) : Number(value).toLocaleString("en-KE"),
                def.title,
              ]}
              contentStyle={{
                background: "#0d1424",
                border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 8,
                fontSize: 12,
                color: "#f7f7fc",
              }}
              cursor={{ stroke: "rgba(139,117,255,0.35)", strokeDasharray: "3 3" }}
            />
            {/* Linear, not monotone-spline: daily buckets are discrete counts,
                and a smoothing spline invents peaks/valleys between them. */}
            <Area
              type="linear"
              dataKey="v"
              name={def.title}
              stroke={`url(#stroke-${def.key})`}
              fill={`url(#fill-${def.key})`}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 3, fill: "#54d7e9" }}
              connectNulls={false}
            />
          </AreaChart>
        </ResponsiveContainer>
        {allZero ? (
          <p className="pointer-events-none absolute inset-0 grid place-items-center">
            <span className="max-w-[92%] rounded-full border border-white/[0.09] bg-[#080a14]/85 px-3 py-1.5 text-center text-[11px] font-medium leading-5 text-slate-300">
              No activity recorded — 0 across {points.length} measured {points.length === 1 ? "bucket" : "buckets"}
            </span>
          </p>
        ) : null}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.055] pt-2">
        <span className="text-[10px] tabular-nums text-slate-400">{additive ? `Total ${formatValue(total)}` : `Peak ${formatValue(highest)}`} · units from the backend series</span>
        {def.href ? (
          <Link href={def.href} className="focus-ring inline-flex items-center gap-1 text-[10px] font-semibold text-slate-500 transition hover:text-[#ded8ff]">
            {def.linkLabel ?? "Open workspace"}
            <ArrowUpRight size={10} aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </figure>
  );
}
