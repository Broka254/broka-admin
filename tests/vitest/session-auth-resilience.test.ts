// @vitest-environment node

import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  cookies: {} as Record<string, string>,
  upstream: null as null | ((path: string, init: RequestInit, token?: string) => Promise<Response> | Response),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (state.cookies[name] ? { value: state.cookies[name] } : undefined),
  }),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    upstreamFetch: vi.fn(async (path: string, init: RequestInit = {}, token?: string) => {
      if (!state.upstream) throw new Error(`Unexpected upstream call: ${path}`);
      return state.upstream(path, init, token);
    }),
  };
});

import { middleware } from "@/middleware";
import { GET as authMe } from "@/app/api/auth/me/route";
import { GET as proxyGet } from "@/app/api/broka/[...path]/route";
import { BrokaApiError } from "@/lib/api/client";
import { isAccessTokenExpiring } from "@/lib/auth/session-tokens";

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function mePayload(isAdmin = true) {
  return {
    id: "admin-1",
    name: "Admin",
    email: null,
    phone: "0700000000",
    is_admin: isAdmin,
    account_type: "admin",
    is_verified: true,
    trust_score: 100,
    trust_band: "high",
    is_flagged: false,
    created_at: "2026-01-01T00:00:00Z",
  };
}

function navRequest(path = "/users", cookies = "broka_admin_access=expired-access; broka_admin_refresh=refresh-token") {
  return new NextRequest(`https://admin.example.com${path}`, {
    headers: cookies ? { cookie: cookies } : undefined,
  });
}

function proxyContext(...segments: string[]) {
  return { params: Promise.resolve({ path: segments }) };
}

function fakeJwt(expSecondsFromNow: number) {
  const body = Buffer.from(JSON.stringify({ sub: "admin-1", exp: Math.floor(Date.now() / 1000) + expSecondsFromNow }))
    .toString("base64url");
  return `eyJhbGciOiJIUzI1NiJ9.${body}.signature`;
}

beforeEach(() => {
  state.cookies = {};
  state.upstream = null;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("middleware session resilience", () => {
  it("returns a retryable 503 without redirecting or clearing cookies when /auth/me times out", async () => {
    const fetchMock = vi.fn(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await middleware(navRequest("/users"));
    expect(response.status).toBe(503);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await response.text()).toContain("Your session has not been ended");
  });

  it("keeps cookies and returns 503 (not login?reason=session) when token refresh fails with 503", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) return json({ detail: "Invalid or expired token" }, 401);
      if (url.endsWith("/auth/token/refresh")) return json({ detail: "Database pool timeout" }, 503);
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await middleware(navRequest("/users"));
    expect(response.status).toBe(503);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("set-cookie") ?? "").not.toContain("max-age=0");
  });

  it("keeps cookies and returns 503 when /auth/me fails with 503 after a successful refresh", async () => {
    let meCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth/token/refresh")) {
        return json({ access_token: "fresh-access-503", refresh_token: "fresh-refresh-503", token_type: "bearer" });
      }
      meCalls += 1;
      // First call uses expired cookie; post-refresh check fails transiently.
      return meCalls === 1
        ? json({ detail: "Invalid or expired token" }, 401)
        : json({ detail: "Service unavailable" }, 503);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await middleware(navRequest("/users"));
    expect(response.status).toBe(503);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("set-cookie") ?? "").not.toContain("max-age=0");
  });

  it("still ends the session and clears cookies when the refresh token itself is refused", async () => {
    vi.stubEnv("BROKA_COOKIE_SECURE", "true");
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth/me")) return json({ detail: "Invalid or expired token" }, 401);
      return json({ detail: "Refresh token has been revoked" }, 401);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await middleware(navRequest("/users"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toContain("/login?reason=session");
    const cookies = response.headers.getSetCookie().join("\n").toLowerCase();
    expect(cookies).toContain("broka_admin_access=;");
    expect(cookies).toContain("broka_admin_refresh=;");
    expect(cookies).toContain("max-age=0");
    expect(cookies).toContain("samesite=none");
    expect(cookies).toContain("secure");
  });

  it("renews an expired access token, forwards cookies to the layout, and shares concurrent refreshes", async () => {
    let releaseRefresh: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { releaseRefresh = resolve; });
    let refreshCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/auth/token/refresh")) {
        refreshCalls += 1;
        expect(String(init?.body)).toContain("refresh-shared-coalesce");
        await gate;
        return json({ access_token: "coalesced-access", refresh_token: "coalesced-refresh", token_type: "bearer" });
      }
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
      if (auth === "Bearer coalesced-access") return json(mePayload(true));
      return json({ detail: "Invalid or expired token" }, 401);
    });
    vi.stubGlobal("fetch", fetchMock);

    const cookies = "broka_admin_access=expired-access; broka_admin_refresh=refresh-shared-coalesce";
    const pending = Promise.all([
      middleware(navRequest("/users", cookies)),
      middleware(navRequest("/users?type=admin", cookies)),
      middleware(navRequest("/users", cookies)),
    ]);
    releaseRefresh();
    const responses = await pending;

    expect(refreshCalls).toBe(1);
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("x-middleware-request-cookie")).toContain("broka_admin_access=coalesced-access");
      expect(response.headers.get("x-middleware-request-cookie")).toContain("broka_admin_refresh=coalesced-refresh");
      expect(response.headers.getSetCookie().join("\n")).toContain("broka_admin_refresh=coalesced-refresh");
    }
  });
});

