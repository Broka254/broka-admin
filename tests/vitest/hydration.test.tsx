import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { AlertCenter } from "@/components/dashboard/alert-center";
import { MarketplaceAnalytics } from "@/components/dashboard/analytics/marketplace-analytics";
import { Overview } from "@/components/dashboard/overview";
import { ResourceWorkspace } from "@/components/dashboard/resource-workspace";
import { UserIntelligenceView } from "@/components/dashboard/user-intelligence/user-intelligence-view";
import { ComplaintsDesk } from "@/components/complaints/complaints-desk";
import { EmailComposer } from "@/components/email/email-composer";
import { GrowthView } from "@/components/intelligence/growth-view";
import { IntelligenceView } from "@/components/intelligence/intelligence-view";
import { MarketView } from "@/components/intelligence/market-view";
import { ZenoCommandBar } from "@/components/jarvis/core/command-bar";
import { JarvisProvider } from "@/components/jarvis/provider";
import { CommandCentreView } from "@/components/jarvis/views/command-centre";
import { InvestigationStudioView } from "@/components/jarvis/views/studio";
import { LiveFeedView } from "@/components/jarvis/views/live-feed";
import { AdminShell } from "@/components/layout/admin-shell";
import { OperationsView } from "@/components/operations/operations-view";
import { ReportsCenter } from "@/components/reports/reports-center";
import { ReportBuilder } from "@/components/reports/report-builder";
import CommunicationsPage from "@/app/(dashboard)/communications/page";
import ProductionCostsPage from "@/app/(dashboard)/production-costs/page";
import RevenuePage from "@/app/(dashboard)/revenue/page";
import { LoginForm } from "@/components/auth/login-form";
import { PulseHero } from "@/components/intelligence/founder-pulse";
import { DataFreshness } from "@/components/intelligence/visuals";
import { FreshnessTag } from "@/components/jarvis/ui/primitives";
import { RelativeTime } from "@/components/ui/relative-time";
import { trendRange } from "@/components/dashboard/command-center/engagement-trends";
import type { Pulse } from "@/lib/api/intelligence-schemas";
import { formatDateOnly, formatDateTime, formatShortDate, formatTimeOnly } from "@/lib/format";
import { formatLocalDate } from "@/lib/utils";
import type { AdminIdentity } from "@/types/broka";

const PULSE_FIXTURE: Pulse = {
  generated_at: "2026-12-16T23:59:10.000Z",
  window: {
    from: "2026-12-10",
    to: "2026-12-16",
    previous_from: "2026-12-03",
    previous_to: "2026-12-09",
    days: 7,
  },
  metrics: {
    new_users: { current: 12, previous: 10, change_pct: 20 },
    new_listings: { current: 8, previous: 6, change_pct: 33.3 },
    conversations_started: { current: 5, previous: 4, change_pct: 25 },
  },
  liquidity: {
    target_pct: 50,
    current: {
      cohort_from: "2026-12-03",
      cohort_to: "2026-12-09",
      eligible: 10,
      with_buyer_contact: 6,
      rate_pct: 60,
      median_hours_to_first_contact: 4,
    },
    previous: {
      cohort_from: "2026-11-26",
      cohort_to: "2026-12-02",
      eligible: 10,
      with_buyer_contact: 5,
      rate_pct: 50,
      median_hours_to_first_contact: 5,
    },
  },
  seller_response: {
    target_pct: 50,
    current: { eligible: 8, replied_24h: 5, rate_pct: 62.5, median_reply_minutes: 30 },
    previous: { eligible: 6, replied_24h: 3, rate_pct: 50, median_reply_minutes: 45 },
    truncated: false,
  },
  balance: { active_buyers: 20, active_sellers: 10, buyers_per_seller: 2 },
  complaints: {
    open: 1,
    open_feedback: 0,
    open_by_severity: {},
    unanswered: 0,
    sla_breached: 0,
    sla_breached_urgent: 0,
    oldest_unanswered_hours: null,
    filed: { current: 1, previous: 2, change_pct: -50 },
    feedback_filed: 0,
    by_category: {},
    median_response_hours_90d: 2,
    repeat_reported_users: [],
    sla_hours: {},
  },
  revenue: {
    current: { income_minor: 0, costs_minor: 0, estimated_costs_minor: 0, profit_minor: 0, streams: [] },
    previous: { income_minor: 0, costs_minor: 0, estimated_costs_minor: 0, profit_minor: 0, streams: [] },
    trailing_30d: { income_minor: 0, costs_minor: 0, estimated_costs_minor: 0, profit_minor: 0, streams: [] },
  },
  targets: [],
  break_even: {
    fixed_monthly_cost_minor: 0,
    income_30d_minor: 0,
    costs_30d_minor: 0,
    net_30d_minor: 0,
    coverage_pct: null,
    gap_minor: 0,
  },
  monetisation: {},
  staff_excluded: true,
  definitions: {},
};

const ADMIN: AdminIdentity = {
  isAdmin: true,
  displayName: "Admin",
  roleLabel: "admin",
};

