import type { Tone } from "@/components/ui/primitives";
import type { BroadcastStatus, DomainStatus, NotificationBroadcast, NotificationPurpose } from "@/lib/api/notification-schemas";

// Words the Notifications workspace uses for what the backend reports.

export const STATUS_META: Record<BroadcastStatus, { label: string; tone: Tone; active: boolean }> = {
  scheduled: { label: "Scheduled", tone: "info", active: true },
  queuing: { label: "Preparing", tone: "info", active: true },
  queued: { label: "Queued", tone: "info", active: true },
  sending: { label: "Sending", tone: "warning", active: true },
  completed: { label: "Finished", tone: "success", active: false },
  cancelled: { label: "Stopped", tone: "neutral", active: false },
  failed: { label: "Failed", tone: "danger", active: false },
};

export const PURPOSE_META: Record<NotificationPurpose, { label: string; short: string; detail: string }> = {
  announcement: {
    label: "Announcement",
    short: "Announcement",
    detail: "Service information every user may need: a new feature, a policy change, planned downtime, a security notice.",
  },
  marketing: {
    label: "Promotion",
    short: "Promotion",
    detail: "Offers, discounts and campaigns. Sent only to people who agreed to receive offers, as BROKA promises its users.",
  },
};

// Why a delivery was not sent, or failed - in plain words.
const REASONS: Record<string, string> = {
  opted_out: "Turned offers off",
  unsubscribed: "Unsubscribed",
  phone_unverified: "Number not verified",
  email_unverified: "Email not verified",
  no_phone: "No usable phone number",
  no_email: "No email address",
  account_suspended: "Account suspended",
  account_restricted: "Account flagged or restricted",
  no_account: "Account deleted",
  campaign_cancelled: "Broadcast stopped",
  campaign_failed: "Broadcast failed",
  too_old: "Not sent within 72 hours",
  retry_exhausted: "Provider kept failing",
  provider_rejected: "Provider refused the number",
  outcome_unknown: "No answer from the provider",
  not_configured: "Channel not configured",
  sender_removed: "Sender was removed",
  sender_refused: "Provider refused the sender",
  rejected: "Provider refused the message",
  provider_limit: "Provider rate limit",
  invalid_content: "Nothing sendable in the text",
  carrier_failed: "Carrier could not deliver",
  carrier_rejected: "Carrier rejected it",
  quiet_hours: "Waiting for 07:00",
  expired: "Expired",
  failed: "Failed",
  skipped: "Skipped",
};

export function reasonLabel(reason: string | null | undefined): string {
  if (!reason) return "—";
  return REASONS[reason] ?? reason.replaceAll("_", " ");
}

// Why the whole broadcast stopped.
const FAILURE_REASONS: Record<string, string> = {
  sender_refused: "The email provider refused the sender. Verify the sender's domain with the provider, then send again.",
  sender_removed: "The sender was removed while the broadcast was sending.",
  not_configured: "The channel is not configured on the server.",
  provider_rejecting: "The provider refused the first 50 messages and accepted none, so the rest were not sent. Check the provider account (key, balance, sender ID).",
};

export function failureReasonLabel(reason: string | null | undefined): string | null {
  if (!reason) return null;
  return FAILURE_REASONS[reason] ?? reason.replaceAll("_", " ");
}

export const LOOKUP_REASONS: Record<string, string> = {
  suspended: "Suspended",
  restricted: "Flagged or restricted",
  no_phone: "No phone number",
  phone_unverified: "Number not verified",
  not_opted_in: "Has not agreed to offers",
  no_email: "No email address",
  email_unverified: "Email not verified",
  unsubscribed: "Unsubscribed",
};

export const DOMAIN_META: Record<DomainStatus, { label: string; tone: Tone; help: string }> = {
  verified: { label: "Domain verified", tone: "success", help: "The email provider sends from this domain." },
  partial: { label: "Partly verified", tone: "warning", help: "The email provider reports the domain as only partly verified. Check its DNS records there." },
  pending: { label: "Domain pending", tone: "warning", help: "The email provider has not finished verifying this domain. Emails from it will be refused until it does." },
  failed: { label: "Domain failed", tone: "danger", help: "The email provider could not verify this domain's DNS records. Emails from it will be refused." },
  not_found: { label: "Domain not set up", tone: "danger", help: "Add and verify this exact domain with the email provider, or every email from it will be refused." },
  unknown: { label: "Domain not checked", tone: "neutral", help: "The email provider key cannot list domains (a sending-only key), so the domain could not be checked. Send a test first." },
};

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-KE").format(value);
}

export function plural(count: number, one: string, many: string): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

