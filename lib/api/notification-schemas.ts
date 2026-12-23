import { z } from "zod";

import {
  EMAIL_MESSAGE_MAX,
  EMAIL_SUBJECT_MAX,
  isValidRecipient,
} from "@/lib/api/email-schemas";

// Administrator SMS and email broadcasts (backend api/domains/admin_notifications).
// Requests are strict: the proxy forwards only these fields. Responses are
// strict too, so a backend that changes shape is reported instead of shown.

export const NOTIFICATION_SMS_MESSAGE_MAX = 1_600;
export const NOTIFICATION_MAX_CONTACTS = 2_000;
export const SENDER_NAME_MAX = 64;

const messageControl = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const subjectControl = /[\u0000-\u001f\u007f\u2028\u2029]/;
// The only placeholder the backend fills in. Anything else shaped like one
// would be sent to every recipient exactly as typed.
const PLACEHOLDER = /\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}/g;
export const FIRST_NAME_PLACEHOLDER = "{first_name}";
// Mirrors api/core/email.py clean_sender_name.
const SENDER_NAME = /^[A-Za-z0-9][A-Za-z0-9 .'&()!_-]{0,63}$/;

export function unknownPlaceholders(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(PLACEHOLDER)) {
    if (match[0] !== FIRST_NAME_PLACEHOLDER) found.add(match[0]);
  }
  return [...found];
}

const noUnknownPlaceholders = (value: string) => unknownPlaceholders(value).length === 0;
const placeholderMessage = `The only placeholder is ${FIRST_NAME_PLACEHOLDER}`;

export const NotificationChannelSchema = z.enum(["sms", "email"]);
export const NotificationPurposeSchema = z.enum(["announcement", "marketing"]);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;
export type NotificationPurpose = z.infer<typeof NotificationPurposeSchema>;

const ContactSchema = z.string().trim().min(1).max(254);

export const NotificationAudienceSchema = z.object({
  kind: z.enum(["all", "selected"]),
  contacts: z.array(ContactSchema).max(NOTIFICATION_MAX_CONTACTS).optional(),
  include_unverified: z.boolean().optional(),
}).strict().superRefine((value, context) => {
  const picked = value.contacts?.length ?? 0;
  if (value.kind === "all" && picked) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "All users cannot be combined with picked people" });
  }
  if (value.kind === "selected" && !picked) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Pick at least one person" });
  }
});
export type NotificationAudience = z.infer<typeof NotificationAudienceSchema>;

const scheduledFor = z.string().datetime({ offset: true }).optional();

export const NotificationPreviewInSchema = z.object({
  channel: NotificationChannelSchema,
  purpose: NotificationPurposeSchema,
  audience: NotificationAudienceSchema,
}).strict();

const MoneySchema = z.object({ amount_minor: z.number().int().nonnegative(), currency: z.string().min(3).max(3) }).strict();

export const NotificationPreviewOutSchema = z.object({
  count: z.number().int().nonnegative(),
  matched: z.number().int().nonnegative(),
  excluded: z.object({
    restricted: z.number().int().nonnegative(),
    no_verified_contact: z.number().int().nonnegative(),
    no_consent: z.number().int().nonnegative(),
  }).strict(),
  unverified_phones: z.number().int().nonnegative(),
  unmatched: z.array(z.string()),
  unmatched_count: z.number().int().nonnegative(),
  sample: z.array(z.object({ name: z.string(), contact: z.string().nullable() }).strict()),
  max_audience: z.number().int().positive(),
  allowed: z.boolean(),
  send_rate_per_minute: z.number().int().positive(),
  unit_price: MoneySchema.nullable().optional(),
}).strict();

export const RecipientLookupInSchema = z.object({
  channel: NotificationChannelSchema,
  purpose: NotificationPurposeSchema,
  include_unverified: z.boolean().optional(),
  query: z.string().trim().min(2).max(100).optional(),
  contacts: z.array(z.string().trim().min(1).max(254)).min(1).max(NOTIFICATION_MAX_CONTACTS).optional(),
}).strict().refine((value) => Boolean(value.query) !== Boolean(value.contacts?.length), "Send a search or a list");

export const RecipientSchema = z.object({
  key: z.string().min(1),
  matched_by: z.string().nullable(),
  name: z.string(),
  phone: z.string().nullable(),
  phone_verified: z.boolean(),
  email: z.string().nullable(),
  email_verified: z.boolean(),
  reachable: z.boolean(),
  reason: z.string().nullable(),
}).strict();
export type Recipient = z.infer<typeof RecipientSchema>;

export const RecipientLookupOutSchema = z.object({
  items: z.array(RecipientSchema),
  unmatched: z.array(z.string()),
  invalid: z.array(z.string()),
}).strict();

