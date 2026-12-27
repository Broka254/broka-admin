import { z } from "zod";

// Administrator "new app update" notifications (backend api/domains/app_updates).
// Requests are strict: the proxy forwards only these fields. Responses are
// strict too, so a backend that changes shape is reported instead of shown.

export const APP_UPDATE_CHANNELS = ["in_app", "sms"] as const;
export const AppUpdateChannelSchema = z.enum(APP_UPDATE_CHANNELS);
export type AppUpdateChannel = z.infer<typeof AppUpdateChannelSchema>;

export const APP_UPDATE_MESSAGE_MAX = 4_000;
export const APP_UPDATE_TITLE_MAX = 160;
export const APP_UPDATE_VERSION_MAX = 32;
export const APP_UPDATE_LINK_MAX = 512;

// The only hosts the same text may carry by SMS: the link goes to every phone.
const LINK_HOSTS = new Set(["broka.co.ke", "www.broka.co.ke"]);
const VERSION = /^[0-9A-Za-z][0-9A-Za-z._+-]{0,31}$/;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
// The announcement is shown in the app and texted; neither fills in a
// placeholder, so {first_name} would reach every phone as typed.
const PLACEHOLDER = /\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}/;

/** Why a download link is refused, or null when it is allowed. Mirrors the backend. */
export function appUpdateLinkError(value: string): string | null {
  if (!value) return null;
  if (value.length > APP_UPDATE_LINK_MAX) {
    return `The download link can be at most ${APP_UPDATE_LINK_MAX} characters`;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Enter a full https://broka.co.ke link";
  }
  if (url.protocol !== "https:" || !LINK_HOSTS.has(url.hostname) || url.username || url.password) {
    return "The download link must be an https://broka.co.ke address";
  }
  return null;
}

const channelsField = z.array(AppUpdateChannelSchema)
  .min(1, "Choose in-app, SMS or both")
  .max(2, "Choose in-app, SMS or both")
  .refine((values) => new Set(values).size === values.length, "Choose each channel once");

const versionField = z.string().trim()
  .max(APP_UPDATE_VERSION_MAX, `The version can be at most ${APP_UPDATE_VERSION_MAX} characters`)
  .transform((value) => value.replace(/^[vV]+/, ""))
  .refine((value) => !value || VERSION.test(value), "Use a version like 2.3.1 (letters, digits, dots, dashes)")
  .transform((value) => (value ? value : undefined))
  .optional();

const titleField = z.string().trim()
  .max(APP_UPDATE_TITLE_MAX, `The title can be at most ${APP_UPDATE_TITLE_MAX} characters`)
  .transform((value) => value.replace(/\s*[\r\n]+\s*/g, " ").trim())
  .refine((value) => !CONTROL.test(value), "The title contains characters that cannot be sent")
  .refine((value) => !PLACEHOLDER.test(value), "The title is not personalised; remove the {…} placeholder")
  .transform((value) => (value ? value : undefined))
  .optional();

const messageField = z.string().trim()
  .min(1, "Write the update message")
  .max(APP_UPDATE_MESSAGE_MAX, `The message can be at most ${APP_UPDATE_MESSAGE_MAX.toLocaleString()} characters`)
  .refine((value) => !CONTROL.test(value), "The message contains characters that cannot be sent")
  .refine((value) => !PLACEHOLDER.test(value), "The message is not personalised (it is shown in the app too); remove the {…} placeholder");

const linkField = z.string().trim()
  .refine((value) => appUpdateLinkError(value) === null, "The download link must be an https://broka.co.ke address")
  .transform((value) => (value ? value : undefined))
  .optional();

export const AppUpdatePreviewInSchema = z.object({
  channels: channelsField,
}).strict();

export const AppUpdateNotifyInSchema = z.object({
  version: versionField,
  title: titleField,
  message: messageField,
  channels: channelsField,
  include_download_link: z.boolean(),
  download_link: linkField,
}).strict();

export type AppUpdatePreviewIn = z.infer<typeof AppUpdatePreviewInSchema>;
export type AppUpdateNotifyIn = z.infer<typeof AppUpdateNotifyInSchema>;

const MoneySchema = z.object({
  amount_minor: z.number().int().nonnegative(),
  currency: z.string().min(3).max(3),
}).strict();

