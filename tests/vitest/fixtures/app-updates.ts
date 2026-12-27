import type {
  AppUpdateConfig,
  AppUpdateHistoryItem,
  AppUpdateHistoryOut,
  AppUpdateNotifyOut,
  AppUpdatePreviewOut,
} from "@/lib/api/app-update-schemas";

export const appUpdateConfig: AppUpdateConfig = {
  sms: { configured: true, provider: "texin", simulated: false, max_length: 1600 },
  in_app: { available: true },
  default_download_link: "https://broka.co.ke/download",
  message_max: 4000,
  title_max: 160,
  version_max: 32,
  max_audience: 100000,
  two_person_threshold: 1000,
};

export function appUpdatePreview(over: Partial<AppUpdatePreviewOut> = {}): AppUpdatePreviewOut {
  return {
    in_app: { reachable: 1234, allowed: true },
    sms: { reachable: 1100, allowed: true, configured: true, unit_price: { amount_minor: 29, currency: "KES" } },
    ...over,
  };
}

export function appUpdateNotify(over: Partial<AppUpdateNotifyOut> = {}): AppUpdateNotifyOut {
  return {
    ok: true,
    version: "2.4.0",
    download_link: "https://broka.co.ke/download",
    channels: ["in_app", "sms"],
    in_app: {
      published: true,
      communication_id: "comm-1",
      title: "BROKA 2.4.0 is ready",
      body: "Faster calls are here.\n\nDownload: https://broka.co.ke/download",
      deep_link: "https://broka.co.ke/download",
      status: "publishing",
      audience: 1234,
      published_at: null,
    },
    sms: {
      status: "queued",
      broadcast_id: "bcast-1",
      approval_id: null,
      approval_required: false,
      recipients: 1100,
      sms_segments: 1,
      estimated_cost: { amount_minor: 31900, currency: "KES" },
      message: "Faster calls are here.\nDownload: https://broka.co.ke/download",
    },
    request_fingerprint: "f".repeat(64),
    created_at: "2026-12-27T10:00:00Z",
    ...over,
  };
}

export function appUpdateHistoryItem(over: Partial<AppUpdateHistoryItem> = {}): AppUpdateHistoryItem {
  return {
    id: "hist-1",
    version: "2.4.0",
    title: "BROKA 2.4.0 is ready",
    message: "Faster calls are here.",
    download_link: "https://broka.co.ke/download",
    channels: ["in_app", "sms"],
    status: "sent",
    created_at: "2026-12-27T10:00:00Z",
    created_by: { name: "Founder" },
    in_app: {
      communication_id: "comm-1",
      status: "completed",
      audience_count: 1234,
      published_at: "2026-12-27T10:00:05Z",
      expires_at: null,
    },
    sms: {
      broadcast_id: "bcast-1",
      approval_id: null,
      status: "completed",
      recipient_count: 1100,
      sms_segments: 1,
      completed_at: "2026-12-27T10:05:00Z",
    },
    ...over,
  };
}

export function appUpdateHistory(over: Partial<AppUpdateHistoryOut> = {}): AppUpdateHistoryOut {
  return { items: [appUpdateHistoryItem()], total: 1, limit: 10, offset: 0, ...over };
}