const smsMessage = z.string().trim().min(1, "Write an SMS message")
  .max(NOTIFICATION_SMS_MESSAGE_MAX, `The SMS message can be at most ${NOTIFICATION_SMS_MESSAGE_MAX.toLocaleString()} characters`)
  .refine((value) => !messageControl.test(value), "The message contains characters that cannot be sent")
  .refine(noUnknownPlaceholders, placeholderMessage);

const emailSubject = z.string().trim().min(1, "Enter a subject")
  .max(EMAIL_SUBJECT_MAX, `The subject can be at most ${EMAIL_SUBJECT_MAX} characters`)
  .refine((value) => !subjectControl.test(value), "The subject must be a single line")
  .refine(noUnknownPlaceholders, placeholderMessage);

const emailMessage = z.string().trim().min(1, "Write a message")
  .max(EMAIL_MESSAGE_MAX, `The message can be at most ${EMAIL_MESSAGE_MAX.toLocaleString()} characters`)
  .refine((value) => !messageControl.test(value), "The message contains characters that cannot be sent")
  .refine(noUnknownPlaceholders, placeholderMessage);

const senderEmail = z.string().trim().max(254).refine(isValidRecipient, "Enter a valid sender email");

export const SmsBroadcastInSchema = z.object({
  message: smsMessage,
  audience: NotificationAudienceSchema,
  purpose: NotificationPurposeSchema,
  scheduled_for: scheduledFor,
  respect_quiet_hours: z.boolean().optional(),
}).strict();

export const EmailBroadcastInSchema = z.object({
  subject: emailSubject,
  message: emailMessage,
  audience: NotificationAudienceSchema,
  purpose: NotificationPurposeSchema,
  sender: senderEmail.optional(),
  scheduled_for: scheduledFor,
}).strict();

export const NotificationTestInSchema = z.object({
  channel: NotificationChannelSchema,
  purpose: NotificationPurposeSchema,
  message: z.string().trim().min(1, "Write a message").max(EMAIL_MESSAGE_MAX),
  subject: emailSubject.optional(),
  sender: senderEmail.optional(),
  to: z.string().trim().min(1).max(254).optional(),
}).strict();

export const NotificationTestOutSchema = z.object({
  ok: z.boolean(),
  channel: NotificationChannelSchema,
  to: z.string(),
  provider: z.string(),
  simulated: z.boolean(),
  failure: z.string().nullable(),
}).strict();

const senderName = z.string().trim().max(SENDER_NAME_MAX)
  .refine((value) => !value || SENDER_NAME.test(value), "Use letters, numbers, spaces and . ' & ( ) ! _ - for the name");

export const SenderRequestInSchema = z.object({
  email: z.string().trim().min(1, "Enter an email address").max(254)
    .refine(isValidRecipient, "Enter a valid email address"),
  display_name: senderName.optional(),
}).strict();

export const SenderVerifyInSchema = SenderRequestInSchema.extend({
  code: z.string().trim().regex(/^\d{4,12}$/, "Enter the code from the email"),
}).strict();

export const SenderUpdateInSchema = z.object({
  display_name: senderName.nullable(),
}).strict();

export const SenderOtpOutSchema = z.object({
  ok: z.literal(true),
  email: z.string().min(1),
  expires_in_seconds: z.number().int().positive(),
  debug_code: z.string().optional(),
}).passthrough();

export const DomainStatusSchema = z.enum(["verified", "partial", "pending", "failed", "not_found", "unknown"]);
export type DomainStatus = z.infer<typeof DomainStatusSchema>;

export const NotificationSenderSchema = z.object({
  id: z.string().min(1),
  email: z.string().min(1),
  display_name: z.string().nullable(),
  from_header: z.string().min(1),
  reply_to: z.string().min(1),
  is_default: z.boolean(),
  verified_at: z.string().nullable(),
  added_by: z.string().nullable(),
  domain_status: DomainStatusSchema,
}).strict();

export const NotificationSenderListSchema = z.object({
  items: z.array(NotificationSenderSchema),
  domains_checked: z.boolean(),
}).strict();

export const SenderRemovedSchema = z.object({ ok: z.literal(true), id: z.string().min(1) }).strict();

export const NotificationConfigSchema = z.object({
  sms: z.object({
    configured: z.boolean(),
    provider: z.string(),
    simulated: z.boolean(),
    per_minute: z.number().int().positive(),
    max_length: z.number().int().positive(),
    opt_out_line: z.string(),
    gsm7_only: z.boolean(),
  }).strict(),
  email: z.object({
    configured: z.boolean(),
    unsubscribe_ready: z.boolean(),
    per_minute: z.number().int().positive(),
    default_sender: z.string().nullable(),
  }).strict(),
  quiet_hours: z.object({ start: z.string(), end: z.string(), timezone: z.string() }).strict(),
  max_audience: z.number().int().positive(),
  max_contacts: z.number().int().positive(),
  max_schedule_days: z.number().int().positive(),
  placeholders: z.array(z.string()),
}).strict();