beforeAll(() => {
  const w = window as unknown as Record<string, unknown>;
  if (!("ResizeObserver" in window)) {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    w.ResizeObserver = ResizeObserverStub;
    globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  }
});

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function collectHydrationErrors(
  renderServer: () => React.ReactNode,
  renderClient: () => React.ReactNode = renderServer,
  between?: () => void,
): string[] {
  const errors: string[] = [];
  const spy = vi.spyOn(console, "error").mockImplementation((...args) => {
    errors.push(args.map(String).join(" "));
  });
  const html = renderToString(renderServer());
  between?.();
  const container = document.createElement("div");
  container.innerHTML = html;
  document.body.appendChild(container);
  let root: ReturnType<typeof hydrateRoot> | null = null;
  try {
    act(() => {
      root = hydrateRoot(container, renderClient());
    });
  } finally {
    act(() => {
      root?.unmount();
    });
    container.remove();
    spy.mockRestore();
  }
  return errors.filter((line) => /hydrat|mismatch|didn't match/i.test(line));
}

function wrap(node: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{node}</QueryClientProvider>;
}

describe("SSR -> client hydration across all dashboard pages", () => {
  const pages: Array<[string, () => React.ReactNode]> = [
    ["LoginForm", () => <LoginForm />],
    ["AdminShell + Overview", () => <AdminShell admin={ADMIN} apiConfigured><Overview admin={ADMIN} /></AdminShell>],
    ["IntelligenceView", () => <IntelligenceView />],
    ["GrowthView", () => <GrowthView />],
    ["MarketView", () => <MarketView />],
    ["OperationsView", () => <OperationsView />],
    ["ProductionCostsPage", () => <ProductionCostsPage />],
    ["RevenuePage", () => <RevenuePage />],
    ["CommunicationsPage", () => <CommunicationsPage />],
    ["AlertCenter", () => <AlertCenter />],
    ["ComplaintsDesk", () => <ComplaintsDesk />],
    ["ReportsCenter", () => <ReportsCenter />],
    ["ReportBuilder", () => <ReportBuilder />],
    ["EmailComposer", () => <EmailComposer />],
    ["MarketplaceAnalytics", () => <MarketplaceAnalytics />],
    ["UserIntelligenceView", () => <UserIntelligenceView />],
    ["ResourceWorkspace(users)", () => <ResourceWorkspace slug={["users"]} />],
    ["Jarvis CommandCentre", () => <JarvisProvider><ZenoCommandBar /><CommandCentreView /></JarvisProvider>],
    ["Jarvis Studio", () => <JarvisProvider><ZenoCommandBar /><InvestigationStudioView /></JarvisProvider>],
    ["Jarvis LiveFeed", () => <JarvisProvider><ZenoCommandBar /><LiveFeedView /></JarvisProvider>],
  ];

  it.each(pages)("%s hydrates cleanly with matching clock", (_name, renderPage) => {
    expect(collectHydrationErrors(() => wrap(renderPage()))).toEqual([]);
  });

  it.each(pages)("%s hydrates cleanly across UTC midnight / timezone day boundary", (_name, renderPage) => {
    vi.useFakeTimers();
    // Server renders at 2026-12-16 23:59:59.900 UTC; client hydrates 200ms later on 2026-12-17.
    vi.setSystemTime(new Date("2026-12-16T23:59:59.900Z"));
    const errors = collectHydrationErrors(
      () => wrap(renderPage()),
      () => wrap(renderPage()),
      () => {
        vi.setSystemTime(new Date("2026-12-17T00:00:00.100Z"));
      },
    );
    expect(errors).toEqual([]);
  });

  it("pins date/time helpers to explicit timezones so SSR and client cannot disagree", () => {
    const originalTz = process.env.TZ;
    const instant = "2026-12-17T02:00:00.000Z";
    const sampleDate = new Date(instant);
    try {
      process.env.TZ = "America/Los_Angeles";
      const la = {
        short: formatShortDate("2026-11-17"),
        dateTime: formatDateTime(instant),
        dateOnly: formatDateOnly(instant),
        timeOnly: formatTimeOnly(instant),
        localNairobi: formatLocalDate(sampleDate),
        range: trendRange(7, sampleDate),
      };

      process.env.TZ = "Asia/Tokyo";
      const tokyo = {
        short: formatShortDate("2026-11-17"),
        dateTime: formatDateTime(instant),
        dateOnly: formatDateOnly(instant),
        timeOnly: formatTimeOnly(instant),
        localNairobi: formatLocalDate(sampleDate),
        range: trendRange(7, sampleDate),
      };

      expect(la).toEqual(tokyo);
      expect(la.short).toBe("17 Nov");
      // 2026-12-17T02:00:00Z is Dec 16 in America/Los_Angeles (UTC-8), Dec 17 in UTC and Africa/Nairobi (EAT).
      expect(la.range).toEqual({
        from: "2026-12-10",
        to: "2026-12-17",
        bucket: "day",
      });
      expect(la.localNairobi).toBe(formatLocalDate(sampleDate, "Africa/Nairobi"));
    } finally {
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    }
  });

  it("hydrates loaded relative-time components cleanly across a minute and UTC-day boundary", () => {
    vi.useFakeTimers();
    const generatedAt = "2026-12-16T23:59:10.000Z";
    const cases: Array<[string, () => React.ReactNode]> = [
      ["RelativeTime", () => <RelativeTime iso={generatedAt} prefix="Updated " />],
      ["DataFreshness", () => <DataFreshness generatedAt={generatedAt} label="Snapshot" state="ready" />],
      ["FreshnessTag", () => <FreshnessTag kind="snapshot" label="Snapshot" at={generatedAt} />],
      [
        "PulseHero",
        () => (
          <PulseHero
            pulse={PULSE_FIXTURE}
            adminName="Admin"
            range="7"
            onRangeChange={() => {}}
            status={<span>Ready</span>}
          />
        ),
      ],
    ];

    for (const [name, renderNode] of cases) {
      vi.setSystemTime(new Date("2026-12-16T23:59:59.900Z"));
      const errors = collectHydrationErrors(
        () => wrap(renderNode()),
        () => wrap(renderNode()),
        () => {
          // Cross both a relative-time minute boundary and UTC midnight before hydration.
          vi.setSystemTime(new Date("2026-12-17T00:01:00.100Z"));
        },
      );
      expect(errors, `${name} had hydration errors`).toEqual([]);
    }
  });
});
