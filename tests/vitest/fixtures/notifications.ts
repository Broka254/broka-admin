import type {
  NotificationBroadcast,
  NotificationConfig,
  NotificationPreviewOut,
  NotificationSender,
  Recipient,
} from "@/lib/api/notification-schemas";

export const config: NotificationConfig = {
  sms: {
    configured: true, provider: "texin", simulated: false, per_minute: 300, max_length: 1600,
    opt_out_line: "Stop offers: broka.co.ke/store/account/notifications", gsm7_only: true,
  },
  email: { configured: true, unsubscribe_ready: true, per_minute: 240, default_sender: "Broka Admin <admin@broka.co.ke>" },
  quiet_hours: { start: "21:00", end: "07:00", timezone: "Africa/Nairobi" },
  max_audience: 100000,
  max_contacts: 2000,
  max_schedule_days: 30,
  placeholders: ["{first_name}"],
};

export const defaultSender: NotificationSender = {
  id: "default", email: "admin@broka.co.ke", display_name: "Broka Admin", from_header: "Broka Admin <admin@broka.co.ke>",
  reply_to: "admin@broka.co.ke", is_default: true, verified_at: null, added_by: null, domain_status: "verified",
};

export const marketingSender: NotificationSender = {
  id: "8b0d5c3e-1111-4222-8333-944455556666", email: "marketing@example.com", display_name: "BROKA Marketing",
  from_header: "BROKA Marketing <marketing@example.com>", reply_to: "marketing@example.com", is_default: false,
  verified_at: "2026-12-20T09:00:00Z", added_by: "Founder", domain_status: "not_found",
};

export function preview(over: Partial<NotificationPreviewOut> = {}): NotificationPreviewOut {
  return {
    count: 1234, matched: 1500,
    excluded: { restricted: 16, no_verified_contact: 200, no_consent: 50 },
    unverified_phones: 180, unmatched: [], unmatched_count: 0,
    sample: [{ name: "Alice Wanjiru", contact: "+254700000001" }],
    max_audience: 100000, allowed: true, send_rate_per_minute: 300,
    unit_price: { amount_minor: 29, currency: "KES" },
    ...over,
  };
}

export function broadcast(over: Partial<NotificationBroadcast> = {}): NotificationBroadcast {
  return {
    id: "3f2a9c10-aaaa-4bbb-8ccc-0123456789ab", channel: "sms", purpose: "announcement", subject: null,
    preview: "Hello", body: "Hello",
    audience: { kind: "all", description: "All eligible users", contact_count: 0, include_unverified: false },
    sender_email: null, sender_name: null, status: "sending", failure_reason: null, queue_complete: true,
    recipient_count: 4, scheduled_for: null, respect_quiet_hours: true,
    created_at: "2026-12-22T08:00:00Z", updated_at: "2026-12-22T08:01:00Z", completed_at: null, cancelled_at: null,
    created_by: { name: "Founder" }, cancelled_by: null, sms_segments: 1,
    estimated_cost: { amount_minor: 116, currency: "KES" },
    delivery: {
      total: 4, pending: 2, sent: 2, delivered: 0, failed: 0, skipped: 0, cancelled: 0,
      by_status: { accepted: 2, pending: 2 }, reasons: {}, waiting: { due: 2 }, next_attempt_at: "2026-12-22T08:01:00Z",
    },
    ...over,
  };
}

export function recipient(over: Partial<Recipient> = {}): Recipient {
  return {
    key: "+254700000001", matched_by: null, name: "Alice Wanjiru", phone: "+254700000001", phone_verified: true,
    email: "alice@example.com", email_verified: true, reachable: true, reason: null, ...over,
  };
}