const Count = z.number().int().nonnegative();

export const NotificationDeliverySchema = z.object({
  total: Count,
  pending: Count,
  sent: Count,
  delivered: Count,
  failed: Count,
  skipped: Count,
  cancelled: Count,
  by_status: z.record(z.string(), Count),
  reasons: z.record(z.string(), Count),
  // Why the ones still to send are waiting (quiet_hours, provider_limit, a
  // retry category, or "due"), and the earliest next try.
  waiting: z.record(z.string(), Count),
  next_attempt_at: z.string().nullable(),
}).strict();

export const BroadcastStatusSchema = z.enum(["scheduled", "queuing", "queued", "sending", "completed", "cancelled", "failed"]);
export type BroadcastStatus = z.infer<typeof BroadcastStatusSchema>;

export const NotificationBroadcastSchema = z.object({
  id: z.string().min(1),
  channel: NotificationChannelSchema,
  purpose: NotificationPurposeSchema,
  subject: z.string().nullable(),
  preview: z.string(),
  body: z.string().optional(),
  audience: z.object({
    kind: z.enum(["all", "selected"]),
    description: z.string(),
    contact_count: Count,
    include_unverified: z.boolean(),
    contacts: z.array(z.string()).optional(),
  }).strict(),
  sender_email: z.string().nullable(),
  sender_name: z.string().nullable(),
  status: BroadcastStatusSchema,
  failure_reason: z.string().nullable(),
  queue_complete: z.boolean(),
  recipient_count: Count,
  scheduled_for: z.string().nullable(),
  respect_quiet_hours: z.boolean().nullable(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  cancelled_at: z.string().nullable(),
  created_by: z.object({ name: z.string() }).strict(),
  cancelled_by: z.object({ name: z.string() }).strict().nullable(),
  sms_segments: z.number().int().positive().nullable(),
  estimated_cost: MoneySchema.nullable(),
  delivery: NotificationDeliverySchema,
}).strict();

export const NotificationListSchema = z.object({
  items: z.array(NotificationBroadcastSchema),
  total: Count,
  limit: z.number().int().positive(),
  offset: Count,
}).strict();

export const NotificationRecipientSchema = z.object({
  name: z.string(),
  contact: z.string().nullable(),
  status: z.string(),
  reason: z.string().nullable(),
  attempts: Count,
  accepted_at: z.string().nullable(),
  delivered_at: z.string().nullable(),
  next_attempt_at: z.string().nullable(),
  updated_at: z.string().nullable(),
}).strict();

export const NotificationRecipientsSchema = z.object({
  items: z.array(NotificationRecipientSchema),
  total: Count,
  limit: z.number().int().positive(),
  offset: Count,
}).strict();

// Error codes the backend sends with X-Error-Code. The dashboard proxy relays
// a failure's message only when its code is one of these (5xx included), so
// "SMS sending is not configured" reaches the administrator as written.
export const NOTIFICATION_ERROR_CODES = [
  "idempotency_conflict", "idempotency_key_required", "invalid_broadcast", "invalid_audience",
  "unverified_not_allowed", "quiet_hours_required", "sms_empty", "audience_empty", "audience_too_large",
  "sms_not_configured", "email_not_configured", "unsubscribe_not_configured", "sender_unverified",
  "sender_exists", "sender_not_found", "sender_in_use", "invalid_test_target", "notification_not_found",
  "not_cancellable",
] as const;

export type SmsBroadcastIn = z.infer<typeof SmsBroadcastInSchema>;
export type EmailBroadcastIn = z.infer<typeof EmailBroadcastInSchema>;
export type NotificationPreviewIn = z.infer<typeof NotificationPreviewInSchema>;
export type NotificationPreviewOut = z.infer<typeof NotificationPreviewOutSchema>;
export type RecipientLookupIn = z.infer<typeof RecipientLookupInSchema>;
export type RecipientLookupOut = z.infer<typeof RecipientLookupOutSchema>;
export type NotificationTestIn = z.infer<typeof NotificationTestInSchema>;
export type NotificationTestOut = z.infer<typeof NotificationTestOutSchema>;
export type NotificationSender = z.infer<typeof NotificationSenderSchema>;
export type NotificationSenderList = z.infer<typeof NotificationSenderListSchema>;
export type NotificationConfig = z.infer<typeof NotificationConfigSchema>;
export type NotificationBroadcast = z.infer<typeof NotificationBroadcastSchema>;
export type NotificationList = z.infer<typeof NotificationListSchema>;
export type NotificationRecipients = z.infer<typeof NotificationRecipientsSchema>;
export type NotificationRecipient = z.infer<typeof NotificationRecipientSchema>;
export type SenderOtpOut = z.infer<typeof SenderOtpOutSchema>;
