import { describe, expect, it } from "vitest";

import {
  AppUpdateConfigSchema,
  AppUpdateHistoryOutSchema,
  AppUpdateNotifyInSchema,
  AppUpdateNotifyOutSchema,
  AppUpdatePreviewInSchema,
  AppUpdatePreviewOutSchema,
  appUpdateLinkError,
} from "@/lib/api/app-update-schemas";
import { appUpdateConfig, appUpdateHistory, appUpdateNotify, appUpdatePreview } from "./fixtures/app-updates";

const base = {
  message: "Faster calls are here.",
  channels: ["in_app", "sms"],
  include_download_link: true,
};

describe("app update request contracts", () => {
  it("accepts the message, channels and optional version, title and link", () => {
    expect(AppUpdateNotifyInSchema.parse(base)).toEqual(base);
    expect(AppUpdateNotifyInSchema.parse({
      ...base, version: " v2.4.0 ", title: "  New build  ",
      download_link: " https://www.broka.co.ke/download ",
    })).toEqual({
      message: "Faster calls are here.", channels: ["in_app", "sms"], include_download_link: true,
      version: "2.4.0", title: "New build", download_link: "https://www.broka.co.ke/download",
    });
  });

  it("refuses empty or duplicate channels and unknown fields", () => {
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, channels: [] }).success).toBe(false);
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, channels: ["sms", "sms"] }).success).toBe(false);
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, channels: ["email"] }).success).toBe(false);
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, audience: { kind: "all" } }).success).toBe(false);
  });

  it("refuses placeholders and control characters in the message", () => {
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, message: "Hi {first_name}" }).success).toBe(false);
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, message: "Hi {name}" }).success).toBe(false);
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, message: "Bad\u0007bell" }).success).toBe(false);
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, message: "   " }).success).toBe(false);
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, title: "Hi {first_name}" }).success).toBe(false);
  });

  it("cleans the title to a single line and validates the version", () => {
    const parsed = AppUpdateNotifyInSchema.parse({ ...base, title: "Line one\nLine two", version: "V2.4.0-beta" });
    expect(parsed.title).toBe("Line one Line two");
    expect(parsed.version).toBe("2.4.0-beta");
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, version: "2.4.0 beta!" }).success).toBe(false);
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, version: "v" }).success).toBe(true);
  });

  it("allows only https://broka.co.ke download links", () => {
    expect(appUpdateLinkError("")).toBeNull();
    expect(appUpdateLinkError("https://broka.co.ke/download")).toBeNull();
    expect(appUpdateLinkError("https://www.broka.co.ke/download/android")).toBeNull();
    expect(appUpdateLinkError("http://broka.co.ke/download")).not.toBeNull();
    expect(appUpdateLinkError("https://evil.example/download")).not.toBeNull();
    expect(appUpdateLinkError("https://broka.co.ke.evil.example/download")).not.toBeNull();
    expect(appUpdateLinkError("https://admin:secret@broka.co.ke/download")).not.toBeNull();
    expect(appUpdateLinkError("not a url")).not.toBeNull();
    expect(AppUpdateNotifyInSchema.safeParse({ ...base, download_link: "https://evil.example/download" }).success).toBe(false);
    expect(AppUpdateNotifyInSchema.parse({ ...base, download_link: "" }).download_link).toBeUndefined();
  });

  it("requires at least one channel for a preview", () => {
    expect(AppUpdatePreviewInSchema.safeParse({ channels: ["in_app"] }).success).toBe(true);
    expect(AppUpdatePreviewInSchema.safeParse({ channels: [] }).success).toBe(false);
    expect(AppUpdatePreviewInSchema.safeParse({ channels: ["in_app"], purpose: "announcement" }).success).toBe(false);
  });
});

describe("app update response contracts", () => {
  it("accepts the config, preview, notify and history shapes", () => {
    expect(AppUpdateConfigSchema.parse(appUpdateConfig)).toEqual(appUpdateConfig);
    expect(AppUpdatePreviewOutSchema.parse(appUpdatePreview())).toEqual(appUpdatePreview());
    expect(AppUpdatePreviewOutSchema.parse({ in_app: null, sms: null })).toEqual({ in_app: null, sms: null });
    expect(AppUpdateNotifyOutSchema.parse(appUpdateNotify())).toEqual(appUpdateNotify());
    expect(AppUpdateHistoryOutSchema.parse(appUpdateHistory())).toEqual(appUpdateHistory());
  });

  it("accepts an approval-pending SMS part with no broadcast yet", () => {
    const pending = appUpdateNotify({
      sms: {
        status: "pending_approval", broadcast_id: null, approval_id: "apr-1", approval_required: true,
        recipients: 1500, sms_segments: null, estimated_cost: null, message: "Update",
      },
    });
    expect(AppUpdateNotifyOutSchema.parse(pending).sms?.approval_required).toBe(true);
  });

  it("accepts a history item awaiting approval and refuses an unknown status", () => {
    const pending = appUpdateHistory({
      items: [{
        ...appUpdateHistory().items[0],
        status: "pending_approval",
        sms: { broadcast_id: null, approval_id: "apr-1", status: "pending_approval", recipient_count: null, sms_segments: null, completed_at: null },
      }],
    });
    expect(AppUpdateHistoryOutSchema.parse(pending).items[0].status).toBe("pending_approval");
    expect(AppUpdateHistoryOutSchema.safeParse({
      ...appUpdateHistory(), items: [{ ...appUpdateHistory().items[0], status: "queued" }],
    }).success).toBe(false);
  });

  it("refuses a changed response shape", () => {
    expect(AppUpdateConfigSchema.safeParse({ ...appUpdateConfig, extra: true }).success).toBe(false);
    expect(AppUpdatePreviewOutSchema.safeParse({ in_app: { reachable: 1, allowed: true } }).success).toBe(false);
    expect(AppUpdateNotifyOutSchema.safeParse({ ...appUpdateNotify(), ok: false }).success).toBe(false);
  });
});
