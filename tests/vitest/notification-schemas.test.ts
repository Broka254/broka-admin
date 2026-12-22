import { describe, expect, it } from "vitest";

import {
  EmailBroadcastInSchema,
  NotificationAudienceSchema,
  NotificationPreviewInSchema,
  SenderVerifyInSchema,
  SmsBroadcastInSchema,
} from "@/lib/api/notification-schemas";

describe("notification audience contracts", () => {
  it("accepts all users and contact-based selected audiences", () => {
    expect(NotificationAudienceSchema.parse({ kind: "all" })).toEqual({ kind: "all" });
    expect(NotificationAudienceSchema.parse({
      kind: "selected", phone: "+254712345678", name: "Wanjiru", email: "person@example.com",
    })).toMatchObject({ kind: "selected", phone: "+254712345678" });
  });

  it.each([
    { kind: "selected" },
    { kind: "all", search: "alice" },
    { kind: "selected", user_id: "not-allowed" },
    { kind: "selected", email: "not-an-email" },
  ])("refuses an invalid audience %j", (value) => {
    expect(NotificationAudienceSchema.safeParse(value).success).toBe(false);
  });

  it("requires a channel and a valid audience for preview", () => {
    expect(NotificationPreviewInSchema.safeParse({
      channel: "sms", audience: { kind: "all" },
    }).success).toBe(true);
    expect(NotificationPreviewInSchema.safeParse({
      channel: "sms", audience: { kind: "selected" },
    }).success).toBe(false);
  });
});

describe("notification message contracts", () => {
  it("accepts an arbitrary verified sender domain", () => {
    expect(EmailBroadcastInSchema.safeParse({
      subject: "Hello", message: "A message", sender: "marketing@example.com",
      audience: { kind: "all" },
    }).success).toBe(true);
  });

  it("refuses sender header injection and unsupported fields", () => {
    expect(EmailBroadcastInSchema.safeParse({
      subject: "Hello", message: "A message", sender: "Name <marketing@example.com>",
      audience: { kind: "all" },
    }).success).toBe(false);
    expect(SmsBroadcastInSchema.safeParse({
      message: "Hello", audience: { kind: "all" }, user_ids: ["not-allowed"],
    }).success).toBe(false);
  });

  it("requires an OTP code for sender verification", () => {
    expect(SenderVerifyInSchema.safeParse({ email: "marketing@example.com" }).success).toBe(false);
    expect(SenderVerifyInSchema.safeParse({ email: "marketing@example.com", code: "123456" }).success).toBe(true);
  });
});
