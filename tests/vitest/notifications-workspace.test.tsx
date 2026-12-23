// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationsWorkspace } from "@/components/notifications/notifications-workspace";
import { broadcast, config, defaultSender, marketingSender, preview, recipient } from "./fixtures/notifications";

type Call = { url: string; method: string; body: unknown; headers: Headers };
type Handler = (call: Call) => { status?: number; body: unknown } | undefined;

let calls: Call[] = [];
let handlers: Handler[] = [];

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function route(handler: Handler) {
  handlers.unshift(handler);
}

function defaults(): Handler[] {
  return [
    ({ url }) => (url.startsWith("/api/broka/admin/notifications/config") ? { body: config } : undefined),
    ({ url }) => (url.startsWith("/api/broka/admin/notifications/senders") ? { body: { items: [defaultSender, marketingSender], domains_checked: true } } : undefined),
    ({ url, method }) => (url.startsWith("/api/broka/admin/notifications?") && method === "GET" ? { body: { items: [], total: 0, limit: 20, offset: 0 } } : undefined),
    ({ url }) => (url === "/api/broka/admin/notifications/preview" ? { body: preview() } : undefined),
    ({ url }) => (url === "/api/broka/admin/notifications/recipients/lookup" ? { body: { items: [], unmatched: [], invalid: [] } } : undefined),
  ];
}

beforeEach(() => {
  calls = [];
  handlers = defaults();
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    const call: Call = {
      url, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined,
      headers: new Headers(init.headers),
    };
    calls.push(call);
    for (const handler of handlers) {
      const answer = handler(call);
      if (answer) return json(answer.status ?? 200, answer.body);
    }
    return json(404, { message: `no route for ${call.method} ${url}` });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderWorkspace() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><NotificationsWorkspace /></QueryClientProvider>);
}

const callsTo = (path: string, method = "POST") => calls.filter((call) => call.url === path && call.method === method);
// The summary's button; phones also get a copy in a bar at the bottom.
const summary = () => screen.getByRole("complementary", { name: "Before you send" });
const sendButton = () => within(summary()).getByRole("button", { name: /review and (send|schedule)/i });

