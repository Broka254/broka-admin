"use client";

import { AlertTriangle, CircleDashed, Clock, Coins, RefreshCw, Users } from "lucide-react";
import type { ReactNode } from "react";

import { useClientNow } from "@/hooks/use-client-now";
import type { NotificationChannel, NotificationPreviewOut, NotificationPurpose } from "@/lib/api/notification-schemas";
import { estimateDuration, formatCount, formatKenyaTime, formatMoneyMinor, inKenyaQuietHours, kenyaQuietHoursEnd, plural } from "@/lib/notifications/format";

type Props = {
  channel: NotificationChannel;
  purpose: NotificationPurpose;
  preview: NotificationPreviewOut | null;
  loading: boolean;
  error: string | null;
  waitingForPick: boolean;
  segments: number | null;
  includeUnverified: boolean;
  onIncludeUnverified?: (value: boolean) => void;
  onRefresh: () => void;
  footer: ReactNode;
  /** SMS only: when sending would start, and whether quiet hours hold it. */
  startsAt?: string | null;
  respectQuietHours?: boolean;
};

function Line({ label, value, tone }: { label: string; value: ReactNode; tone?: "muted" | "warn" }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <dt className={tone === "warn" ? "text-amber-200" : "text-slate-400"}>{label}</dt>
      <dd className="text-right font-mono tabular-nums text-slate-200">{value}</dd>
    </div>
  );
}

export function estimateCost(preview: NotificationPreviewOut | null, segments: number | null): string | null {
  if (!preview?.unit_price || !segments || !preview.count) return null;
  return formatMoneyMinor(preview.unit_price.amount_minor * segments * preview.count, preview.unit_price.currency);
}

export function SendSummary({
  channel, purpose, preview, loading, error, waitingForPick, segments, includeUnverified,
  onIncludeUnverified, onRefresh, footer, startsAt = null, respectQuietHours = true,
}: Props) {
  // The clock is read after mount only, so the server render and the first
  // client render agree.
  const now = useClientNow();
  const start = startsAt ? new Date(startsAt) : now;
  const heldUntil = start && channel === "sms" && respectQuietHours && inKenyaQuietHours(start) ? kenyaQuietHoursEnd(start) : null;
  const excluded = preview ? preview.excluded.restricted + preview.excluded.no_verified_contact + preview.excluded.no_consent : 0;
  const cost = channel === "sms" ? estimateCost(preview, segments) : null;
  const consentLabel = purpose === "marketing"
    ? "Have not agreed to offers"
    : "Unsubscribed from announcements";

  return (
    <aside className="nx-panel space-y-4 p-4 sm:p-5 lg:sticky lg:top-4" aria-label="Before you send">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-100">Before you send</h2>
        <button type="button" onClick={onRefresh} className="focus-ring inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white" disabled={loading || waitingForPick}>
          <RefreshCw size={12} className={loading ? "animate-spin" : undefined} aria-hidden="true" />Recount
        </button>
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-black/25 p-3" aria-live="polite">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500"><Users size={12} aria-hidden="true" />Will reach</p>
        {waitingForPick ? (
          <p className="mt-1 text-xs text-slate-400">Pick at least one person.</p>
        ) : loading && !preview ? (
          <p className="mt-1 flex items-center gap-2 text-xs text-slate-400"><CircleDashed size={13} className="animate-spin" aria-hidden="true" />Counting…</p>
        ) : error ? (
          <p role="alert" className="mt-1 text-xs text-rose-300">{error}</p>
        ) : preview ? (
          <>
            <p className="mt-1 font-mono text-3xl font-semibold tabular-nums text-white">{formatCount(preview.count)}</p>
            <p className="text-[11px] text-slate-400">{plural(preview.count, "person", "people")} {channel === "sms" ? "by SMS" : "by email"}{loading ? " · updating…" : ""}</p>
          </>
        ) : null}
      </div>

      {preview && !waitingForPick ? (
        <dl className="space-y-1.5">
          <Line label="Accounts in this audience" value={formatCount(preview.matched)} />
          {excluded ? (
            <>
              {preview.excluded.restricted ? <Line label="Suspended, flagged or low trust" value={`-${formatCount(preview.excluded.restricted)}`} /> : null}
              {preview.excluded.no_verified_contact ? (
                <Line label={channel === "sms" ? "No verified phone number" : "No verified email"} value={`-${formatCount(preview.excluded.no_verified_contact)}`} />
              ) : null}
              {preview.excluded.no_consent ? <Line label={consentLabel} value={`-${formatCount(preview.excluded.no_consent)}`} /> : null}
            </>
          ) : null}
          {preview.unmatched_count ? <Line label="Entries with no BROKA account" value={formatCount(preview.unmatched_count)} tone="warn" /> : null}
        </dl>
      ) : null}

      {preview && channel === "sms" && purpose === "announcement" && onIncludeUnverified && (preview.unverified_phones || includeUnverified) ? (
        <label className="flex items-start gap-2 rounded-xl border border-amber-300/20 bg-amber-300/[0.05] p-3 text-xs text-amber-100">
          <input type="checkbox" className="mt-0.5" checked={includeUnverified} onChange={(event) => onIncludeUnverified(event.target.checked)} />
          <span>
            Also text numbers that were never verified{preview.unverified_phones && !includeUnverified ? ` (+${formatCount(preview.unverified_phones)})` : ""}.
            <span className="mt-0.5 block text-amber-100/70">A number typed at sign-up without a code may belong to someone else. Use this only for service notices everyone must get.</span>
          </span>
        </label>
      ) : null}

      {preview && !waitingForPick && preview.count ? (
        <dl className="space-y-1.5 border-t border-white/[0.06] pt-3">
          {channel === "sms" ? (
            <Line label={`Cost${segments && segments > 1 ? ` (${segments} parts each)` : ""}`} value={cost ? `about ${cost}` : "Price not set"} />
          ) : null}
          <Line label="Time to send" value={estimateDuration(preview.count, preview.send_rate_per_minute)} />
        </dl>
      ) : null}

      {heldUntil ? (
        <p className="flex items-start gap-1.5 rounded-xl border border-cyan-300/20 bg-cyan-300/[0.06] p-3 text-xs text-cyan-100" role="status">
          <Clock size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{startsAt ? "Your start time is" : "It is now"} inside Kenya&rsquo;s quiet hours: these texts start {formatKenyaTime(heldUntil.toISOString())}.</span>
        </p>
      ) : null}

      {preview && !preview.allowed && preview.count > preview.max_audience ? (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-rose-300">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          The limit for one broadcast is {formatCount(preview.max_audience)} people.
        </p>
      ) : null}

      {preview?.sample.length && !waitingForPick ? (
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Some of the people it goes to</p>
          <ul className="mt-1.5 space-y-1">
            {preview.sample.slice(0, 5).map((person, index) => (
              <li key={`${person.contact}-${index}`} className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate text-slate-200">{person.name}</span>
                <span className="shrink-0 truncate font-mono text-[11px] text-slate-500">{person.contact}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex items-start gap-1.5 text-[11px] leading-5 text-slate-500">
        {channel === "sms" ? <Clock size={12} className="mt-1 shrink-0" aria-hidden="true" /> : <Coins size={12} className="mt-1 shrink-0" aria-hidden="true" />}
        <span>
          {channel === "sms"
            ? "Texts are not sent between 21:00 and 07:00 Kenya time: they wait for the morning."
            : "Emails go only to verified addresses, and every one carries a one-click unsubscribe link."}
        </span>
      </div>

      <div className="space-y-2 border-t border-white/[0.06] pt-3">{footer}</div>
    </aside>
  );
}
