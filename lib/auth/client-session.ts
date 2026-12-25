export type SessionCheckStatus = "active" | "expired" | "forbidden" | "unavailable";

// Browser-safe (no server-only imports). Session confirmation goes through
// the same-origin route handler, which checks/renews the HttpOnly cookies and
// clears them ONLY when the API refuses the token. Concurrent 401s from a
// page's queries share one confirmation request.
let inFlight: Promise<SessionCheckStatus> | null = null;

async function requestSessionCheck(): Promise<SessionCheckStatus> {
  try {
    const response = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" });
    if (response.status === 200) return "active";
    if (response.status === 401) return "expired";
    if (response.status === 403) return "forbidden";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

export function checkAdminSession(): Promise<SessionCheckStatus> {
  if (!inFlight) {
    const attempt = requestSessionCheck();
    inFlight = attempt;
    const clear = () => {
      if (inFlight === attempt) inFlight = null;
    };
    attempt.then(clear, clear);
  }
  return inFlight;
}
