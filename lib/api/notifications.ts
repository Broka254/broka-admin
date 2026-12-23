import type { z } from "zod";

import { AdminRequestError } from "@/hooks/use-admin-resource";
import {
  EmailBroadcastInSchema,
  NotificationBroadcastSchema,
  NotificationPreviewInSchema,
  NotificationPreviewOutSchema,
  NotificationSenderSchema,
  NotificationTestInSchema,
  NotificationTestOutSchema,
  RecipientLookupInSchema,
  RecipientLookupOutSchema,
  SenderOtpOutSchema,
  SenderRemovedSchema,
  SenderRequestInSchema,
  SenderUpdateInSchema,
  SenderVerifyInSchema,
  SmsBroadcastInSchema,
  type EmailBroadcastIn,
  type NotificationBroadcast,
  type NotificationPreviewIn,
  type NotificationPreviewOut,
  type NotificationTestIn,
  type NotificationTestOut,
  type RecipientLookupIn,
  type RecipientLookupOut,
  type SenderOtpOut,
  type SmsBroadcastIn,
} from "@/lib/api/notification-schemas";

type Method = "POST" | "PATCH";

async function send<T>(
  method: Method,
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
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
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
      "The server answered in an unexpected shape. Check the notification history before retrying.",
      response.status,
      "invalid_response",
    );
  }
  return parsed.data;
}

export function previewNotificationAudience(input: NotificationPreviewIn, signal?: AbortSignal): Promise<NotificationPreviewOut> {
  return send("POST", "admin/notifications/preview", NotificationPreviewOutSchema, NotificationPreviewInSchema.parse(input), { signal });
}

export function lookupRecipients(input: RecipientLookupIn, signal?: AbortSignal): Promise<RecipientLookupOut> {
  return send("POST", "admin/notifications/recipients/lookup", RecipientLookupOutSchema, RecipientLookupInSchema.parse(input), { signal });
}

export function sendSmsNotification(input: SmsBroadcastIn, idempotencyKey: string): Promise<NotificationBroadcast> {
  return send("POST", "admin/notifications/sms", NotificationBroadcastSchema, SmsBroadcastInSchema.parse(input), { idempotencyKey });
}

export function sendEmailNotification(input: EmailBroadcastIn, idempotencyKey: string): Promise<NotificationBroadcast> {
  return send("POST", "admin/notifications/email", NotificationBroadcastSchema, EmailBroadcastInSchema.parse(input), { idempotencyKey });
}

export function sendTestNotification(input: NotificationTestIn): Promise<NotificationTestOut> {
  return send("POST", "admin/notifications/test", NotificationTestOutSchema, NotificationTestInSchema.parse(input));
}

export function cancelNotification(id: string): Promise<NotificationBroadcast> {
  return send("POST", `admin/notifications/${encodeURIComponent(id)}/cancel`, NotificationBroadcastSchema, undefined);
}

export function requestSenderEmail(input: { email: string; display_name?: string }): Promise<SenderOtpOut> {
  return send("POST", "admin/notifications/senders/request", SenderOtpOutSchema, SenderRequestInSchema.parse(input));
}

export function verifySenderEmail(input: { email: string; code: string; display_name?: string }) {
  return send("POST", "admin/notifications/senders/verify", NotificationSenderSchema, SenderVerifyInSchema.parse(input));
}

export function renameSender(id: string, displayName: string | null) {
  return send("PATCH", `admin/notifications/senders/${encodeURIComponent(id)}`, NotificationSenderSchema,
    SenderUpdateInSchema.parse({ display_name: displayName }));
}

export function removeSender(id: string) {
  return send("POST", `admin/notifications/senders/${encodeURIComponent(id)}/remove`, SenderRemovedSchema, undefined);
}

export type {
  EmailBroadcastIn,
  NotificationBroadcast,
  NotificationPreviewIn,
  NotificationPreviewOut,
  NotificationTestIn,
  NotificationTestOut,
  RecipientLookupIn,
  RecipientLookupOut,
  SenderOtpOut,
  SmsBroadcastIn,
};
