import { describe, expect, it } from "vitest";

import {
  estimateDuration, formatMoneyMinor, inKenyaQuietHours, kenyaQuietHoursEnd, splitPasted, waitingNote,
} from "@/lib/notifications/format";
import { analyseSms, smsSegments, toGsm7 } from "@/lib/notifications/sms";
import { broadcast } from "./fixtures/notifications";

const options = { marketing: false, optOutLine: "Stop offers: broka.co.ke/store/account/notifications", gsm7Only: true };

describe("SMS meter (mirrors api/core/sms.py)", () => {
  it("maps typographic punctuation to ASCII and drops what GSM-7 cannot carry", () => {
    expect(toGsm7("“Karibu” – it’s here 🎉 café")).toBe('"Karibu" - it\'s here  caf');
    const analysis = analyseSms("Sale 🎉 at the café", options);
    expect(analysis.removed).toEqual(["🎉", "é"]);
    expect(analysis.sentText).toBe("Sale  at the caf");
  });

  it("counts 160 characters as one part and 153 per part after that", () => {
    expect(smsSegments("a".repeat(160))).toBe(1);
    expect(smsSegments("a".repeat(161))).toBe(2);
    expect(smsSegments("a".repeat(306))).toBe(2);
    expect(smsSegments("a".repeat(307))).toBe(3);
    // Extension characters take two septets.
    expect(smsSegments("[".repeat(80))).toBe(1);
    expect(smsSegments("[".repeat(81))).toBe(2);
  });

  it("bills Unicode as UCS-2 when the provider takes it as written", () => {
    const text = "Habari 👋 ".repeat(8);
    const analysis = analyseSms(text, { ...options, gsm7Only: false });
    expect(analysis.removed).toEqual([]);
    expect(analysis.segments).toBe(2);
  });

  it("estimates with a typical name and ends a promotion with the opt-out line", () => {
    const analysis = analyseSms("Hi {first_name}, 10% off", { ...options, marketing: true });
    expect(analysis.personalised).toBe(true);
    expect(analysis.sentText).toBe(`Hi Wanjiku, 10% off\n${options.optOutLine}`);
  });
});

describe("notification formatting", () => {
  it("estimates how long a broadcast takes at the configured pace", () => {
    expect(estimateDuration(50, 300)).toBe("under a minute");
    expect(estimateDuration(1200, 300)).toBe("about 4 minutes");
    expect(estimateDuration(36000, 300)).toBe("about 2 hours");
  });

  it("knows Kenya's quiet hours and when they end, whatever the browser's timezone", () => {
    // 20:59 EAT = 17:59Z; 21:00 EAT = 18:00Z; 06:59 EAT = 03:59Z.
    expect(inKenyaQuietHours(new Date("2026-12-22T17:59:00Z"))).toBe(false);
    expect(inKenyaQuietHours(new Date("2026-12-22T18:00:00Z"))).toBe(true);
    expect(inKenyaQuietHours(new Date("2026-12-23T03:59:00Z"))).toBe(true);
    expect(kenyaQuietHoursEnd(new Date("2026-12-22T21:30:00Z")).toISOString()).toBe("2026-12-23T04:00:00.000Z");
    expect(kenyaQuietHoursEnd(new Date("2026-12-23T01:00:00Z")).toISOString()).toBe("2026-12-23T04:00:00.000Z");
    expect(kenyaQuietHoursEnd(new Date("2026-12-23T09:00:00Z")).toISOString()).toBe("2026-12-23T09:00:00.000Z");
  });

  it("explains why a broadcast is still waiting", () => {
    const held = broadcast({ delivery: { ...broadcast().delivery, pending: 3, waiting: { quiet_hours: 3 }, next_attempt_at: "2026-12-23T04:00:00Z" } });
    expect(waitingNote(held)?.text).toMatch(/quiet hours.*3 texts start Wed, 23 Dec, 07:00 EAT/);
    const limited = broadcast({ delivery: { ...broadcast().delivery, pending: 1, waiting: { provider_limit: 1 } } });
    expect(waitingNote(limited)?.tone).toBe("warning");
    expect(waitingNote(broadcast({ delivery: { ...broadcast().delivery, pending: 0 } }))).toBeNull();
    // Not picked up yet at 23:00 EAT: when they will go, not "sending".
    const night = new Date("2026-12-22T20:00:00Z");
    const fresh = broadcast({ delivery: { ...broadcast().delivery, sent: 0, pending: 4, waiting: { due: 4 } } });
    expect(waitingNote(fresh, night)?.text).toMatch(/quiet hours.*start Wed, 23 Dec, 07:00 EAT/);
    expect(waitingNote(fresh, new Date("2026-12-22T09:00:00Z"))?.text).toMatch(/^Queued/);
  });

  it("formats minor units as money and splits pasted lists", () => {
    expect(formatMoneyMinor(35786, "KES")).toBe("KES 357.86");
    expect(formatMoneyMinor(2900, "KES")).toBe("KES 29");
    expect(splitPasted("0712345678, +254 733 000 111\njane@example.com;\t\n")).toEqual(["0712345678", "+254 733 000 111", "jane@example.com"]);
  });
});