describe("Notifications workspace", () => {
  it("counts the audience by itself, shows cost and time, and sends only after a typed confirmation", async () => {
    route(({ url }) => (url === "/api/broka/admin/notifications/sms" ? { status: 202, body: broadcast() } : undefined));
    route(({ url, method }) => (url.startsWith(`/api/broka/admin/notifications/${broadcast().id}`) && method === "GET" ? { body: broadcast() } : undefined));
    renderWorkspace();

    const panel = await screen.findByRole("complementary", { name: "Before you send" });
    expect(await within(panel).findByText("1,234")).toBeInTheDocument();
    expect(within(panel).getByText("about KES 357.86")).toBeInTheDocument();
    expect(within(panel).getByText("about 5 minutes")).toBeInTheDocument();
    expect(callsTo("/api/broka/admin/notifications/preview")[0].body).toEqual({
      channel: "sms", purpose: "announcement", audience: { kind: "all" },
    });

    const send = sendButton();
    expect(send).toBeDisabled();
    fireEvent.change(screen.getByLabelText("SMS message"), { target: { value: "Hi {first_name}, BROKA now has stores." } });
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);

    const dialog = await screen.findByRole("dialog", { name: /send this sms announcement now/i });
    const confirm = within(dialog).getByRole("button", { name: /send to 1,234 people/i });
    expect(confirm).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Number of people"), { target: { value: "1,234" } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() => expect(callsTo("/api/broka/admin/notifications/sms")).toHaveLength(1));
    const sent = callsTo("/api/broka/admin/notifications/sms")[0];
    expect(sent.body).toEqual({ message: "Hi {first_name}, BROKA now has stores.", audience: { kind: "all" }, purpose: "announcement" });
    expect(sent.headers.get("X-Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);
    expect(await screen.findByRole("region", { name: "Broadcast progress" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /stop sending/i })).toBeInTheDocument();
  });

  it("explains a promotion's consent rule and shows the opt-out line the text ends with", async () => {
    renderWorkspace();
    await within(await screen.findByRole("complementary", { name: "Before you send" })).findByText("1,234");
    fireEvent.click(screen.getByRole("radio", { name: /promotion/i }));
    expect(screen.getByText(/only people who turned on/i)).toBeInTheDocument();
    expect(screen.queryByText(/urgent: send even/i)).toBeNull();
    fireEvent.change(screen.getByLabelText("SMS message"), { target: { value: "10% off 🎉" } });
    expect(screen.getByText(/cannot carry 🎉/)).toBeInTheDocument();
    expect(screen.getByText(/10% off\s+Stop offers: broka\.co\.ke/)).toBeInTheDocument();
    await waitFor(() => expect(callsTo("/api/broka/admin/notifications/preview").at(-1)?.body).toMatchObject({ purpose: "marketing" }));
  });

  it("picks people found by name and counts exactly them", async () => {
    route(({ url, body }) => (url === "/api/broka/admin/notifications/recipients/lookup" && (body as { query?: string }).query
      ? { body: { items: [recipient(), recipient({ key: "+254700000002", name: "Alice Unverified", phone: "+254700000002", reachable: false, reason: "phone_unverified" })], unmatched: [], invalid: [] } }
      : undefined));
    renderWorkspace();
    await within(await screen.findByRole("complementary", { name: "Before you send" })).findByText("1,234");
    fireEvent.click(screen.getByRole("radio", { name: /pick people/i }));
    expect(screen.getByText("Pick at least one person.")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/wanjiru/i), { target: { value: "alice" } });
    const results = await screen.findByRole("list", { name: "Search results" });
    expect(within(results).getByText("Number not verified")).toBeInTheDocument();
    fireEvent.click(within(results).getByRole("button", { name: "Pick Alice Wanjiru" }));
    const picked = screen.getByRole("list", { name: "Picked people" });
    expect(within(picked).getByText("Alice Wanjiru")).toBeInTheDocument();
    await waitFor(() => expect(callsTo("/api/broka/admin/notifications/preview").at(-1)?.body).toEqual({
      channel: "sms", purpose: "announcement", audience: { kind: "selected", contacts: ["+254700000001"] },
    }));
  });

  it("refuses to compose an email broadcast until unsubscribe links can be made", async () => {
    route(({ url }) => (url.startsWith("/api/broka/admin/notifications/config")
      ? { body: { ...config, email: { ...config.email, unsubscribe_ready: false } } } : undefined));
    renderWorkspace();
    await within(await screen.findByRole("complementary", { name: "Before you send" })).findByText("1,234");
    fireEvent.click(screen.getByRole("radio", { name: "Email" }));
    expect(await screen.findByText(/PUBLIC_API_BASE_URL is set/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "News" } });
    fireEvent.change(screen.getByLabelText("Email message"), { target: { value: "Hello" } });
    expect(sendButton()).toBeDisabled();
  });

  it("warns when the chosen sender's domain is not in Resend and previews the email with its footer", async () => {
    renderWorkspace();
    await within(await screen.findByRole("complementary", { name: "Before you send" })).findByText("1,234");
    fireEvent.click(screen.getByRole("radio", { name: "Email" }));
    fireEvent.change(await screen.findByRole("combobox", { name: "Sender" }), { target: { value: "marketing@example.com" } });
    expect(screen.getByText(/add and verify this exact domain with the email provider/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Hello {first_name}" } });
    fireEvent.change(screen.getByLabelText("Email message"), { target: { value: "Hi {first_name},\n\nNews." } });
    expect(screen.getByText("Hello Wanjiku")).toBeInTheDocument();
    expect(screen.getByText("Unsubscribe from BROKA announcements")).toBeInTheDocument();
  });

  it("keeps the same key when a send may have been queued, so a retry cannot queue it twice", async () => {
    let attempts = 0;
    route(({ url }) => {
      if (url !== "/api/broka/admin/notifications/sms") return undefined;
      attempts += 1;
      return attempts === 1 ? { status: 504, body: { message: "The BROKA API is temporarily unavailable." } } : { status: 202, body: broadcast() };
    });
    route(({ url, method }) => (url.startsWith(`/api/broka/admin/notifications/${broadcast().id}`) && method === "GET" ? { body: broadcast() } : undefined));
    route(({ url }) => (url === "/api/broka/admin/notifications/preview" ? { body: preview({ count: 12 }) } : undefined));
    renderWorkspace();
    await within(await screen.findByRole("complementary", { name: "Before you send" })).findByText("12");
    fireEvent.change(screen.getByLabelText("SMS message"), { target: { value: "Hello" } });
    await waitFor(() => expect(sendButton()).toBeEnabled());
    fireEvent.click(sendButton());
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /send to 12 people/i }));
    expect(await within(dialog).findByText(/may already be queued/i)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /send to 12 people/i }));
    await screen.findByRole("region", { name: "Broadcast progress" });
    const [first, second] = callsTo("/api/broka/admin/notifications/sms");
    expect(first.headers.get("X-Idempotency-Key")).toBe(second.headers.get("X-Idempotency-Key"));
  });

  it("adds a sender with a code and shows it with its domain status", async () => {
    route(({ url }) => (url === "/api/broka/admin/notifications/senders/request"
      ? { body: { ok: true, email: "news@example.com", expires_in_seconds: 300, debug_code: "424242" } } : undefined));
    route(({ url }) => (url === "/api/broka/admin/notifications/senders/verify"
      ? { body: { ...marketingSender, id: "9c1e2d3f-0000-4000-8000-000000000001", email: "news@example.com", display_name: "BROKA News", from_header: "BROKA News <news@example.com>", domain_status: "verified" } } : undefined));
    renderWorkspace();
    fireEvent.click(await screen.findByRole("tab", { name: /email senders/i }));
    expect(await screen.findByText("BROKA Marketing <marketing@example.com>")).toBeInTheDocument();
    expect(screen.getByText("Domain not set up")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("marketing@broka.co.ke"), { target: { value: "news@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("BROKA Marketing"), { target: { value: "BROKA News" } });
    fireEvent.click(screen.getByRole("button", { name: /email me a code/i }));
    expect(await screen.findByText(/the code is 424242/i)).toBeInTheDocument();
    expect(screen.getByText(/the code expires in [45]:[0-5][0-9]/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /send again in/i })).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText("6-digit code"), { target: { value: "424242" } });
    fireEvent.click(screen.getByRole("button", { name: /verify sender/i }));
    await waitFor(() => expect(callsTo("/api/broka/admin/notifications/senders/verify")[0]?.body).toEqual({
      email: "news@example.com", display_name: "BROKA News", code: "424242",
    }));
    expect(await screen.findByText(/BROKA News <news@example.com> is verified/)).toBeInTheDocument();
  });

  it("opens a broadcast from history and stops it", async () => {
    const item = broadcast({ status: "sending" });
    route(({ url, method }) => (url.startsWith("/api/broka/admin/notifications?") && method === "GET" ? { body: { items: [item], total: 1, limit: 20, offset: 0 } } : undefined));
    route(({ url, method }) => (url === `/api/broka/admin/notifications/${item.id}` && method === "GET" ? { body: item } : undefined));
    route(({ url }) => (url.startsWith(`/api/broka/admin/notifications/${item.id}/recipients`)
      ? { body: { items: [{ name: "Alice Wanjiru", contact: "+254700000001", status: "accepted", reason: null, attempts: 1, accepted_at: null, delivered_at: null, next_attempt_at: null, updated_at: null }], total: 1, limit: 25, offset: 0 } } : undefined));
    route(({ url }) => (url === `/api/broka/admin/notifications/${item.id}/cancel` ? { body: { ...item, status: "cancelled" } } : undefined));
    renderWorkspace();
    fireEvent.click(await screen.findByRole("tab", { name: /history/i }));
    fireEvent.click(await screen.findByRole("button", { name: /open sms: hello/i }));
    const drawer = await screen.findByRole("dialog");
    expect(await within(drawer).findByText("Alice Wanjiru")).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole("button", { name: /stop sending/i }));
    const confirm = await screen.findByRole("dialog", { name: /stop this broadcast/i });
    await act(async () => { fireEvent.click(within(confirm).getByRole("button", { name: /stop sending/i })); });
    await waitFor(() => expect(callsTo(`/api/broka/admin/notifications/${item.id}/cancel`)).toHaveLength(1));
  });
});
