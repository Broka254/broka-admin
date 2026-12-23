"use client";

import { AlertTriangle, ChevronLeft, ChevronRight, Clock, Copy, Mail, MessageSquareText, Octagon, X } from "lucide-react";
import { useId, useState } from "react";

import { useBroadcastActions } from "@/components/notifications/broadcast-progress";
import type { ComposerDraft } from "@/components/notifications/composer";
import { BodyPortal, Notice, ProgressBar, Stat, dangerButton, secondaryButton } from "@/components/notifications/ui";
import { Segmented } from "@/components/intelligence/visuals";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { RelativeTime } from "@/components/ui/relative-time";
import { useFocusTrap } from "@/hooks/use-focus-trap";
import { useNotificationDetail, useNotificationRecipients } from "@/hooks/use-notifications";
import {
  PURPOSE_META, STATUS_META, failureReasonLabel, formatCount, formatKenyaTime, formatMoneyMinor,
  isActive, progressOf, reasonLabel, waitingNote,
} from "@/lib/notifications/format";

const PAGE = 25;
const OUTCOME: Record<string, { label: string; tone: string }> = {
  pending: { label: "Waiting", tone: "text-slate-300" },
  sending: { label: "Sending", tone: "text-slate-300" },
  accepted: { label: "Sent", tone: "text-emerald-300" },
  simulated: { label: "Logged (test server)", tone: "text-emerald-300" },
  delivered: { label: "Delivered", tone: "text-emerald-200" },
  opened: { label: "Opened", tone: "text-emerald-200" },
  failed: { label: "Failed", tone: "text-rose-300" },
  expired: { label: "Expired", tone: "text-rose-300" },
  skipped: { label: "Not sent", tone: "text-amber-200" },
  cancelled: { label: "Stopped", tone: "text-slate-400" },
};

