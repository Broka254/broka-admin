import { NextResponse } from "next/server";
import { z } from "zod";

import { refreshAccessToken } from "@/lib/api/auth";
import { BrokaApiError, publicErrorMessage, upstreamFetch } from "@/lib/api/client";
import { expireSessionCookies } from "@/lib/auth/cookies";
import { applyRefreshedCookies, readSessionTokens, type RefreshedTokens } from "@/lib/auth/session-tokens";
import { readBoundedJsonBody } from "@/lib/http/bounded-body";
import { requireSameOrigin } from "@/lib/security/csrf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

const SpeakRequestSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  language: z.string().trim().min(1).max(32).default("english"),
});

function requestId(request: Request) {
  const supplied = request.headers.get("x-request-id")?.trim();
  return supplied && /^[A-Za-z0-9._-]{8,128}$/.test(supplied) ? supplied : crypto.randomUUID();
}

function failure(code: string, message: string, status: number, id: string) {
  return NextResponse.json({ code, message, request_id: id }, { status, headers: { "X-Request-ID": id, "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const id = requestId(request);
  const csrfError = requireSameOrigin(request);
  if (csrfError) return csrfError;

  const session = await readSessionTokens();
  let accessToken = session.accessToken;
  const refreshToken = session.refreshToken;
  if (!accessToken) {
    const response = failure("unauthorized", "Authentication required.", 401, id);
    return session.refreshRejected ? expireSessionCookies(response) : response;
  }

  const bodyResult = await readBoundedJsonBody(request, 32 * 1024);
  if (!bodyResult.ok) {
    return failure("invalid_body", bodyResult.message, bodyResult.status, id);
  }
  const parsed = SpeakRequestSchema.safeParse(bodyResult.value);
  if (!parsed.success) {
    return failure("validation_error", "Provide text (1–2000 characters) to synthesize speech.", 422, id);
  }

  const payload = JSON.stringify(parsed.data);
  try {
    let refreshedTokens: RefreshedTokens | undefined = session.refreshed;
    let upstream = await upstreamFetch(
      "/admin/zeno/tts/speak",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Request-ID": id },
        body: payload,
      },
      accessToken,
    );
    if (upstream.status === 401 && refreshToken && !session.refreshed) {
      refreshedTokens = await refreshAccessToken(refreshToken);
      accessToken = refreshedTokens.accessToken;
      upstream = await upstreamFetch(
        "/admin/zeno/tts/speak",
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Request-ID": id },
          body: payload,
        },
        accessToken,
      );
    }

    if (!upstream.ok) {
      const code = upstream.status === 503 ? "tts_unavailable" : upstream.status === 401 ? "unauthorized" : "upstream_error";
      const message =
        upstream.status === 503
          ? "Text-to-speech is currently unavailable."
          : publicErrorMessage(upstream);
      const response = failure(code, message, upstream.status, id);
      return upstream.status === 401 ? expireSessionCookies(response) : response;
    }

    const contentType = upstream.headers.get("content-type") ?? "audio/mpeg";
    if (!contentType.startsWith("audio/")) {
      return failure("invalid_response", "The BROKA API did not return audio.", 502, id);
    }

    const audioBuffer = await upstream.arrayBuffer();
    if (audioBuffer.byteLength === 0 || audioBuffer.byteLength > MAX_AUDIO_BYTES) {
      return failure("invalid_response", "Invalid audio response size.", 502, id);
    }

    return applyRefreshedCookies(
      new NextResponse(audioBuffer, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "X-Request-ID": id,
        },
      }),
      refreshedTokens,
    );
  } catch (error) {
    const status = error instanceof BrokaApiError && error.status ? error.status : 503;
    const message = error instanceof BrokaApiError ? error.message : "The BROKA API could not be reached.";
    const response = failure("backend_unavailable", message, status, id);
    return status === 401 ? expireSessionCookies(response) : response;
  }
}
