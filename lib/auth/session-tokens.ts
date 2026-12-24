import "server-only";

import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

import { isRefreshRejected, refreshAccessToken } from "@/lib/api/auth";
import { ACCESS_COOKIE, REFRESH_COOKIE } from "@/lib/api/client";
import { sessionCookieOptions } from "@/lib/auth/cookies";

export const REFRESH_COOKIE_MAX_AGE = 60 * 60 * 24 * 14;
const ACCESS_TOKEN_REFRESH_SKEW_MS = 30_000;

/**
 * Whether a JWT access token is expired or within 30s of expiry. This only
 * avoids sending a known-expired bearer; the API still verifies signatures.
 * Opaque/non-JWT tokens return false and use the normal 401-refresh path.
 */
export function isAccessTokenExpiring(accessToken: string, now = Date.now()): boolean {
  const parts = accessToken.split(".");
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof payload.exp === "number" && payload.exp * 1000 - now <= ACCESS_TOKEN_REFRESH_SKEW_MS;
  } catch {
    return false;
  }
}

export type RefreshedTokens = Awaited<ReturnType<typeof refreshAccessToken>>;
export type SessionTokens = {
  accessToken?: string;
  refreshToken?: string;
  refreshed?: RefreshedTokens;
  // The API refused the refresh token (not merely unreachable): the session
  // is over and its cookies should go.
  refreshRejected?: boolean;
};

/**
 * The session cookies, refreshed up front when the access token is missing
 * or its 15-minute JWT lifetime has run out (its cookie lasts 8 hours), and
 * otherwise when the API answers 401. Only a refused refresh token marks
 * `refreshRejected`; temporary network/5xx failures never do.
 */
export async function readSessionTokens(): Promise<SessionTokens> {
  const store = await cookies();
  const accessToken = store.get(ACCESS_COOKIE)?.value;
  const refreshToken = store.get(REFRESH_COOKIE)?.value;
  if (!refreshToken || (accessToken && !isAccessTokenExpiring(accessToken))) return { accessToken, refreshToken };
  try {
    const refreshed = await refreshAccessToken(refreshToken);
    return { accessToken: refreshed.accessToken, refreshToken: refreshed.refreshToken ?? refreshToken, refreshed };
  } catch (error) {
    const refreshRejected = isRefreshRejected(error);
    // Never throw away a still-present access token because a proactive
    // refresh hiccuped: let the API judge that access token first.
    if (accessToken) return { accessToken, refreshToken, refreshRejected };
    return { refreshToken, refreshRejected };
  }
}

/** Persist tokens a refresh produced during this request. */
export function applyRefreshedCookies<T extends NextResponse>(response: T, refreshed?: RefreshedTokens): T {
  if (!refreshed) return response;
  response.cookies.set(ACCESS_COOKIE, refreshed.accessToken, sessionCookieOptions());
  if (refreshed.refreshToken) response.cookies.set(REFRESH_COOKIE, refreshed.refreshToken, sessionCookieOptions(REFRESH_COOKIE_MAX_AGE));
  return response;
}