describe("/api/auth/me session authority", () => {
  it("returns 503 without clearing cookies when refresh fails temporarily", async () => {
    state.cookies = { broka_admin_access: "expired-at", broka_admin_refresh: "rt-api-me-503" };
    state.upstream = (path) => {
      if (path === "/auth/me") return json({ detail: "Invalid or expired token" }, 401);
      if (path === "/auth/token/refresh") return json({ detail: "Service unavailable" }, 503);
      throw new Error(path);
    };
    const response = await authMe();
    expect(response.status).toBe(503);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("does not treat a transient /auth/me 5xx as an expired token or trigger refresh", async () => {
    state.cookies = { broka_admin_access: "valid-at-but-slow", broka_admin_refresh: "rt-api-me-me503" };
    const paths: string[] = [];
    state.upstream = (path) => {
      paths.push(path);
      return json({ detail: "DB busy" }, 503);
    };
    const response = await authMe();
    expect(response.status).toBe(503);
    expect(paths).toEqual(["/auth/me"]);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("clears cookies with their own attributes only when the refresh token is refused", async () => {
    vi.stubEnv("BROKA_COOKIE_SECURE", "true");
    state.cookies = { broka_admin_access: "expired-at-2", broka_admin_refresh: "rt-api-me-rejected" };
    state.upstream = (path) => {
      if (path === "/auth/me") return json({ detail: "Invalid or expired token" }, 401);
      if (path === "/auth/token/refresh") return json({ detail: "Refresh token expired" }, 401);
      throw new Error(path);
    };
    const response = await authMe();
    expect(response.status).toBe(401);
    const cookies = response.headers.getSetCookie().join("\n").toLowerCase();
    expect(cookies).toContain("broka_admin_refresh=;");
    expect(cookies).toContain("max-age=0");
    expect(cookies).toContain("samesite=none");
  });

  it("renews an expired access token and sets refreshed cookies on 200", async () => {
    state.cookies = { broka_admin_access: "expired-at-3", broka_admin_refresh: "rt-api-me-ok" };
    // First /auth/me rejects old token; second /auth/me (inside refresh flow) accepts new one.
    let meCalls = 0;
    state.upstream = (path, _init, token) => {
      if (path === "/auth/token/refresh") {
        return json({ access_token: "brand-new-access-me", token_type: "bearer" });
      }
      meCalls += 1;
      return token === "brand-new-access-me" ? json(mePayload(true)) : json({ detail: "expired" }, 401);
    };
    const response = await authMe();
    expect(response.status).toBe(200);
    expect(meCalls).toBe(2);
    expect(await response.json()).toEqual({ admin: { name: "Admin", role: "Administrator" } });
    const cookies = response.headers.getSetCookie().join("\n");
    expect(cookies).toContain("broka_admin_access=brand-new-access-me");
  });
});

describe("/admin/users proxy and token freshness", () => {
  it("returns a retryable 503 (never a bare 401) when the access cookie is gone and refresh hits a network error", async () => {
    state.cookies = { broka_admin_refresh: "rt-proxy-users-network" };
    state.upstream = (path) => {
      if (path === "/auth/token/refresh") {
        return Promise.reject(new BrokaApiError("The BROKA API could not be reached. Please retry shortly.", undefined, "network"));
      }
      throw new Error(`Unexpected call ${path}`);
    };
    const response = await proxyGet(
      new Request("https://admin.example.com/api/broka/admin/users?limit=50&offset=0"),
      proxyContext("admin", "users"),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await response.json()).toMatchObject({ code: "backend_unavailable" });
  });

  it("proactively refreshes an expired 15-minute JWT and serves /admin/users without an upstream 401", async () => {
    const expiredJwt = fakeJwt(-60);
    expect(isAccessTokenExpiring(expiredJwt)).toBe(true);
    expect(isAccessTokenExpiring("opaque-token")).toBe(false);

    state.cookies = { broka_admin_access: expiredJwt, broka_admin_refresh: "rt-proxy-users-proactive" };
    const seenTokens: Array<string | undefined> = [];
    state.upstream = (path, _init, token) => {
      if (path === "/auth/token/refresh") {
        return json({ access_token: "proactive-fresh-access", token_type: "bearer" });
      }
      seenTokens.push(token);
      return json([
        {
          id: "u1",
          name: "Alice",
          email: null,
          phone: "0712000000",
          is_admin: false,
          is_verified: true,
          trust_score: 80,
          trust_band: "medium",
          is_flagged: false,
          completed_deals: 1,
          rating: null,
          created_at: "2026-01-01T00:00:00Z",
        },
      ], 200, { "x-total-count": "1" });
    };

    const response = await proxyGet(
      new Request("https://admin.example.com/api/broka/admin/users?limit=50&offset=0"),
      proxyContext("admin", "users"),
    );
    expect(response.status).toBe(200);
    expect(seenTokens).toEqual(["proactive-fresh-access"]);
    expect(response.headers.get("x-total-count")).toBe("1");
    expect(response.headers.getSetCookie().join("\n")).toContain("broka_admin_access=proactive-fresh-access");
  });
});
