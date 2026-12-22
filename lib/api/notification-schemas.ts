import { z } from "zod";

import {
  EMAIL_MESSAGE_MAX,
  EMAIL_SUBJECT_MAX,
  isValidRecipient,
} from "@/lib/api/email-schemas";

export const NOTIFICATION_SMS_MESSAGE_MAX = 1_600;

const optionalFilter = (maximum: number) => z.string().trim().max(maximum).optional();
const messageControl = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const subjectControl = /[\u0000-\u001f\u007f\u2028\u2029]/;

export const NotificationAudienceSchema = z.object({
  kind: z.enum(["all", "selected"]),
  search: optionalFilter(100),
  phone: optionalFilter(64),
  name: optionalFilter(100),
  email: optionalFilter(254),
}).strict().superRefine((value, context) => {
  const filters = [value.search, value.phone, value.name, value.email].filter((item) => Boolean(item));
  if (value.kind === "all" && filters.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "All users cannot be combined with filters" });
  }
  if (value.kind === "selected" && !filters.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: "Choose a phone, name, email or search filter" });
  }
  if (value.email && !isValidRecipient(value.email)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["email"], message: "Enter a valid email address" });
  }
});

export type NotificationAudience = z.infer<typeof NotificationAudienceSchema>;

export const NotificationPreviewInSchema = z.object({
  channel: z.enum(["sms", "email"]),
  audience: NotificationAudienceSchema,
}).strict();

export const NotificationPreviewOutSchema = z.object({
  count: z.number().int().nonnegative(),
  max_audience: z.number().int().positive(),
  allowed: z.boolean(),
}).strict();

export const SmsBroadcastInSchema = z.object({
  message: z.string().trim().min(1, "Write an SMS message")
    .max(NOTIFICATION_SMS_MESSAGE_MAX, `The SMS message can be at most ${NOTIFICATION_SMS_MESSAGE_MAX} characters`)
    .refine((value) => !messageControl.test(value), "The message contains characters that cannot be sent"),
  audience: NotificationAudienceSchema,
}).strict();

export const EmailBroadcastInSchema = z.object({
  subject: z.string().trim().min(1, "Enter a subject")
    .max(EMAIL_SUBJECT_MAX, `The subject can be at most ${EMAIL_SUBJECT_MAX} characters`)
    .refine((value) => !subjectControl.test(value), "The subject must be a single line"),
  message: z.string().trim().min(1, "Write a message")
    .max(EMAIL_MESSAGE_MAX, `The message can be at most ${EMAIL_MESSAGE_MAX} characters`)
    .refine((value) => !messageControl.test(value), "The message contains characters that cannot be sent"),
  audience: NotificationAudienceSchema,
  sender: z.string().trim().max(254).optional().refine((value) => !value || isValidRecipient(value), "Enter a valid sender email"),
}).strict();

export const SenderRequestInSchema = z.object({
  email: z.string().trim().min(1, "Enter an email address").max(254)
    .refine(isValidRecipient, "Enter a valid email address"),
}).strict();

export const SenderVerifyInSchema = SenderRequestInSchema.extend({
  code: z.string().trim().min(1, "Enter the verification code").max(32),
}).strict();

export const SenderOtpOutSchema = z.object({
  ok: z.literal(true),
  email: z.string().min(1),
  expires_in_seconds: z.number().int().positive(),
  debug_code: z.string().optional(),
}).passthrough();

export const NotificationSenderSchema = z.object({
  id: z.string().min(1),
  email: z.string().min(1),
  from_header: z.string().min(1),
  reply_to: z.string().min(1),
  is_default: z.boolean(),
  verified_at: z.string().nullable(),
}).strict();

export const NotificationSenderListSchema = z.object({
  items: z.array(NotificationSenderSchema),
}).strict();

export const NotificationDeliverySchema = z.object({
  total: z.number().int().nonnegative(),
  pending: z.number().int().nonnegative(),
  sent: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  by_status: z.record(z.string(), z.number().int().nonnegative()),
}).strict();

export const NotificationBroadcastSchema = z.object({
  id: z.string().min(1),
  channel: z.enum(["sms", "email"]),
  subject: z.string().nullable(),
  body: z.string().optional(),
  audience: NotificationAudienceSchema,
  sender_email: z.string().nullable(),
  status: z.enum(["queuing", "queued", "processing", "completed", "failed", "cancelled"]),
  queue_complete: z.boolean(),
  recipient_count: z.number().int().nonnegative(),
  created_at: z.string().nullable(),
  updated_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  delivery: NotificationDeliverySchema,
}).strict();

export const NotificationListSchema = z.object({
  items: z.array(NotificationBroadcastSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
}).strict();

export type SmsBroadcastIn = z.infer<typeof SmsBroadcastInSchema>;
export type EmailBroadcastIn = z.infer<typeof EmailBroadcastInSchema>;
export type NotificationPreviewIn = z.infer<typeof NotificationPreviewInSchema>;
export type NotificationPreviewOut = z.infer<typeof NotificationPreviewOutSchema>;
export type NotificationSender = z.infer<typeof NotificationSenderSchema>;
export type NotificationSenderList = z.infer<typeof NotificationSenderListSchema>;
export type NotificationBroadcast = z.infer<typeof NotificationBroadcastSchema>;
export type NotificationList = z.infer<typeof NotificationListSchema>;
export type SenderOtpOut = z.infer<typeof SenderOtpOutSchema>;
