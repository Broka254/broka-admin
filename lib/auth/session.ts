import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { fetchAdminIdentity, isRefreshRejected, refreshAccessToken } from "@/lib/api/auth";
import { BrokaApiError } from "@/lib/api/client";
import { readSessionTokens } from "@/lib/auth/session-tokens";
import type { AdminIdentity } from "@/types/broka";

export const getAdminSession = cache(async (): Promise<AdminIdentity | null> => {
  const session = await readSessionTokens();
  if (!session.accessToken) {
    if (!session.refreshToken || session.refreshRejected) return null;
    // A refresh token is still held, but renewal failed temporarily. Sending
    // the administrator to sign in here would discard a recoverable session.
    throw new BrokaApiError("Unable to verify your session right now. Please retry shortly.", 503, "network");
  }

  try {
    return await fetchAdminIdentity(session.accessToken);
  } catch (error) {
    if (!(error instanceof BrokaApiError) || error.status !== 401) {
      if (error instanceof BrokaApiError && error.status === 403) return null;
      // Network timeouts and 5xx responses are temporary: render the
      // retryable error boundary rather than pretending the session ended.
      throw error;
    }
  }

  if (!session.refreshToken || session.refreshed) return null;
  try {
    const tokens = await refreshAccessToken(session.refreshToken);
    return await fetchAdminIdentity(tokens.accessToken);
  } catch (error) {
    if (isRefreshRejected(error)) return null;
    if (error instanceof BrokaApiError && (error.status === 401 || error.status === 403)) return null;
    throw error;
  }
});

export async function requireAdminSession(): Promise<AdminIdentity> {
  const admin = await getAdminSession();
  if (!admin) redirect("/login?reason=restricted");
  return admin;
}
