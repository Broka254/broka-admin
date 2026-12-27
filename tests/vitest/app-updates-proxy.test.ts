// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  accessToken: "access-token" as string | undefined,
  upstreamResponse: null as Response | null,
  calls: [] as Array<{ path: string; method?: string; headers?: HeadersInit; body?: BodyInit | null; token?: string }>,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => name === "broka_admin_access" && state.accessToken
      ? { value: state.accessToken }
      : undefined,
  }),
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    upstreamFetch: vi.fn(async (path: string, init: RequestInit = {}, token?: string) => {
      state.calls.push({ path, method: init.method, headers: init.headers, body: init.body, token });
      return state.upstreamResponse ?? new Response("{}", { status: 200 });
    }),
    refreshAccessToken: vi.fn(),
  };
});

import { GET, POST } from "@/app/api/broka/[...path]/route";
import { appUpdateConfig, appUpdateHistory, appUpdateNotify, appUpdatePreview } from "./fixtures/app-updates";

const KEY = "0123456789abcdef";

function context(...segments: string[]) {
  return { params: Promise.resolve({ path: segments }) };
}

function request(segments: string[], body?: unknown, options: { key?: string | null; method?: string; search?: string } = {}) {
  const headers: Record<string, string> = { origin: "http://localhost" };
  if (body !== undefined) headers["content-type"] = "application/json";
  const key = options.key === undefined ? KEY : options.key;
  if (key) headers["X-Idempotency-Key"] = key;
  return new Request(`http://localhost/api/broka/${segments.join("/")}${options.search ?? ""}`, {
    method: options.method ?? (body === undefined ? "GET" : "POST"),
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function backend(status: number, body: unknown, headers: Record<string, string> = {}) {
  state.upstreamResponse = new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json", ...headers },
  });
}

beforeEach(() => {
  state.accessToken = "access-token";
  state.calls = [];
  state.upstreamResponse = null;
});

const validBody = {
  version: "2.4.0",
  message: "Faster calls are here.",
  channels: ["in_app", "sms"],
  include_download_link: true,
};

describe("app update proxy contracts", () => {
  it("forwards a validated app update with its session and idempotency key", async () => {
    backend(202, appUpdateNotify());
    const response = await POST(request(["admin", "app-updates", "notify"], validBody), context("admin", "app-updates", "notify"));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual(appUpdateNotify());
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]).toMatchObject({ path: "/admin/app-updates/notify", method: "POST", token: "access-token" });
    expect(new Headers(state.calls[0].headers).get("X-Idempotency-Key")).toBe(KEY);
    expect(JSON.parse(String(state.calls[0].body))).toEqual(validBody);
  });

  it("refuses a missing key, duplicate channels, placeholders, foreign links and extra fields before the backend", async () => {
    const missingKey = await POST(request(["admin", "app-updates", "notify"], validBody, { key: null }),
      context("admin", "app-updates", "notify"));
    expect(missingKey.status).toBe(400);

    const duplicate = await POST(request(["admin", "app-updates", "notify"], { ...validBody, channels: ["sms", "sms"] }),
      context("admin", "app-updates", "notify"));
    expect(duplicate.status).toBe(422);

    const placeholder = await POST(request(["admin", "app-updates", "notify"], { ...validBody, message: "Hi {first_name}, update" }),
      context("admin", "app-updates", "notify"));
    expect(placeholder.status).toBe(422);

    const httpLink = await POST(request(["admin", "app-updates", "notify"], { ...validBody, download_link: "http://broka.co.ke/download" }),
      context("admin", "app-updates", "notify"));
    expect(httpLink.status).toBe(422);

    const foreignLink = await POST(request(["admin", "app-updates", "notify"], { ...validBody, download_link: "https://evil.example/download" }),
      context("admin", "app-updates", "notify"));
    expect(foreignLink.status).toBe(422);

    const extra = await POST(request(["admin", "app-updates", "notify"], { ...validBody, audience: { kind: "all" } }),
      context("admin", "app-updates", "notify"));
    expect(extra.status).toBe(422);

    expect(state.calls).toHaveLength(0);
  });

  it("allows a preview of the chosen channels without an idempotency key", async () => {
    backend(200, appUpdatePreview());
    const response = await POST(request(["admin", "app-updates", "preview"], { channels: ["in_app", "sms"] }, { key: null }),
      context("admin", "app-updates", "preview"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(appUpdatePreview());
    expect(state.calls[0]).toMatchObject({ path: "/admin/app-updates/preview", method: "POST" });

    const empty = await POST(request(["admin", "app-updates", "preview"], { channels: [] }, { key: null }),
      context("admin", "app-updates", "preview"));
    expect(empty.status).toBe(422);
    expect(state.calls).toHaveLength(1);
  });

  it("relays the backend's own words for coded refusals, reauthentication included", async () => {
    backend(422, { detail: "With the download link the SMS is 1,610 characters; the maximum is 1,600." },
      { "x-error-code": "sms_too_long" });
    const tooLong = await POST(request(["admin", "app-updates", "notify"], validBody), context("admin", "app-updates", "notify"));
    expect(tooLong.status).toBe(422);
    expect(await tooLong.json()).toMatchObject({
      code: "sms_too_long", message: expect.stringContaining("1,610 characters"),
    });

    backend(503, { detail: "SMS sending is not configured on this server" }, { "x-error-code": "sms_not_configured" });
    const notConfigured = await POST(request(["admin", "app-updates", "notify"], validBody), context("admin", "app-updates", "notify"));
    expect(notConfigured.status).toBe(503);
    expect(await notConfigured.json()).toMatchObject({
      code: "sms_not_configured", message: "SMS sending is not configured on this server",
    });

    backend(403, { detail: "This sensitive action requires recent reauthentication (password and verification code)." },
      { "x-error-code": "REAUTH_REQUIRED" });
    const reauth = await POST(request(["admin", "app-updates", "notify"], validBody), context("admin", "app-updates", "notify"));
    expect(reauth.status).toBe(403);
    expect(await reauth.json()).toMatchObject({ code: "REAUTH_REQUIRED" });
  });

  it("keeps an uncoded 5xx body to itself", async () => {
    backend(500, { detail: "Traceback (most recent call last): ..." });
    const response = await POST(request(["admin", "app-updates", "notify"], validBody), context("admin", "app-updates", "notify"));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("Traceback");
  });

  it("serves the config and history as registered reads and refuses a changed shape", async () => {
    backend(200, appUpdateConfig);
    const config = await GET(request(["admin", "app-updates", "config"]), context("admin", "app-updates", "config"));
    expect(config.status).toBe(200);
    expect(await config.json()).toEqual(appUpdateConfig);

    backend(200, appUpdateHistory());
    const history = await GET(request(["admin", "app-updates"], undefined, { search: "?limit=10&offset=0" }),
      context("admin", "app-updates"));
    expect(history.status).toBe(200);
    expect(await history.json()).toEqual(appUpdateHistory());

    expect(state.calls.map((call) => call.path)).toEqual([
      "/admin/app-updates/config", "/admin/app-updates?limit=10&offset=0",
    ]);

    backend(200, { ...appUpdateConfig, unexpected: true });
    const changed = await GET(request(["admin", "app-updates", "config"]), context("admin", "app-updates", "config"));
    expect(changed.status).toBe(502);
    expect(await changed.json()).toMatchObject({ code: "contract_validation_failed" });
  });
});