export function BroadcastDrawer({ id, onClose, onDuplicate }: {
  id: string; onClose: () => void; onDuplicate: (draft: ComposerDraft) => void;
}) {
  const titleId = useId();
  const detail = useNotificationDetail(id);
  const broadcast = detail.data;
  const [state, setState] = useState<"" | "sent" | "pending" | "failed" | "skipped" | "cancelled">("");
  const [offset, setOffset] = useState(0);
  const live = Boolean(broadcast && isActive(broadcast.status));
  const recipients = useNotificationRecipients(id, { state: state || undefined, offset, limit: PAGE }, live);
  const actions = useBroadcastActions(broadcast);
  // The stop confirmation keeps focus while it is open.
  const ref = useFocusTrap<HTMLDivElement>(!actions.confirming, onClose);

  return (
    <BodyPortal>
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/60 backdrop-blur-[2px]" aria-label="Close details" onClick={onClose} tabIndex={-1} />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className="drawer-panel relative flex h-full w-full max-w-[720px] flex-col border-l border-white/[0.08] bg-[#080a16] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            {broadcast?.channel === "email"
              ? <Mail size={18} className="mt-0.5 shrink-0 text-[#a895ff]" aria-hidden="true" />
              : <MessageSquareText size={18} className="mt-0.5 shrink-0 text-cyan-300" aria-hidden="true" />}
            <div className="min-w-0">
              <h2 id={titleId} className="truncate font-display text-base font-semibold text-white">
                {broadcast ? broadcast.subject ?? `${broadcast.channel === "sms" ? "SMS" : "Email"} ${PURPOSE_META[broadcast.purpose].short.toLowerCase()}` : "Broadcast"}
              </h2>
              {broadcast ? <p className="text-xs text-slate-400">{PURPOSE_META[broadcast.purpose].label} · {broadcast.audience.description}</p> : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {broadcast ? <StatusBadge tone={STATUS_META[broadcast.status].tone}>{STATUS_META[broadcast.status].label}</StatusBadge> : null}
            <button type="button" onClick={onClose} className="focus-ring rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white" aria-label="Close">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {detail.isLoading ? <ResourceState state="loading" message="Loading…" /> : null}
          {detail.error ? <ResourceState state="error" message={detail.error.message} /> : null}
          {broadcast ? (
            <>
              {failureReasonLabel(broadcast.failure_reason) ? (
                <Notice tone="danger" icon={<AlertTriangle size={14} />}>{failureReasonLabel(broadcast.failure_reason)}</Notice>
              ) : isActive(broadcast.status) && waitingNote(broadcast) ? (
                <Notice tone={waitingNote(broadcast)!.tone} icon={<Clock size={14} />}>{waitingNote(broadcast)!.text}</Notice>
              ) : null}

              <div className="space-y-2">
                <ProgressBar percent={progressOf(broadcast).percent} label="Delivery progress"
                  tone={broadcast.status === "failed" ? "rose" : broadcast.status === "completed" ? "emerald" : "violet"} />
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  <Stat label="Sent" value={formatCount(broadcast.delivery.sent)} tone="good" />
                  <Stat label="Delivered" value={formatCount(broadcast.delivery.delivered)} hint="Confirmed by a delivery report (SMS only, when the provider sends one)." />
                  <Stat label="Waiting" value={formatCount(broadcast.delivery.pending)} />
                  <Stat label="Failed" value={formatCount(broadcast.delivery.failed)} tone={broadcast.delivery.failed ? "bad" : "neutral"} />
                  <Stat label="Not sent" value={formatCount(broadcast.delivery.skipped)} tone={broadcast.delivery.skipped ? "warn" : "neutral"} />
                  <Stat label="Stopped" value={formatCount(broadcast.delivery.cancelled)} />
                </div>
              </div>

              {Object.keys(broadcast.delivery.reasons).length ? (
                <div className="nx-inset p-4">
                  <h3 className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Why some were not sent</h3>
                  <ul className="mt-2 space-y-1 text-xs">
                    {Object.entries(broadcast.delivery.reasons).sort((a, b) => b[1] - a[1]).map(([reason, count]) => (
                      <li key={reason} className="flex justify-between gap-3"><span className="text-slate-300">{reasonLabel(reason)}</span><span className="font-mono text-slate-400">{formatCount(count)}</span></li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-2 text-xs">
                <dt className="text-slate-500">Sent by</dt><dd className="text-slate-200">{broadcast.created_by.name} · <RelativeTime iso={broadcast.created_at} /></dd>
                {broadcast.scheduled_for ? (<><dt className="text-slate-500">Starts</dt><dd className="text-slate-200">{formatKenyaTime(broadcast.scheduled_for)}</dd></>) : null}
                {broadcast.sender_email ? (<><dt className="text-slate-500">From</dt><dd className="truncate text-slate-200">{broadcast.sender_name ? `${broadcast.sender_name} <${broadcast.sender_email}>` : broadcast.sender_email}</dd></>) : null}
                <dt className="text-slate-500">Recipients</dt><dd className="text-slate-200">{formatCount(broadcast.recipient_count)}{broadcast.audience.include_unverified ? " · unverified numbers included" : ""}</dd>
                {broadcast.channel === "sms" ? (<><dt className="text-slate-500">Quiet hours</dt><dd className="text-slate-200">{broadcast.respect_quiet_hours ? "Held 21:00–07:00" : "Sent at any hour (urgent)"}</dd></>) : null}
                {broadcast.sms_segments ? (<><dt className="text-slate-500">SMS parts each</dt><dd className="text-slate-200">{broadcast.sms_segments}</dd></>) : null}
                {broadcast.estimated_cost ? (<><dt className="text-slate-500">Estimated cost</dt><dd className="text-slate-200">about {formatMoneyMinor(broadcast.estimated_cost.amount_minor, broadcast.estimated_cost.currency)}</dd></>) : null}
                {broadcast.cancelled_by ? (<><dt className="text-slate-500">Stopped by</dt><dd className="text-slate-200">{broadcast.cancelled_by.name} · <RelativeTime iso={broadcast.cancelled_at} /></dd></>) : null}
              </dl>

              <div>
                <h3 className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Message</h3>
                {broadcast.subject ? <p className="mt-2 text-sm font-semibold text-slate-100">{broadcast.subject}</p> : null}
                <p className="mt-2 max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-white/[0.07] bg-black/30 p-3 text-xs leading-5 text-slate-200">{broadcast.body ?? broadcast.preview}</p>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">Recipients</h3>
                  <Segmented label="Recipient filter" value={state} onChange={(value) => { setState(value as typeof state); setOffset(0); }}
                    options={[{ value: "", label: "All" }, { value: "sent", label: "Sent" }, { value: "pending", label: "Waiting" }, { value: "failed", label: "Failed" }, { value: "skipped", label: "Not sent" }]} />
                </div>
                <div className="mt-3">
                  {recipients.isLoading ? <ResourceState state="loading" message="Loading recipients…" /> : null}
                  {recipients.error ? <ResourceState state="error" message={recipients.error.message} /> : null}
                  {recipients.data && !recipients.data.items.length ? (
                    <p className="text-xs text-slate-500">{broadcast.status === "scheduled" && broadcast.audience.kind === "all" ? "The audience is read when the broadcast starts." : "Nobody here."}</p>
                  ) : null}
                  {recipients.data?.items.length ? (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[520px] text-left text-xs">
                        <thead className="text-[10px] uppercase tracking-[0.14em] text-slate-500">
                          <tr><th scope="col" className="py-1.5 pr-2">Person</th><th scope="col" className="py-1.5 pr-2">Contact</th><th scope="col" className="py-1.5 pr-2">Outcome</th><th scope="col" className="py-1.5">Updated</th></tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05]">
                          {recipients.data.items.map((item, index) => {
                            const outcome = OUTCOME[item.status] ?? { label: item.status, tone: "text-slate-300" };
                            return (
                              <tr key={`${item.contact}-${index}`}>
                                <td className="py-2 pr-2 text-slate-200">{item.name}</td>
                                <td className="py-2 pr-2 font-mono text-[11px] text-slate-400">{item.contact ?? "—"}</td>
                                <td className="py-2 pr-2">
                                  <span className={outcome.tone}>{outcome.label}</span>
                                  {item.reason && item.status !== "accepted" ? <span className="block text-[11px] text-slate-500">{reasonLabel(item.reason)}</span> : null}
                                  {item.next_attempt_at ? <span className="block text-[11px] text-slate-500">Next try {formatKenyaTime(item.next_attempt_at)}</span> : null}
                                </td>
                                <td className="py-2 text-slate-500"><RelativeTime iso={item.updated_at} /></td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                  {recipients.data && recipients.data.total > PAGE ? (
                    <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
                      <span>{formatCount(offset + 1)}–{formatCount(Math.min(offset + PAGE, recipients.data.total))} of {formatCount(recipients.data.total)}</span>
                      <div className="flex gap-2">
                        <button type="button" className={secondaryButton} disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))} aria-label="Previous recipients"><ChevronLeft size={14} /></button>
                        <button type="button" className={secondaryButton} disabled={offset + PAGE >= recipients.data.total} onClick={() => setOffset(offset + PAGE)} aria-label="Next recipients"><ChevronRight size={14} /></button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}
        </div>

        {broadcast ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.07] px-5 py-3">
            <button type="button" className={secondaryButton} onClick={() => onDuplicate({
              channel: broadcast.channel, purpose: broadcast.purpose, subject: broadcast.subject ?? "",
              body: broadcast.body ?? "", sender: broadcast.sender_email, contacts: broadcast.audience.contacts ?? null,
            })}>
              <Copy size={13} aria-hidden="true" />Use as a new draft
            </button>
            {isActive(broadcast.status) ? (
              <button type="button" className={dangerButton} onClick={actions.askToStop}><Octagon size={13} aria-hidden="true" />Stop sending</button>
            ) : null}
          </div>
        ) : null}
        {actions.dialog}
      </div>
    </div>
    </BodyPortal>
  );
}
