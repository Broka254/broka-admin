import { describe, expect, it } from "vitest";

import {
  EmailBroadcastInSchema,
  NotificationAudienceSchema,
  NotificationBroadcastSchema,
  NotificationPreviewInSchema,
  RecipientLookupInSchema,
  SenderRequestInSchema,
  SenderVerifyInSchema,
  SmsBroadcastInSchema,
  unknownPlaceholders,
} from "@/lib/api/notification-schemas";
import { broadcast } from "./fixtures/notifications";

describe("notification audience contracts", () => {
  it("accepts all users and people picked by phone number or email", () => {
    expect(NotificationAudienceSchema.parse({ kind: "all" })).toEqual({ kind: "all" });
    expect(NotificationAudienceSchema.parse({ kind: "all", include_unverified: true })).toEqual({ kind: "all", include_unverified: true });
    expect(NotificationAudienceSchema.parse({ kind: "selected", contacts: ["+254712345678", "jane@example.com"] }))
      .toEqual({ kind: "selected", contacts: ["+254712345678", "jane@example.com"] });
  });

  it.each([
    { kind: "selected" },
    { kind: "selected", contacts: [] },
    { kind: "all", contacts: ["+254712345678"] },
    { kind: "selected", user_id: "not-allowed" },
    { kind: "selected", user_ids: ["a"] },
    { kind: "selected", search: "alice" },
    { kind: "selected", contacts: Array.from({ length: 2001 }, (_, index) => `+2547000${String(index).padStart(5, "0")}`) },
  ])("refuses an invalid audience %j", (audience) => {
    expect(NotificationAudienceSchema.safeParse(audience).success).toBe(false);
  });

  it("requires a channel, a purpose and a valid audience for a preview", () => {
    expect(NotificationPreviewInSchema.safeParse({ channel: "sms", purpose: "announcement", audience: { kind: "all" } }).success).toBe(true);
    expect(NotificationPreviewInSchema.safeParse({ channel: "sms", audience: { kind: "all" } }).success).toBe(false);
    expect(NotificationPreviewInSchema.safeParse({ channel: "push", purpose: "announcement", audience: { kind: "all" } }).success).toBe(false);
  });

  it("looks people up by a search or a list, never both", () => {
    expect(RecipientLookupInSchema.safeParse({ channel: "sms", purpose: "announcement", query: "al" }).success).toBe(true);
    expect(RecipientLookupInSchema.safeParse({ channel: "sms", purpose: "announcement", contacts: ["0712345678"] }).success).toBe(true);
    expect(RecipientLookupInSchema.safeParse({ channel: "sms", purpose: "announcement", query: "a" }).success).toBe(false);
    expect(RecipientLookupInSchema.safeParse({ channel: "sms", purpose: "announcement" }).success).toBe(false);
    expect(RecipientLookupInSchema.safeParse({ channel: "sms", purpose: "announcement", query: "al", contacts: ["x"] }).success).toBe(false);
  });
});

describe("notification message contracts", () => {
  it("accepts {first_name} and refuses any other placeholder", () => {
    expect(unknownPlaceholders("Hi {first_name}, {name} and {Name }")).toEqual(["{name}", "{Name }"]);
    expect(SmsBroadcastInSchema.safeParse({ message: "Hi {first_name}", audience: { kind: "all" }, purpose: "announcement" }).success).toBe(true);
    expect(SmsBroadcastInSchema.safeParse({ message: "Hi {name}", audience: { kind: "all" }, purpose: "announcement" }).success).toBe(false);
  });

  it("accepts a schedule only as an ISO time with an offset", () => {
    const base = { message: "Hi", audience: { kind: "all" }, purpose: "announcement" };
    expect(SmsBroadcastInSchema.safeParse({ ...base, scheduled_for: "2026-12-24T06:00:00.000Z" }).success).toBe(true);
    expect(SmsBroadcastInSchema.safeParse({ ...base, scheduled_for: "tomorrow" }).success).toBe(false);
  });

  it("accepts an arbitrary verified sender domain and refuses header injection", () => {
    const base = { subject: "Hello", message: "A message", audience: { kind: "all" }, purpose: "marketing" };
    expect(EmailBroadcastInSchema.safeParse({ ...base, sender: "marketing@example.com" }).success).toBe(true);
    expect(EmailBroadcastInSchema.safeParse({ ...base, sender: "marketing@broka.com" }).success).toBe(true);
    expect(EmailBroadcastInSchema.safeParse({ ...base, sender: "Admin <admin@broka.co.ke>" }).success).toBe(false);
    expect(EmailBroadcastInSchema.safeParse({ ...base, subject: "Hello\nBcc: x@y.z" }).success).toBe(false);
    expect(EmailBroadcastInSchema.safeParse({ ...base, from: "admin@broka.co.ke" }).success).toBe(false);
  });

  it("validates sender names and verification codes", () => {
    expect(SenderRequestInSchema.safeParse({ email: "news@example.com", display_name: "BROKA News" }).success).toBe(true);
    expect(SenderRequestInSchema.safeParse({ email: "news@example.com", display_name: "Bank <ceo@bank.example>" }).success).toBe(false);
    expect(SenderRequestInSchema.safeParse({ email: "news@example.com", display_name: "A, B" }).success).toBe(false);
    expect(SenderVerifyInSchema.safeParse({ email: "news@example.com", code: "123456" }).success).toBe(true);
    expect(SenderVerifyInSchema.safeParse({ email: "news@example.com", code: "12ab56" }).success).toBe(false);
  });

  it("parses a broadcast exactly as the backend describes it", () => {
    expect(NotificationBroadcastSchema.safeParse(broadcast()).success).toBe(true);
    expect(NotificationBroadcastSchema.safeParse({ ...broadcast(), status: "queued_somewhere" }).success).toBe(false);
    expect(NotificationBroadcastSchema.safeParse({ ...broadcast(), surprise: true }).success).toBe(false);
  });
});
