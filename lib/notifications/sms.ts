// How an SMS bills, computed as the administrator types. Mirrors the backend
// (api/core/sms.py sms_to_gsm7 / sms_segments, and api/domains/
// admin_notifications/content.py): Texin is handed GSM-7 only, so typographic
// punctuation becomes ASCII and every other non-ASCII character - emoji,
// accented letters - is dropped before sending. The backend's figure is the
// one billed; this one is for the composer.

const UNICODE_FALLBACKS: Record<string, string> = {
  "\u2018": "'", "\u2019": "'", "\u201a": "'", "\u201b": "'",
  "\u201c": '"', "\u201d": '"', "\u201e": '"', "\u201f": '"',
  "\u00ab": '"', "\u00bb": '"',
  "\u2013": "-", "\u2014": "-", "\u2212": "-",
  "\u2026": "...", "\u2022": "*", "\u00b7": "*",
  "\u00a0": " ", "\u2007": " ", "\u202f": " ",
  "\u2713": "v", "\u2714": "v", "\u2717": "x", "\u2718": "x",
};
const GSM7_EXTENSION = new Set(["[", "]", "{", "}", "|", "^", "\\", "€", "~"]);
// A typical name in place of {first_name} for the estimate (the backend's
// ESTIMATE_NAME).
export const ESTIMATE_NAME = "Wanjiku";
const FIRST_NAME = "{first_name}";

export function toGsm7(text: string): string {
  let out = "";
  for (const ch of text) {
    const fallback = UNICODE_FALLBACKS[ch];
    if (fallback !== undefined) out += fallback;
    else if (ch.charCodeAt(0) < 128 && ch.length === 1) out += ch;
  }
  return out;
}

function gsm7Segments(text: string): number {
  let septets = 0;
  for (const ch of text) septets += GSM7_EXTENSION.has(ch) ? 2 : 1;
  return septets <= 160 ? 1 : Math.ceil(septets / 153);
}

/** Billable segments of the text as handed to the provider. */
export function smsSegments(text: string): number {
  if (!text) return 1;
  if (toGsm7(text) !== text) {
    // UCS-2: 70 UTF-16 units in one SMS, 67 per part; an emoji is two.
    const units = text.length;
    return units <= 70 ? 1 : Math.ceil(units / 67);
  }
  return gsm7Segments(text);
}

export type SmsAnalysis = {
  /** What one recipient receives, with a typical name filled in. */
  sentText: string;
  characters: number;
  segments: number;
  /** Characters the provider cannot carry, removed before sending. */
  removed: string[];
  personalised: boolean;
  /** Characters left before the next segment starts (GSM-7 only). */
  remainingInSegment: number | null;
};

export function analyseSms(body: string, options: { marketing: boolean; optOutLine: string; gsm7Only: boolean }): SmsAnalysis {
  let text = body.replaceAll(FIRST_NAME, ESTIMATE_NAME).trim();
  if (options.marketing && text) text = `${text}\n${options.optOutLine}`;
  const removed = options.gsm7Only
    ? [...new Set([...text].filter((ch) => ch.codePointAt(0)! >= 128 && toGsm7(ch) === ""))]
    : [];
  const sentText = options.gsm7Only ? toGsm7(text) : text;
  const segments = smsSegments(sentText);
  let remainingInSegment: number | null = null;
  if (toGsm7(sentText) === sentText) {
    let septets = 0;
    for (const ch of sentText) septets += GSM7_EXTENSION.has(ch) ? 2 : 1;
    remainingInSegment = segments === 1 ? 160 - septets : segments * 153 - septets;
  }
  return {
    sentText,
    characters: [...sentText].length,
    segments,
    removed,
    personalised: body.includes(FIRST_NAME),
    remainingInSegment,
  };
}
