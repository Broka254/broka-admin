// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  accessToken: "gate-live-access" as string | undefined,
  upstreamResponse: null as Response | null,
  lastPath: "" as string,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "broka_admin_access" && state.accessToken ? { value: state.accessToken } : undefined),
  }),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    upstreamFetch: vi.fn(async (path: string) => {
      state.lastPath = path;
      return state.upstreamResponse ?? new Response("{}", { status: 200 });
    }),
  };
});

import { GET } from "@/app/api/broka/[...path]/route";
import { parseAdminResource } from "@/lib/api/schemas";
import { buildIntelligenceWorkspaceFixture } from "./fixtures/phase4";
import financeFixture from "./fixtures/release-gate-live/finance-integrity.json";
import workerFixture from "./fixtures/release-gate-live/worker-diagnostics.json";
import modelProviderUsage from "./fixtures/release-gate-live/model-provider-usage.json";

function ctx(...segments: string[]) {
  return { params: Promise.resolve({ path: segments }) };
}

function req(path: string) {
  return new Request(`http://localhost:3010/api/broka${path}`, { method: "GET" });
}

describe("Release Gate A — live backend payload compatibility (regressions for 502 contract_validation_failed)", () => {
  beforeEach(() => {
    state.accessToken = "gate-live-access";
    state.upstreamResponse = null;
    state.lastPath = "";
  });

  it("parses real live /admin/finance-integrity flat econfirm count map and proxy returns 200", async () => {
    expect(parseAdminResource("financeIntegrity", financeFixture)).toBeTruthy();
    state.upstreamResponse = new Response(JSON.stringify(financeFixture), { status: 200 });
    const res = await GET(req("/api/broka/admin/finance-integrity"), ctx("admin", "finance-integrity"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.econfirm.funded).toBeTypeOf("number");
    expect(state.lastPath).toBe("/admin/finance-integrity");
  });

  it("parses real live worker last_pass (in_app_available/device_confirmed, no confirmed_delivered) and proxy returns 200", async () => {
    expect("confirmed_delivered" in (workerFixture.worker.last_pass as Record<string, unknown>)).toBe(false);
    expect(parseAdminResource("workerDiagnostics", workerFixture)).toBeTruthy();
    state.upstreamResponse = new Response(JSON.stringify(workerFixture), { status: 200 });
    const res = await GET(req("/api/broka/admin/communications/diagnostics/worker"), ctx("admin", "communications", "diagnostics", "worker"));
    expect(res.status).toBe(200);
  });

  it("accepts unpriced model_provider_usage rows with currency=null without rendering a priced zero", async () => {
    expect(modelProviderUsage.some((r: { currency: string | null }) => r.currency === null)).toBe(true);
    const fixture = buildIntelligenceWorkspaceFixture(true);
    (fixture.by_key.zeno as Record<string, unknown>).model_provider_usage = modelProviderUsage;
    const parsed = parseAdminResource("intelligenceWorkspace", fixture);
    const rows = (parsed.by_key.zeno as { model_provider_usage: Array<{ currency: string | null }> }).model_provider_usage;
    expect(rows.some((r) => r.currency === null)).toBe(true);

    state.upstreamResponse = new Response(JSON.stringify(fixture), { status: 200 });
    const res = await GET(req("/api/broka/admin/intelligence/workspace?days=30"), ctx("admin", "intelligence", "workspace"));
    expect(res.status).toBe(200);
  });

  it("forwards marketOverview to the backend overview endpoint and validates its contract", async () => {
    const payload = {
      window: { start: "2026-12-19T00:00:00Z", end: "2026-12-26T00:00:00Z", days: 7 },
      live_listings: 120,
      new_listings: 18,
      deals_agreed: 9,
      deals_completed: 6,
      gmv_kes: 245000,
      avg_deal_kes: 27222.22,
      disputes_opened: 1,
      active_stores: 34,
      generated_at: "2026-12-26T00:00:00Z",
    };
    state.upstreamResponse = new Response(JSON.stringify(payload), { status: 200 });
    const res = await GET(req("/api/broka/admin/intelligence/market/overview?window_days=7"), ctx("admin", "intelligence", "market", "overview"));
    expect(res.status).toBe(200);
    expect(state.lastPath).toBe("/admin/intelligence/market/overview?window_days=7");
    expect((await res.json()).avg_deal_kes).toBe(27222.22);
  });
});
