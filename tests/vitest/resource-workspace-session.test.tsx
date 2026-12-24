import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ResourceWorkspace } from "@/components/dashboard/resource-workspace";

const nav = vi.hoisted(() => ({
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/users",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

const userRow = {
  id: "u-1",
  name: "Alice Wanjiku",
  email: "alice@example.com",
  phone: "0712345678",
  is_admin: false,
  is_verified: true,
  trust_score: 90,
  trust_band: "high",
  is_flagged: false,
  account_status: "active",
  completed_deals: 4,
  rating: 4.8,
  created_at: "2026-01-01T00:00:00Z",
};

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function renderUsersWorkspace() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ResourceWorkspace slug={["users"]} />
    </QueryClientProvider>,
  );
}

describe("ResourceWorkspace session recovery (All users)", () => {
  beforeEach(() => {
    nav.replace.mockReset();
  });

  it("renews via /api/auth/me and retries /admin/users on a transient 401 instead of logging out", async () => {
    let usersCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/auth/me")) {
        return jsonResponse({ admin: { name: "Admin", role: "Administrator" } }, 200);
      }
      if (url.startsWith("/api/broka/admin/users")) {
        usersCalls += 1;
        return usersCalls === 1
          ? jsonResponse({ code: "unauthorized", message: "Authentication required." }, 401)
          : jsonResponse([userRow], 200, { "X-Total-Count": "1" });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderUsersWorkspace();

    expect((await screen.findAllByText("Alice Wanjiku")).length).toBeGreaterThan(0);
    expect(usersCalls).toBe(2);
    expect(fetchMock.mock.calls.some(([input]) => String(input).startsWith("/api/auth/me"))).toBe(true);
    expect(nav.replace).not.toHaveBeenCalled();
    expect(screen.queryByText(/Your session has ended/i)).toBeNull();
  });

  it("redirects to login?reason=session only after /api/auth/me confirms the session ended", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("/api/auth/me")) {
        return jsonResponse({ code: "session_expired", message: "Session ended" }, 401);
      }
      return jsonResponse({ code: "unauthorized", message: "Authentication required." }, 401);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderUsersWorkspace();

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/login?reason=session"));
  });

  it("does not call /api/auth/me or redirect when /admin/users fails with a non-auth error", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      void input;
      return jsonResponse({ code: "backend_unavailable", message: "The BROKA API is temporarily unavailable." }, 503);
    });
    vi.stubGlobal("fetch", fetchMock);

    renderUsersWorkspace();

    await screen.findByText(/temporarily unavailable/i);
    expect(fetchMock.mock.calls.every(([input]) => !String(input).startsWith("/api/auth/me"))).toBe(true);
    expect(nav.replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
