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
import { trendRange } from "@/components/dashboard/command-center/engagement-trends";
import { formatShortDate } from "@/lib/format";
import type { AdminIdentity } from "@/types/broka";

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

  it("pins formatShortDate and trendRange to UTC so SSR/client timezones cannot disagree", () => {
    const originalTz = process.env.TZ;
    try {
      process.env.TZ = "America/Los_Angeles";
      expect(formatShortDate("2026-11-17")).toBe("17 Nov");
      // 2026-12-17T02:00:00Z is Dec 16 in America/Los_Angeles (UTC-8), but Dec 17 in UTC.
      expect(trendRange(7, new Date("2026-12-17T02:00:00Z"))).toEqual({
        from: "2026-12-10",
        to: "2026-12-17",
        bucket: "day",
      });

      process.env.TZ = "Asia/Tokyo";
      expect(formatShortDate("2026-11-17")).toBe("17 Nov");
      expect(trendRange(7, new Date("2026-12-17T02:00:00Z"))).toEqual({
        from: "2026-12-10",
        to: "2026-12-17",
        bucket: "day",
      });
    } finally {
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    }
  });
});