/** "about 4 minutes" for `count` sends at `perMinute`. */
export function estimateDuration(count: number, perMinute: number): string {
  if (count <= 0 || perMinute <= 0) return "—";
  const minutes = count / perMinute;
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `about ${Math.ceil(minutes)} minute${Math.ceil(minutes) === 1 ? "" : "s"}`;
  const hours = minutes / 60;
  return `about ${hours < 10 ? hours.toFixed(1).replace(/\.0$/, "") : Math.round(hours)} hours`;
}

export function formatMoneyMinor(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  return `${currency} ${new Intl.NumberFormat("en-KE", { minimumFractionDigits: major % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(major)}`;
}

/** The date and time in Kenya, e.g. "Mon 23 Dec, 09:00". */
export function formatKenyaTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-KE", {
    weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
    hour12: false, timeZone: "Africa/Nairobi",
  }).format(date) + " EAT";
}

export function progressOf(broadcast: NotificationBroadcast): { done: number; total: number; percent: number } {
  const total = Math.max(broadcast.delivery.total, broadcast.recipient_count);
  const done = broadcast.delivery.total - broadcast.delivery.pending;
  return { done, total, percent: total ? Math.min(100, Math.round((done / total) * 100)) : 0 };
}

export function isActive(status: BroadcastStatus): boolean {
  return STATUS_META[status].active;
}

/** Split pasted text into entries: commas, semicolons, new lines, tabs. */
export function splitPasted(text: string): string[] {
  return text.split(/[\n,;\t]+/).map((entry) => entry.trim()).filter(Boolean);
}

// Kenya's quiet hours (backend api/core/nudge_templates.py): no text goes out
// between 21:00 and 07:00 EAT. EAT is UTC+3 all year.
const EAT_OFFSET_MS = 3 * 3_600_000;

export function inKenyaQuietHours(date: Date): boolean {
  const hour = new Date(date.getTime() + EAT_OFFSET_MS).getUTCHours();
  return hour >= 21 || hour < 7;
}

/** 07:00 EAT after `date` when `date` falls in quiet hours, else `date`. */
export function kenyaQuietHoursEnd(date: Date): Date {
  if (!inKenyaQuietHours(date)) return date;
  const local = new Date(date.getTime() + EAT_OFFSET_MS);
  const morning = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 7);
  const next = local.getUTCHours() >= 21 ? morning + 86_400_000 : morning;
  return new Date(next - EAT_OFFSET_MS);
}

const RETRY_WAITS = new Set(["provider_unavailable", "timeout", "circuit_open", "connect_error", "send_error", "internal_error", "no_message_id", "rate_limited"]);

/** What the dashboard says about a broadcast that has texts or emails still waiting. */
export function waitingNote(broadcast: NotificationBroadcast, now: Date = new Date()): { tone: "info" | "warning"; text: string } | null {
  const { waiting, next_attempt_at: next, pending } = broadcast.delivery;
  if (!pending) return null;
  if (broadcast.status === "scheduled") return { tone: "info", text: `Starts ${formatKenyaTime(broadcast.scheduled_for)}.` };
  if (waiting.quiet_hours) {
    return { tone: "info", text: `Held for Kenya's quiet hours (21:00–07:00): ${formatCount(waiting.quiet_hours)} ${waiting.quiet_hours === 1 ? "text starts" : "texts start"} ${formatKenyaTime(next)}.` };
  }
  // Not picked up yet, but it is night in Kenya: say when they will go
  // rather than "sending".
  if (broadcast.channel === "sms" && broadcast.respect_quiet_hours && inKenyaQuietHours(now) && (waiting.due ?? 0) > 0) {
    return { tone: "info", text: `It is quiet hours in Kenya (21:00–07:00): these texts start ${formatKenyaTime(kenyaQuietHoursEnd(now).toISOString())}.` };
  }
  if (waiting.provider_limit) {
    return { tone: "warning", text: `The email provider asked us to slow down. Next try ${formatKenyaTime(next)}.` };
  }
  const retrying = Object.entries(waiting).filter(([reason]) => RETRY_WAITS.has(reason)).reduce((sum, [, count]) => sum + count, 0);
  if (retrying) {
    return { tone: "warning", text: `${formatCount(retrying)} could not be handed to the provider yet and will be retried. Next try ${formatKenyaTime(next)}.` };
  }
  if (!broadcast.queue_complete) return { tone: "info", text: "Preparing the audience: delivery starts within a minute." };
  const handled = broadcast.delivery.sent + broadcast.delivery.failed + broadcast.delivery.skipped;
  return handled
    ? { tone: "info", text: "Sending: the rest go out continuously, a few every second." }
    : { tone: "info", text: "Queued: sending starts within about 30 seconds." };
}
