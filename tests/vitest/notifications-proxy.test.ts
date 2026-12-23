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

import { GET, PATCH, POST } from "@/app/api/broka/[...path]/route";
import { broadcast, config, defaultSender, marketingSender, preview } from "./fixtures/notifications";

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

describe("notification proxy contracts", () => {
  it("forwards a validated SMS broadcast with its session and idempotency key", async () => {
    backend(202, broadcast());
    const body = { message: "Hello {first_name}", audience: { kind: "all" }, purpose: "announcement" };
    const response = await POST(request(["admin", "notifications", "sms"], body), context("admin", "notifications", "sms"));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual(broadcast());
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]).toMatchObject({ path: "/admin/notifications/sms", method: "POST", token: "access-token" });
    expect(new Headers(state.calls[0].headers).get("X-Idempotency-Key")).toBe(KEY);
    expect(JSON.parse(String(state.calls[0].body))).toEqual(body);
  });

  it("refuses account ids, missing keys and unknown placeholders before the backend", async () => {
    const withIds = await POST(request(["admin", "notifications", "sms"], {
      message: "Hello", purpose: "announcement", audience: { kind: "selected", user_ids: ["not-allowed"] },
    }), context("admin", "notifications", "sms"));
    expect(withIds.status).toBe(422);
    const missingKey = await POST(request(["admin", "notifications", "sms"], {
      message: "Hello", purpose: "announcement", audience: { kind: "all" },
    }, { key: null }), context("admin", "notifications", "sms"));
    expect(missingKey.status).toBe(400);
    const placeholder = await POST(request(["admin", "notifications", "sms"], {
      message: "Hi {name}", purpose: "announcement", audience: { kind: "all" },
    }), context("admin", "notifications", "sms"));
    expect(placeholder.status).toBe(422);
    expect(state.calls).toHaveLength(0);
  });

  it("relays the backend's own words for a coded refusal, 5xx included", async () => {
    backend(503, { detail: "Set PUBLIC_API_BASE_URL so every email can carry an unsubscribe link" },
      { "x-error-code": "unsubscribe_not_configured" });
    const response = await POST(request(["admin", "notifications", "email"], {
      subject: "Hello", message: "A message", purpose: "announcement", audience: { kind: "all" },
    }), context("admin", "notifications", "email"));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      code: "unsubscribe_not_configured", message: expect.stringContaining("PUBLIC_API_BASE_URL"),
    });
  });

  it("keeps an uncoded 5xx body to itself", async () => {
    backend(500, { detail: "Traceback (most recent call last): ..." });
    const response = await POST(request(["admin", "notifications", "preview"], {
      channel: "sms", purpose: "announcement", audience: { kind: "all" },
    }, { key: null }), context("admin", "notifications", "preview"));
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("Traceback");
  });

  it("shows FastAPI's first validation message, never the rejected input", async () => {
    backend(422, { detail: [{ type: "value_error", loc: ["body", "subject"], msg: "Value error, The subject must be a single line", input: "secret subject" }] });
    const response = await POST(request(["admin", "notifications", "email"], {
      subject: "Hello", message: "A message", purpose: "announcement", audience: { kind: "all" },
    }), context("admin", "notifications", "email"));
    const body = await response.json();
    expect(body.message).toBe("The subject must be a single line");
    expect(JSON.stringify(body)).not.toContain("secret subject");
  });

  it("allows previews, lookups, tests and cancellation through strict contracts", async () => {
    backend(200, preview());
    const previewed = await POST(request(["admin", "notifications", "preview"], {
      channel: "email", purpose: "marketing", audience: { kind: "selected", contacts: ["jane@example.com"] },
    }, { key: null }), context("admin", "notifications", "preview"));
    expect(previewed.status).toBe(200);

    backend(200, { items: [], unmatched: ["+254799999999"], invalid: [] });
    const looked = await POST(request(["admin", "notifications", "recipients", "lookup"], {
      channel: "sms", purpose: "announcement", contacts: ["0799999999"],
    }, { key: null }), context("admin", "notifications", "recipients", "lookup"));
    expect(looked.status).toBe(200);

    backend(200, { ok: true, channel: "sms", to: "+254711111111", provider: "texin", simulated: false, failure: null });
    const tested = await POST(request(["admin", "notifications", "test"], {
      channel: "sms", purpose: "marketing", message: "Hi {first_name}",
    }, { key: null }), context("admin", "notifications", "test"));
    expect(tested.status).toBe(200);

    backend(200, broadcast({ status: "cancelled" }));
    const id = broadcast().id;
    const cancelled = await POST(request(["admin", "notifications", id, "cancel"], undefined, { key: null, method: "POST" }),
      context("admin", "notifications", id, "cancel"));
    expect(cancelled.status).toBe(200);
    expect(state.calls.map((call) => call.path)).toEqual([
      "/admin/notifications/preview", "/admin/notifications/recipients/lookup", "/admin/notifications/test",
      `/admin/notifications/${id}/cancel`,
    ]);
  });

  it("verifies, renames and removes senders", async () => {
    backend(200, { ok: true, email: "marketing@example.com", expires_in_seconds: 300, debug_code: "123456" });
    const requested = await POST(request(["admin", "notifications", "senders", "request"], {
      email: "marketing@example.com", display_name: "BROKA Marketing",
    }, { key: null }), context("admin", "notifications", "senders", "request"));
    expect(requested.status).toBe(200);

    backend(200, marketingSender);
    const verified = await POST(request(["admin", "notifications", "senders", "verify"], {
      email: "marketing@example.com", code: "123456",
    }, { key: null }), context("admin", "notifications", "senders", "verify"));
    expect(verified.status).toBe(200);
    expect(await verified.json()).toMatchObject({ email: "marketing@example.com", domain_status: "not_found" });

    backend(200, { ...marketingSender, display_name: null, from_header: "marketing@example.com" });
    const renamed = await PATCH(request(["admin", "notifications", "senders", marketingSender.id], { display_name: null }, { key: null, method: "PATCH" }),
      context("admin", "notifications", "senders", marketingSender.id));
    expect(renamed.status).toBe(200);

    backend(200, { ok: true, id: marketingSender.id });
    const removed = await POST(request(["admin", "notifications", "senders", marketingSender.id, "remove"], undefined, { key: null, method: "POST" }),
      context("admin", "notifications", "senders", marketingSender.id, "remove"));
    expect(removed.status).toBe(200);
  });

  it("serves the config, senders, history, a broadcast and its recipients as registered reads", async () => {
    backend(200, config);
    expect((await GET(request(["admin", "notifications", "config"]), context("admin", "notifications", "config"))).status).toBe(200);
    backend(200, { items: [defaultSender, marketingSender], domains_checked: true });
    expect((await GET(request(["admin", "notifications", "senders"]), context("admin", "notifications", "senders"))).status).toBe(200);
    backend(200, { items: [broadcast()], total: 1, limit: 20, offset: 0 });
    expect((await GET(request(["admin", "notifications"], undefined, { search: "?limit=20&offset=0&state=active" }), context("admin", "notifications"))).status).toBe(200);
    const id = broadcast().id;
    backend(200, broadcast());
    expect((await GET(request(["admin", "notifications", id]), context("admin", "notifications", id))).status).toBe(200);
    backend(200, { items: [], total: 0, limit: 25, offset: 0 });
    expect((await GET(request(["admin", "notifications", id, "recipients"], undefined, { search: "?state=failed" }), context("admin", "notifications", id, "recipients"))).status).toBe(200);
    expect(state.calls.map((call) => call.path)).toEqual([
      "/admin/notifications/config", "/admin/notifications/senders", "/admin/notifications?limit=20&offset=0&state=active",
      `/admin/notifications/${id}`, `/admin/notifications/${id}/recipients?state=failed`,
    ]);
  });
});
