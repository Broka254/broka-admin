import { NextRequest, NextResponse } from "next/server";

import { resolveBrokaApiUrl } from "@/lib/api/url";
import { expireSessionCookies, sessionCookieOptions } from "@/lib/auth/cookies";

const ACCESS_COOKIE = "broka_admin_access";
const REFRESH_COOKIE = "broka_admin_refresh";
const AUTH_TIMEOUT_MS = 5000;
const REFRESH_COOKIE_MAX_AGE = 60 * 60 * 24 * 14;

type RefreshOutcome =
  | { ok: true; access: string; refresh?: string }
  | { ok: false; rejected: boolean };

function loginRedirect(request: NextRequest, reason: "restricted" | "forbidden" | "session") {
  const url = new URL("/login", request.url);
  url.searchParams.set("reason", reason);
  return NextResponse.redirect(url);
}

function baseUrl() {
  return resolveBrokaApiUrl(process.env.BROKA_API_URL);
}

async function requestMe(api: string, accessToken: string) {
  const response = await fetch(`${api}/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
  });
  const data = response.ok ? await response.json().catch(() => null) : null;
  return { response, data };
}

async function requestRefresh(api: string, refreshToken: string): Promise<RefreshOutcome> {
  const refreshed = await fetch(`${api}/auth/token/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ refresh_token: refreshToken }),
    cache: "no-store",
    signal: AbortSignal.timeout(AUTH_TIMEOUT_MS),
  });
  const tokens = refreshed.ok ? await refreshed.json().catch(() => null) : null;
  const record = tokens && typeof tokens === "object" && !Array.isArray(tokens) ? (tokens as Record<string, unknown>) : null;
  if (typeof record?.access_token === "string") {
    return {
      ok: true,
      access: record.access_token,
      refresh: typeof record.refresh_token === "string" ? record.refresh_token : undefined,
    };
  }
  // Only the API refusing the refresh credential itself ends a session. A
  // 429 or 5xx (for example a database pool timeout) leaves it recoverable.
  const rejected = refreshed.status === 400 || refreshed.status === 401 || refreshed.status === 403;
  return { ok: false, rejected };
}

// Coalesce parallel middleware checks in the same isolate (a route navigation
// plus <Link> prefetches or parallel RSC requests) onto one refresh call.
const inflightRefreshes = new Map<string, Promise<RefreshOutcome>>();
function coalescedRefresh(api: string, refreshToken: string): Promise<RefreshOutcome> {
  const pending = inflightRefreshes.get(refreshToken);
  if (pending) return pending;
  const attempt = requestRefresh(api, refreshToken);
  inflightRefreshes.set(refreshToken, attempt);
  const clear = () => {
    if (inflightRefreshes.get(refreshToken) === attempt) inflightRefreshes.delete(refreshToken);
  };
  attempt.then(clear, clear);
  return attempt;
}

function isAdmin(payload: unknown) {
  return Boolean(payload && typeof payload === "object" && !Array.isArray(payload) && (payload as Record<string, unknown>).is_admin === true);
}

function authUnavailableResponse(request: NextRequest) {
  // Temporary auth-service trouble (timeout, network, 429, 5xx). Cookies are
  // left untouched and the administrator is NOT sent to "Your session ended".
  // A 503 on an RSC navigation surfaces the workspace's retryable error
  // boundary; a document load gets this auto-retrying page.
  const retryUrl = `${request.nextUrl.pathname}${request.nextUrl.search}`
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="8"><title>Reconnecting · BROKA Admin</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#05060d;color:#e2e8f0;font:14px system-ui,sans-serif}main{max-width:420px;margin:16px;padding:28px;border:1px solid rgba(148,123,255,.3);border-radius:16px;background:#0b0e1a;text-align:center}a{display:inline-block;margin-top:16px;padding:10px 18px;border-radius:8px;background:#7c63ff;color:#fff;text-decoration:none;font-weight:600}</style></head><body><main><h1 style="font-size:18px">Couldn’t reach the authentication server</h1><p style="color:#94a3b8;line-height:1.6">Your session has not been ended. We’ll reconnect automatically, or tap below to retry now.</p><a href="${retryUrl}">Try again</a></main></body></html>`;
  return new NextResponse(html, {
    status: 503,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Retry-After": "3",
    },
  });
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/login") return NextResponse.next();

  const api = baseUrl();
  const accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  // Only having no session cookies at all sends an unauthenticated visitor
  // straight to sign in; every other path first checks/renews the session.
  if (!api || (!accessToken && !refreshToken)) return loginRedirect(request, "restricted");

  try {
    let updated: { access: string; refresh?: string } | null = null;
    let validation = accessToken ? await requestMe(api, accessToken) : null;

    if ((!validation || validation.response.status === 401) && refreshToken) {
      const outcome = await coalescedRefresh(api, refreshToken);
      if (!outcome.ok) {
        if (outcome.rejected) return expireSessionCookies(loginRedirect(request, "session"));
        return authUnavailableResponse(request);
      }
      updated = { access: outcome.access, ...(outcome.refresh ? { refresh: outcome.refresh } : {}) };
      validation = await requestMe(api, updated.access);
    }

    if (!validation) {
      return expireSessionCookies(loginRedirect(request, "session"));
    }

    if (!validation.response.ok) {
      if (validation.response.status === 403) return loginRedirect(request, "forbidden");
      if (validation.response.status === 401 || validation.response.status === 404) {
        return expireSessionCookies(loginRedirect(request, "session"));
      }
      // 5xx from /auth/me despite a present token: temporary API trouble.
      return authUnavailableResponse(request);
    }

    if (!isAdmin(validation.data)) {
      return loginRedirect(request, "forbidden");
    }

    if (!updated) return NextResponse.next();
    // Server components in this same request read the request cookies, not
    // the response: forward the new tokens on the request, or the layout's
    // session check sees the expired token and redirects to sign in anyway.
    request.cookies.set(ACCESS_COOKIE, updated.access);
    if (updated.refresh) request.cookies.set(REFRESH_COOKIE, updated.refresh);
    const response = NextResponse.next({ request: { headers: request.headers } });
    response.cookies.set(ACCESS_COOKIE, updated.access, sessionCookieOptions());
    if (updated.refresh) response.cookies.set(REFRESH_COOKIE, updated.refresh, sessionCookieOptions(REFRESH_COOKIE_MAX_AGE));
    return response;
  } catch {
    // Fail closed: deny entry to the protected route when the authorization
    // service cannot be confirmed, but keep cookies and do not claim the
    // session ended over a temporary timeout or network interruption.
    return authUnavailableResponse(request);
  }
}

export const config = {
  matcher: ["/((?!api|_next|favicon.ico|brand|jarvis|assets|manus-routes.json).*)"],
};
