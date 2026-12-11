import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UsersTable } from "@/components/dashboard/users-table";
import { AnswerBlock } from "@/components/jarvis/answer";
import { ZenoCommandBar } from "@/components/jarvis/core/command-bar";
import { JarvisProvider } from "@/components/jarvis/provider";
import { MarketOverviewSchema } from "@/lib/api/market-schemas";
import { AdminResourceSchemas } from "@/lib/api/schemas";
import { commandCentreFixture, installProxy } from "./fixtures/jarvis-proxy";

vi.mock("next/navigation", () => ({
  usePathname: () => "/assistant/core",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("MarketOverviewSchema", () => {
  it("parses valid market overview KPIs and is registered on AdminResourceSchemas", () => {
    const parsed = MarketOverviewSchema.parse({
      window: { start: "2026-12-01T00:00:00Z", end: "2026-12-08T00:00:00Z", days: 7 },
      live_listings: 120,
      new_listings: 18,
      deals_agreed: 9,
      deals_completed: 6,
      gmv_kes: 245000,
      avg_deal_kes: 40833.33,
      disputes_opened: 1,
      active_stores: 34,
      generated_at: "2026-12-08T12:00:00Z",
    });
    expect(parsed.gmv_kes).toBe(245000);
    expect(parsed.avg_deal_kes).toBe(40833.33);
    expect(AdminResourceSchemas.marketOverview).toBe(MarketOverviewSchema);

    const noDeals = MarketOverviewSchema.parse({
      window: { start: "2026-12-01T00:00:00Z", end: "2026-12-08T00:00:00Z", days: 7 },
      live_listings: 0,
      new_listings: 0,
      deals_agreed: 0,
      deals_completed: 0,
      gmv_kes: 0,
      avg_deal_kes: null,
      disputes_opened: 0,
      active_stores: 0,
      generated_at: "2026-12-08T12:00:00Z",
    });
    expect(noDeals.avg_deal_kes).toBeNull();
  });
});

describe("UsersTable moderation actions", () => {
  const sampleUsers = [
    {
      id: "u-active",
      name: "Alice Wanjiku",
      email: "alice@example.com",
      phone: "+254712345678",
      trust_score: 88,
      trust_band: "high",
      completed_deals: 12,
      rating: 4.9,
      is_admin: false,
      is_verified: true,
      is_flagged: false,
      account_status: "active" as const,
      suspended_until: null,
      created_at: "2026-12-01T10:00:00Z",
    },
    {
      id: "u-banned",
      name: "Bob Kamau",
      email: "bob@example.com",
      phone: "+254700000001",
      trust_score: 20,
      trust_band: "low",
      completed_deals: 1,
      rating: 2.1,
      is_admin: false,
      is_verified: false,
      is_flagged: true,
      account_status: "suspended" as const,
      suspended_until: null,
      created_at: "2026-12-02T10:00:00Z",
    },
  ];

  function renderTable() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
      <QueryClientProvider client={client}>
        <UsersTable users={sampleUsers} />
      </QueryClientProvider>,
    );
  }

  it("renders Banned badge for permanent suspension and opens Flag modal with CONFIRM guard", () => {
    renderTable();
    expect(screen.getAllByText("Verified").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Banned").length).toBeGreaterThan(0);

    const flagButtons = screen.getAllByRole("button", { name: /^Flag$/i });
    fireEvent.click(flagButtons[0]);

    const dialog = screen.getByRole("dialog", { name: "Flag account" });
    const confirmBtn = within(dialog).getByRole("button", { name: /Flag account/i });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText(/Reason/i), { target: { value: "Suspicious duplicate listings" } });
    expect(confirmBtn).toBeDisabled();

    fireEvent.change(within(dialog).getByLabelText(/Type CONFIRM/i), { target: { value: "CONFIRM" } });
    expect(confirmBtn).toBeEnabled();
  });
});

describe("Jarvis voice controls (STT & TTS)", () => {
  beforeEach(() => {
    const proxy = installProxy();
    proxy.resources.set("admin/command-center", { status: 200, body: commandCentreFixture() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders STT microphone and TTS auto-speak controls in ZenoCommandBar", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <JarvisProvider>
          <ZenoCommandBar />
        </JarvisProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("button", { name: "Speak question (STT)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /auto-speak/i })).toBeInTheDocument();
  });

  it("renders Listen button on AnswerBlock and calls onToggleSpeak", () => {
    const onToggleSpeak = vi.fn();
    render(
      <AnswerBlock
        headline="Revenue rose 12% this week."
        summary="Escrow completions increased across Nairobi and Kisumu."
        evidence={[]}
        speakState="idle"
        onToggleSpeak={onToggleSpeak}
      />,
    );
    const listenBtn = screen.getByRole("button", { name: "Listen to answer" });
    fireEvent.click(listenBtn);
    expect(onToggleSpeak).toHaveBeenCalledTimes(1);
  });
});
