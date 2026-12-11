import { NextResponse } from "next/server";
import { z } from "zod";

import { refreshAccessToken } from "@/lib/api/auth";
import { BrokaApiError, parseUnknownJson, publicErrorMessage, upstreamFetch } from "@/lib/api/client";
import { expireSessionCookies } from "@/lib/auth/cookies";
import { applyRefreshedCookies, readSessionTokens, type RefreshedTokens } from "@/lib/auth/session-tokens";
import { requireSameOrigin } from "@/lib/security/csrf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB

const SttResponseSchema = z.object({
  text: z.string(),
  language: z.string().optional(),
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

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return failure("invalid_body", "Expected multipart form data with an audio file.", 400, id);
  }

  const file = incoming.get("file");
  const languageRaw = incoming.get("language");
  const language = typeof languageRaw === "string" && languageRaw.trim() ? languageRaw.trim().slice(0, 32) : "english";

  if (!(file instanceof Blob) || file.size === 0) {
    return failure("invalid_audio", "An audio recording is required.", 400, id);
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return failure("payload_too_large", "Audio recording exceeds the 10 MB limit.", 413, id);
  }

  const buildFormData = () => {
    const fd = new FormData();
    const filename = "name" in file && typeof file.name === "string" && file.name ? file.name : "jarvis-voice.webm";
    fd.append("file", file, filename);
    fd.append("language", language);
    return fd;
  };

  try {
    let refreshedTokens: RefreshedTokens | undefined = session.refreshed;
    let upstream = await upstreamFetch(
      "/admin/zeno/stt/transcribe",
      { method: "POST", body: buildFormData(), headers: { "X-Request-ID": id } },
      accessToken,
    );
    if (upstream.status === 401 && refreshToken && !session.refreshed) {
      refreshedTokens = await refreshAccessToken(refreshToken);
      accessToken = refreshedTokens.accessToken;
      upstream = await upstreamFetch(
        "/admin/zeno/stt/transcribe",
        { method: "POST", body: buildFormData(), headers: { "X-Request-ID": id } },
        accessToken,
      );
    }

    if (!upstream.ok) {
      const code = upstream.status === 503 ? "stt_unavailable" : upstream.status === 401 ? "unauthorized" : "upstream_error";
      const message =
        upstream.status === 503
          ? "Speech-to-text is not configured on the backend."
          : publicErrorMessage(upstream);
      const response = failure(code, message, upstream.status, id);
      return upstream.status === 401 ? expireSessionCookies(response) : response;
    }

    const parsedJson = await parseUnknownJson(upstream);
    const validated = SttResponseSchema.safeParse(parsedJson);
    if (!validated.success) {
      return failure("invalid_response", "The BROKA API returned an unexpected transcription payload.", 502, id);
    }

    return applyRefreshedCookies(
      NextResponse.json(validated.data, {
        status: 200,
        headers: { "Cache-Control": "no-store", "X-Request-ID": id },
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
