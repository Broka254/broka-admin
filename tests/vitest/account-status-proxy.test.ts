// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// POST /api/broka/users/{id}/status/{change}: restrict, suspend, reinstate.

const state = vi.hoisted(() => ({
  cookies: {} as Record<string, string>,
  calls: [] as Array<{ path: string; token?: string }>,
  respond: (() => new Response("{}", { status: 200 })) as (path: string, token?: string) => Response,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (state.cookies[name] ? { value: state.cookies[name] } : undefined) }),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    upstreamFetch: vi.fn(async (path: string, ...rest: [RequestInit?, string?]) => {
      const token = rest[1];
      state.calls.push({ path, token });
      return state.respond(path, token);
    }),
  };
});

import { POST } from "@/app/api/broka/users/[userId]/status/[change]/route";

const accountState = {
  user_id: "user-1", status: "suspended", suspended_until: null, status_reason: "Scam reports",
  status_changed_at: "2026-12-22T10:00:00Z", status_changed_by: "admin-1", status_version: 3,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function suspend() {
  return POST(
    new Request("http://localhost/api/broka/users/user-1/status/suspend", {
      method: "POST",
      headers: { origin: "http://localhost", "content-type": "application/json" },
      body: JSON.stringify({ reason: "Scam reports", expected_version: 2, duration: "7d" }),
    }),
    { params: Promise.resolve({ userId: "user-1", change: "suspend" }) },
  );
}

beforeEach(() => {
  state.cookies = { broka_admin_access: "expired-access", broka_admin_refresh: "refresh-1" };
  state.calls = [];
});

describe("account status changes", () => {
  it("renews an expired access token, applies the change and keeps the renewed session", async () => {
    state.respond = (path, token) => {
      if (path === "/auth/token/refresh") return json({ access_token: "fresh-access", refresh_token: "refresh-2", token_type: "bearer" });
      if (token === "expired-access") return json({ detail: "Token expired" }, 401);
      return json(accountState);
    };
    const response = await suspend();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "suspended", status_version: 3 });
    expect(state.calls.map((call) => [call.path, call.token])).toEqual([
      ["/admin/users/user-1/suspend", "expired-access"],
      ["/auth/token/refresh", undefined],
      ["/admin/users/user-1/suspend", "fresh-access"],
    ]);
    const cookies = response.headers.getSetCookie().join("\n");
    expect(cookies).toContain("broka_admin_access=fresh-access");
    expect(cookies).toContain("broka_admin_refresh=refresh-2");
  });

  it("signs out only when the renewal itself is refused", async () => {
    state.respond = (path) => (path === "/auth/token/refresh" ? json({ detail: "revoked" }, 401) : json({ detail: "Token expired" }, 401));
    const response = await suspend();
    expect(response.status).toBe(401);
    expect(response.headers.getSetCookie().join("\n")).toMatch(/broka_admin_access=;/);
  });

  it("relays a version conflict without touching the session", async () => {
    state.cookies = { broka_admin_access: "valid-access", broka_admin_refresh: "refresh-1" };
    state.respond = () => json({ detail: "The account changed since you opened it" }, 409);
    const response = await suspend();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "conflict", message: "The account changed since you opened it" });
    expect(response.headers.getSetCookie()).toEqual([]);
  });
});
