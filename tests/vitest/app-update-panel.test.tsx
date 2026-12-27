// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppUpdatePanel } from "@/components/notifications/app-update-panel";
import { NotificationsWorkspace } from "@/components/notifications/notifications-workspace";
import { appUpdateConfig, appUpdateHistory, appUpdateNotify, appUpdatePreview } from "./fixtures/app-updates";
import { config as notificationConfig } from "./fixtures/notifications";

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
    ({ url, method }) => (url === "/api/broka/admin/app-updates/config" && method === "GET" ? { body: appUpdateConfig } : undefined),
    ({ url, method }) => (url.startsWith("/api/broka/admin/app-updates?") && method === "GET" ? { body: appUpdateHistory() } : undefined),
    ({ url }) => (url === "/api/broka/admin/app-updates/preview" ? { body: appUpdatePreview() } : undefined),
    ({ url }) => (url === "/api/broka/admin/app-updates/notify" ? { status: 202, body: appUpdateNotify() } : undefined),
    ({ url }) => (url === "/api/broka/admin/auth/reauth" ? { body: { ok: true } } : undefined),
    ({ url }) => (url === "/api/broka/admin/notifications/config" ? { body: notificationConfig } : undefined),
    ({ url }) => (url === "/api/broka/admin/notifications/senders" ? { body: { items: [], domains_checked: true } } : undefined),
    ({ url, method }) => (url.startsWith("/api/broka/admin/notifications?") && method === "GET" ? { body: { items: [], total: 0, limit: 1, offset: 0 } } : undefined),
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

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><AppUpdatePanel /></QueryClientProvider>);
}

const callsTo = (path: string, method = "POST") => calls.filter((call) => call.url === path && call.method === method);
const sendButton = () => screen.getByRole("button", { name: /review and send/i });

async function fillMessage(message = "Faster calls are here.") {
  fireEvent.change(screen.getByLabelText("Update message"), { target: { value: message } });
  await waitFor(() => expect(sendButton()).toBeEnabled());
}

async function confirmTyped(count: string) {
  fireEvent.click(sendButton());
  const dialog = await screen.findByRole("dialog", { name: "Send this app update?" });
  const confirm = within(dialog).getByRole("button", { name: "Send app update" });
  expect(confirm).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText("Number of people"), { target: { value: count } });
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
}