export const AppUpdateConfigSchema = z.object({
  sms: z.object({
    configured: z.boolean(),
    provider: z.string(),
    simulated: z.boolean(),
    max_length: z.number().int().positive(),
  }).strict(),
  in_app: z.object({ available: z.boolean() }).strict(),
  default_download_link: z.string(),
  message_max: z.number().int().positive(),
  title_max: z.number().int().positive(),
  version_max: z.number().int().positive(),
  max_audience: z.number().int().positive(),
  two_person_threshold: z.number().int().nonnegative(),
}).strict();

const ChannelReachSchema = z.object({
  reachable: z.number().int().nonnegative(),
  allowed: z.boolean(),
}).strict();

const SmsReachSchema = ChannelReachSchema.extend({
  configured: z.boolean(),
  unit_price: MoneySchema.nullable(),
}).strict();

export const AppUpdatePreviewOutSchema = z.object({
  in_app: ChannelReachSchema.nullable(),
  sms: SmsReachSchema.nullable(),
}).strict();

const InAppPartSchema = z.object({
  published: z.boolean(),
  communication_id: z.string().min(1),
  title: z.string(),
  body: z.string(),
  deep_link: z.string().nullable(),
  status: z.string(),
  audience: z.number().int().nonnegative(),
  published_at: z.string().nullable(),
}).strict();

const SmsPartSchema = z.object({
  status: z.string(),
  broadcast_id: z.string().nullable(),
  approval_id: z.string().nullable(),
  approval_required: z.boolean(),
  recipients: z.number().int().nonnegative(),
  sms_segments: z.number().int().positive().nullable(),
  estimated_cost: MoneySchema.nullable(),
  message: z.string(),
}).strict();

export const AppUpdateNotifyOutSchema = z.object({
  ok: z.literal(true),
  version: z.string().nullable(),
  download_link: z.string().nullable(),
  channels: z.array(AppUpdateChannelSchema),
  in_app: InAppPartSchema.nullable(),
  sms: SmsPartSchema.nullable(),
  request_fingerprint: z.string(),
  created_at: z.string(),
}).strict();

export const AppUpdateStatusSchema = z.enum(["sent", "sending", "pending_approval", "failed"]);
export type AppUpdateStatus = z.infer<typeof AppUpdateStatusSchema>;

export const AppUpdateHistoryItemSchema = z.object({
  id: z.string().min(1),
  version: z.string().nullable(),
  title: z.string().nullable(),
  message: z.string(),
  download_link: z.string().nullable(),
  channels: z.array(AppUpdateChannelSchema),
  status: AppUpdateStatusSchema,
  created_at: z.string().nullable(),
  created_by: z.object({ name: z.string() }).strict(),
  in_app: z.object({
    communication_id: z.string(),
    status: z.string(),
    audience_count: z.number().int().nonnegative().nullable(),
    published_at: z.string().nullable(),
    expires_at: z.string().nullable(),
  }).strict().nullable(),
  sms: z.object({
    broadcast_id: z.string().nullable(),
    approval_id: z.string().nullable(),
    status: z.string(),
    recipient_count: z.number().int().nonnegative().nullable(),
    sms_segments: z.number().int().positive().nullable(),
    completed_at: z.string().nullable(),
  }).strict().nullable(),
}).strict();

export const AppUpdateHistoryOutSchema = z.object({
  items: z.array(AppUpdateHistoryItemSchema),
  total: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
}).strict();

// Error codes the backend sends with X-Error-Code. The dashboard proxy relays
// a failure's message only when its code is one of these (or a security code).
export const APP_UPDATE_ERROR_CODES = [
  "idempotency_conflict", "idempotency_key_required", "audience_empty", "audience_too_large",
  "sms_not_configured", "sms_too_long", "sms_empty", "in_app_failed",
] as const;

export type AppUpdateConfig = z.infer<typeof AppUpdateConfigSchema>;
export type AppUpdatePreviewOut = z.infer<typeof AppUpdatePreviewOutSchema>;
export type AppUpdateNotifyOut = z.infer<typeof AppUpdateNotifyOutSchema>;
export type AppUpdateHistoryItem = z.infer<typeof AppUpdateHistoryItemSchema>;
export type AppUpdateHistoryOut = z.infer<typeof AppUpdateHistoryOutSchema>;
