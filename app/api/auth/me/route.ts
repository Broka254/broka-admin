import { NextResponse } from "next/server";
import { cookies } from "next/headers";

import { fetchAdminIdentity, isRefreshRejected, refreshAccessToken } from "@/lib/api/auth";
import { ACCESS_COOKIE, BrokaApiError, REFRESH_COOKIE } from "@/lib/api/client";
import { expireSessionCookies } from "@/lib/auth/cookies";
import { applyRefreshedCookies } from "@/lib/auth/session-tokens";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function unavailable() {
  return NextResponse.json(
    {
      code: "auth_unavailable",
      message: "Unable to verify your session with the server right now. Your sign-in has been kept; please retry shortly.",
    },
    { status: 503, headers: NO_STORE },
  );
}

function forbidden(message = "Your BROKA account is not authorized for this action.") {
  return NextResponse.json({ code: "forbidden", message }, { status: 403, headers: NO_STORE });
}

function expired(message = "Your session is no longer valid. Please sign in again.") {
  return expireSessionCookies(
    NextResponse.json({ code: "session_expired", message }, { status: 401, headers: NO_STORE }),
  );
}

export async function GET() {
  const store = await cookies();
  const accessToken = store.get(ACCESS_COOKIE)?.value;
  const refreshToken = store.get(REFRESH_COOKIE)?.value;
  if (!accessToken && !refreshToken) {
    return NextResponse.json({ code: "unauthorized", message: "Authentication required." }, { status: 401, headers: NO_STORE });
  }

  if (accessToken) {
    try {
      const admin = await fetchAdminIdentity(accessToken);
      return NextResponse.json(
        { admin: { name: admin.displayName, role: admin.roleLabel } },
        { headers: NO_STORE },
      );
    } catch (error) {
      if (error instanceof BrokaApiError && error.status === 403) return forbidden(error.message);
      // Only a 401 means the access token itself was refused. A timeout or
      // 5xx is temporary: never end the session or clear cookies for it.
      if (!(error instanceof BrokaApiError) || error.status !== 401) return unavailable();
    }
  }

  if (!refreshToken) return expired();

  let tokens: Awaited<ReturnType<typeof refreshAccessToken>>;
  try {
    tokens = await refreshAccessToken(refreshToken);
  } catch (error) {
    // Only the API refusing the refresh token itself ends the session.
    if (isRefreshRejected(error)) return expired();
    return unavailable();
  }

  try {
    const admin = await fetchAdminIdentity(tokens.accessToken);
    return applyRefreshedCookies(
      NextResponse.json({ admin: { name: admin.displayName, role: admin.roleLabel } }, { headers: NO_STORE }),
      tokens,
    );
  } catch (error) {
    if (error instanceof BrokaApiError && error.status === 403) return forbidden(error.message);
    if (error instanceof BrokaApiError && error.status === 401) return expired();
    return unavailable();
  }
}
