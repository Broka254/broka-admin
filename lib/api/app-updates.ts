import type { z } from "zod";

import { AdminRequestError } from "@/hooks/use-admin-resource";
import {
  AppUpdateNotifyInSchema,
  AppUpdateNotifyOutSchema,
  AppUpdatePreviewInSchema,
  AppUpdatePreviewOutSchema,
  type AppUpdateNotifyIn,
  type AppUpdateNotifyOut,
  type AppUpdatePreviewIn,
  type AppUpdatePreviewOut,
} from "@/lib/api/app-update-schemas";

async function send<T>(
  path: string,
  schema: z.ZodType<T>,
  body: unknown,
  options: { idempotencyKey?: string; signal?: AbortSignal } = {},
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (options.idempotencyKey) headers["X-Idempotency-Key"] = options.idempotencyKey;
  let response: Response;
  try {
    response = await fetch(`/api/broka/${path}`, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: JSON.stringify(body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new AdminRequestError(
      "The dashboard could not reach the server. Nothing may have been sent; retrying with the same details is safe.",
      0,
      "network",
    );
  }
  const payload = await response.json().catch(() => ({})) as { message?: string; code?: string };
  if (!response.ok) {
    throw new AdminRequestError(
      payload.message ?? "The request could not be completed.",
      response.status,
      payload.code,
    );
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new AdminRequestError(
      "The server answered in an unexpected shape. Check the app update history before retrying.",
      response.status,
      "invalid_response",
    );
  }
  return parsed.data;
}

export function previewAppUpdateAudience(input: AppUpdatePreviewIn, signal?: AbortSignal): Promise<AppUpdatePreviewOut> {
  return send("admin/app-updates/preview", AppUpdatePreviewOutSchema, AppUpdatePreviewInSchema.parse(input), { signal });
}

export function notifyAppUpdate(input: AppUpdateNotifyIn, idempotencyKey: string): Promise<AppUpdateNotifyOut> {
  return send("admin/app-updates/notify", AppUpdateNotifyOutSchema, AppUpdateNotifyInSchema.parse(input), { idempotencyKey });
}

export type { AppUpdateNotifyIn, AppUpdateNotifyOut, AppUpdatePreviewIn, AppUpdatePreviewOut };