describe("App update panel", () => {
  it("counts both channels, previews the message with the default link and sends after typed confirmation", async () => {
    renderPanel();

    expect(await screen.findByText("1,234")).toBeInTheDocument();
    expect(screen.getByText("1,100")).toBeInTheDocument();
    expect(callsTo("/api/broka/admin/app-updates/preview")[0].body).toEqual({ channels: ["in_app", "sms"] });

    await fillMessage();
    // The summary prices the text: 1 part × 1,100 phones × KES 0.29.
    expect(screen.getByText(/1 part · about KES 319/)).toBeInTheDocument();
    expect(screen.getAllByText(/Download: https:\/\/broka\.co\.ke\/download/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("BROKA app update")).toBeInTheDocument();

    await confirmTyped("1,100");

    await waitFor(() => expect(callsTo("/api/broka/admin/app-updates/notify")).toHaveLength(1));
    const sent = callsTo("/api/broka/admin/app-updates/notify")[0];
    expect(sent.body).toEqual({ message: "Faster calls are here.", channels: ["in_app", "sms"], include_download_link: true });
    expect(sent.headers.get("X-Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/);

    const result = await screen.findByRole("status", { name: "App update sent" });
    expect(within(result).getByText(/announcement is live and the texts are queued/i)).toBeInTheDocument();
    expect(within(result).getByText(/Queued to 1,100 recipients/)).toBeInTheDocument();
    expect(within(result).getByText(/BROKA 2\.4\.0\. Download link: https:\/\/broka\.co\.ke\/download/)).toBeInTheDocument();
  });

  it("omits the link and title when switched off and sends in-app only", async () => {
    route(({ url }) => (url === "/api/broka/admin/app-updates/notify" ? {
      status: 202,
      body: appUpdateNotify({
        download_link: null, channels: ["in_app"], sms: null,
        in_app: {
          published: true, communication_id: "comm-1", title: "New build",
          body: "Faster calls are here.", deep_link: null, status: "publishing", audience: 1234, published_at: null,
        },
      }),
    } : undefined));
    renderPanel();
    await screen.findByText("1,234");

    fireEvent.click(screen.getByRole("checkbox", { name: /^SMS/ }));
    await waitFor(() => expect(callsTo("/api/broka/admin/app-updates/preview").at(-1)?.body).toEqual({ channels: ["in_app"] }));

    fireEvent.click(screen.getByRole("checkbox", { name: /include the download link/i }));
    expect(screen.queryByRole("textbox", { name: "Download link" })).toBeNull();
    fireEvent.change(screen.getByLabelText("In-app title"), { target: { value: "New build" } });
    await fillMessage();

    await confirmTyped("1,234");
    await waitFor(() => expect(callsTo("/api/broka/admin/app-updates/notify")).toHaveLength(1));
    expect(callsTo("/api/broka/admin/app-updates/notify")[0].body).toEqual({
      title: "New build", message: "Faster calls are here.", channels: ["in_app"], include_download_link: false,
    });

    const result = await screen.findByRole("status", { name: "App update sent" });
    expect(within(result).getByText(/announcement is live/i)).toBeInTheDocument();
    expect(within(result).getByText(/No download link was included/)).toBeInTheDocument();
  });

  it("refuses a foreign download link before sending", async () => {
    renderPanel();
    await screen.findByText("1,234");
    await fillMessage();

    fireEvent.change(screen.getByRole("textbox", { name: "Download link" }), { target: { value: "https://evil.example/download" } });
    expect(screen.getByRole("alert")).toHaveTextContent("The download link must be an https://broka.co.ke address");
    expect(sendButton()).toBeDisabled();
    expect(callsTo("/api/broka/admin/app-updates/notify")).toHaveLength(0);
  });

  it("shows the approval-pending result and lets the administrator send another", async () => {
    route(({ url }) => (url === "/api/broka/admin/app-updates/notify" ? {
      status: 202,
      body: appUpdateNotify({
        sms: {
          status: "pending_approval", broadcast_id: null, approval_id: "apr-1", approval_required: true,
          recipients: 1_500, sms_segments: null, estimated_cost: null,
          message: "Faster calls are here.\nDownload: https://broka.co.ke/download",
        },
      }),
    } : undefined));
    renderPanel();
    await screen.findByText("1,234");
    await fillMessage();
    await confirmTyped("1,100");

    const result = await screen.findByRole("status", { name: "App update sent" });
    expect(within(result).getByText("Waiting for a second administrator")).toBeInTheDocument();
    expect(within(result).getByText(/Approval apr-1/)).toBeInTheDocument();

    fireEvent.click(within(result).getByRole("button", { name: "Send another update" }));
    expect(screen.getByLabelText("Update message")).toHaveValue("");
    expect(screen.queryByRole("status", { name: "App update sent" })).toBeNull();
  });

  it("asks for step-up reauthentication and replays the same request once", async () => {
    let attempts = 0;
    route(({ url }) => {
      if (url !== "/api/broka/admin/app-updates/notify") return undefined;
      attempts += 1;
      return attempts === 1
        ? { status: 403, body: { code: "REAUTH_REQUIRED", message: "This sensitive action requires recent reauthentication (password and verification code)." } }
        : { status: 202, body: appUpdateNotify() };
    });
    renderPanel();
    await screen.findByText("1,234");
    await fillMessage();
    await confirmTyped("1,100");

    const dialog = await screen.findByRole("dialog", { name: "Confirm it is you" });
    expect(screen.queryByRole("dialog", { name: "Send this app update?" })).toBeNull();
    fireEvent.change(within(dialog).getByLabelText("Password"), { target: { value: "secret-pass" } });
    fireEvent.change(within(dialog).getByLabelText("Verification code"), { target: { value: "123456" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm and continue" }));

    await waitFor(() => expect(callsTo("/api/broka/admin/app-updates/notify")).toHaveLength(2));
    expect(callsTo("/api/broka/admin/auth/reauth")).toHaveLength(1);
    const [first, second] = callsTo("/api/broka/admin/app-updates/notify");
    expect(first.headers.get("X-Idempotency-Key")).toBe(second.headers.get("X-Idempotency-Key"));
    expect(await screen.findByRole("status", { name: "App update sent" })).toBeInTheDocument();
  });

  it("lists the history with what became of each channel", async () => {
    renderPanel();
    const history = await screen.findByRole("region", { name: /app update history/i });
    expect(await within(history).findByText("BROKA 2.4.0")).toBeInTheDocument();
    expect(within(history).getByText("Faster calls are here.")).toBeInTheDocument();
    expect(within(history).getByText("Sent")).toBeInTheDocument();
    expect(within(history).getByText("https://broka.co.ke/download")).toBeInTheDocument();
    expect(within(history).getByText(/1,234 in-app · 1,100 by SMS/)).toBeInTheDocument();
  });

  it("says the backend needs an upgrade when the config endpoint is missing", async () => {
    route(({ url }) => (url === "/api/broka/admin/app-updates/config" ? { status: 404, body: { message: "Not found" } } : undefined));
    renderPanel();
    expect(await screen.findByText(/needs the upgraded BROKA API \(GET \/admin\/app-updates\/config\)/)).toBeInTheDocument();
  });

  it("is reachable as a tab in the Notifications workspace", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><NotificationsWorkspace initialTab="app-update" /></QueryClientProvider>);
    const tab = await screen.findByRole("tab", { name: /app update/i });
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByLabelText("Update message")).toBeInTheDocument();
    expect(callsTo("/api/broka/admin/app-updates/config", "GET")).toHaveLength(1);
  });
});
