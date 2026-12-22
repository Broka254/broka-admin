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

const KEY = "0123456789abcdef";
const broadcast = {
  id: "notification-1", channel: "sms", subject: null, body: "Hello", audience: { kind: "all" },
  sender_email: null, status: "queued", queue_complete: true, recipient_count: 1,
  created_at: null, updated_at: null, completed_at: null,
  delivery: { total: 1, pending: 1, sent: 0, failed: 0, by_status: { pending: 1 } },
};
const sender = {
  id: "default", email: "admin@broka.co.ke", from_header: "Broka Admin <admin@broka.co.ke>",
  reply_to: "admin@broka.co.ke", is_default: true, verified_at: null,
};

function context(...segments: string[]) {
  return { params: Promise.resolve({ path: segments }) };
}

function request(segments: string[], body?: unknown, options: { key?: string | null; method?: string } = {}) {
  const headers: Record<string, string> = { origin: "http://localhost" };
  if (body !== undefined) headers["content-type"] = "application/json";
  const key = options.key === undefined ? KEY : options.key;
  if (key) headers["X-Idempotency-Key"] = key;
  return new Request(`http://localhost/api/broka/${segments.join("/")}`, {
    method: options.method ?? (body === undefined ? "GET" : "POST"),
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function backend(status: number, body: unknown) {
  state.upstreamResponse = new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  state.accessToken = "access-token";
  state.calls = [];
  state.upstreamResponse = null;
});

describe("notification proxy contracts", () => {
  it("forwards a validated SMS broadcast with its session and idempotency key", async () => {
    backend(202, broadcast);
    const body = { message: "Hello", audience: { kind: "all" } };
    const response = await POST(request(["admin", "notifications", "sms"], body), context("admin", "notifications", "sms"));
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual(broadcast);
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0]).toMatchObject({ path: "/admin/notifications/sms", method: "POST", token: "access-token" });
    expect(new Headers(state.calls[0].headers).get("X-Idempotency-Key")).toBe(KEY);
    expect(JSON.parse(String(state.calls[0].body))).toEqual(body);
  });

  it("refuses user IDs, missing keys and invalid audiences before upstream", async () => {
    const withIds = await POST(request(["admin", "notifications", "sms"], {
      message: "Hello", audience: { kind: "selected", user_id: "not-allowed" },
    }), context("admin", "notifications", "sms"));
    expect(withIds.status).toBe(422);
    const missingKey = await POST(request(["admin", "notifications", "sms"], {
      message: "Hello", audience: { kind: "all" },
    }, { key: null }), context("admin", "notifications", "sms"));
    expect(missingKey.status).toBe(400);
    expect(state.calls).toHaveLength(0);
  });

  it("allows an arbitrary verified sender domain in the email contract", async () => {
    backend(202, { ...broadcast, channel: "email", sender_email: "marketing@example.com" });
    const body = {
      subject: "Hello", message: "A message", sender: "marketing@example.com", audience: { kind: "all" },
    };
    const response = await POST(request(["admin", "notifications", "email"], body), context("admin", "notifications", "email"));
    expect(response.status).toBe(202);
    expect(state.calls[0]?.path).toBe("/admin/notifications/email");
  });

  it("validates sender OTP request and verification responses", async () => {
    backend(200, { ok: true, email: "marketing@example.com", expires_in_seconds: 300, debug_code: "123456" });
    const requested = await POST(request(["admin", "notifications", "senders", "request"], {
      email: "marketing@example.com",
    }), context("admin", "notifications", "senders", "request"));
    expect(requested.status).toBe(200);

    backend(200, { ...sender, id: "sender-1", email: "marketing@example.com", is_default: false });
    const verified = await POST(request(["admin", "notifications", "senders", "verify"], {
      email: "marketing@example.com", code: "123456",
    }), context("admin", "notifications", "senders", "verify"));
    expect(verified.status).toBe(200);
    expect(await verified.json()).toMatchObject({ email: "marketing@example.com" });
  });

  it("serves sender and broadcast reads through registered resources", async () => {
    backend(200, { items: [sender] });
    const senders = await GET(request(["admin", "notifications", "senders"]), context("admin", "notifications", "senders"));
    expect(senders.status).toBe(200);
    expect(state.calls[0]?.path).toBe("/admin/notifications/senders");

    backend(200, broadcast);
    const detail = await GET(request(["admin", "notifications", "notification-1"]), context("admin", "notifications", "notification-1"));
    expect(detail.status).toBe(200);
    expect(state.calls[1]?.path).toBe("/admin/notifications/notification-1");
  });
});
