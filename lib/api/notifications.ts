import { AdminRequestError } from "@/hooks/use-admin-resource";
import {
  NotificationPreviewInSchema,
  NotificationPreviewOutSchema,
  SenderOtpOutSchema,
  SenderRequestInSchema,
  SenderVerifyInSchema,
  SmsBroadcastInSchema,
  EmailBroadcastInSchema,
  NotificationBroadcastSchema,
  NotificationSenderSchema,
  type EmailBroadcastIn,
  type NotificationPreviewIn,
  type NotificationPreviewOut,
  type NotificationBroadcast,
  type SenderOtpOut,
  type SmsBroadcastIn,
} from "@/lib/api/notification-schemas";
import type { z } from "zod";

async function post<T>(
  path: string,
  schema: z.ZodType<T>,
  body: unknown,
  idempotencyKey?: string,
  signal?: AbortSignal,
): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (idempotencyKey) headers["X-Idempotency-Key"] = idempotencyKey;
  let response: Response;
  try {
    response = await fetch(`/api/broka/${path}`, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw new AdminRequestError(
      "The dashboard could not reach the server. The request may not have been sent; retry with the same details.",
      0,
      "network",
    );
  }
  const payload = await response.json().catch(() => ({})) as { message?: string; code?: string };
  if (!response.ok) {
    throw new AdminRequestError(
      payload.message ?? "The notification request could not be completed.",
      response.status,
      payload.code,
    );
  }
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new AdminRequestError(
      "The server returned an unexpected notification response. Check its status before retrying.",
      response.status,
      "invalid_response",
    );
  }
  return parsed.data;
}

export function previewNotificationAudience(input: NotificationPreviewIn, signal?: AbortSignal) {
  const parsed = NotificationPreviewInSchema.parse(input);
  return post("admin/notifications/preview", NotificationPreviewOutSchema, parsed, undefined, signal);
}

export function sendSmsNotification(input: SmsBroadcastIn, idempotencyKey: string) {
  const parsed = SmsBroadcastInSchema.parse(input);
  return post("admin/notifications/sms", NotificationBroadcastSchema, parsed, idempotencyKey);
}

export function sendEmailNotification(input: EmailBroadcastIn, idempotencyKey: string) {
  const parsed = EmailBroadcastInSchema.parse(input);
  return post("admin/notifications/email", NotificationBroadcastSchema, parsed, idempotencyKey);
}

export function requestSenderEmail(input: { email: string }) {
  const parsed = SenderRequestInSchema.parse(input);
  return post("admin/notifications/senders/request", SenderOtpOutSchema, parsed);
}

export function verifySenderEmail(input: { email: string; code: string }) {
  const parsed = SenderVerifyInSchema.parse(input);
  return post("admin/notifications/senders/verify", NotificationSenderSchema, parsed);
}

export async function getNotification(id: string, signal?: AbortSignal): Promise<NotificationBroadcast> {
  const response = await fetch(`/api/broka/admin/notifications/${encodeURIComponent(id)}`, {
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  const payload = await response.json().catch(() => ({})) as { message?: string; code?: string };
  if (!response.ok) {
    throw new AdminRequestError(payload.message ?? "Unable to load this notification.", response.status, payload.code);
  }
  const parsed = NotificationBroadcastSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AdminRequestError("The server returned an unexpected notification response.", response.status, "invalid_response");
  }
  return parsed.data;
}

export type {
  EmailBroadcastIn,
  NotificationPreviewIn,
  NotificationPreviewOut,
  NotificationBroadcast,
  SenderOtpOut,
  SmsBroadcastIn,
};
