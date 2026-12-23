"use client";

import { AlertTriangle, CheckCircle2, CircleDashed, Clock, Octagon, PenLine } from "lucide-react";
import { useState } from "react";

import { Modal, Notice, ProgressBar, Stat, dangerButton, secondaryButton } from "@/components/notifications/ui";
import { StatusBadge } from "@/components/ui/primitives";
import { useInvalidateNotifications, useNotificationDetail } from "@/hooks/use-notifications";
import type { NotificationBroadcast } from "@/lib/api/notification-schemas";
import { cancelNotification } from "@/lib/api/notifications";
import {
  PURPOSE_META, STATUS_META, failureReasonLabel, formatCount, formatKenyaTime, isActive, progressOf, waitingNote,
} from "@/lib/notifications/format";

/** The live state of one broadcast, read again every few seconds while it sends. */
export function useBroadcastActions(broadcast: NotificationBroadcast | undefined) {
  const invalidate = useInvalidateNotifications();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function stop() {
    if (!broadcast || busy) return;
    setBusy(true);
    setError(null);
    try {
      await cancelNotification(broadcast.id);
      setConfirming(false);
      await invalidate();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to stop this broadcast.");
    } finally {
      setBusy(false);
    }
  }

  const dialog = broadcast ? (
    <Modal open={confirming} onClose={() => setConfirming(false)} busy={busy} title="Stop this broadcast?"
      footer={(
        <>
          <button type="button" className={secondaryButton} onClick={() => setConfirming(false)} disabled={busy}>Keep sending</button>
          <button type="button" className={dangerButton} onClick={stop} disabled={busy}>
            {busy ? <CircleDashed size={13} className="animate-spin" aria-hidden="true" /> : <Octagon size={13} aria-hidden="true" />}
            Stop sending
          </button>
        </>
      )}>
      <div className="space-y-3 text-xs leading-5 text-slate-300">
        <p>Everything not yet handed to the provider is cancelled: {formatCount(broadcast.delivery.pending)} still waiting.</p>
        <p>Messages already sent ({formatCount(broadcast.delivery.sent)}) cannot be recalled.</p>
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </div>
    </Modal>
  ) : null;

  return { askToStop: () => { setError(null); setConfirming(true); }, dialog, error, confirming };
}

export function BroadcastProgress({ initial, onOpen, onWriteAnother }: {
  initial: NotificationBroadcast; onOpen: (id: string) => void; onWriteAnother: () => void;
}) {
  const detail = useNotificationDetail(initial.id, initial);
  const broadcast = detail.data ?? initial;
  const meta = STATUS_META[broadcast.status];
  const progress = progressOf(broadcast);
  const actions = useBroadcastActions(broadcast);
  const failure = failureReasonLabel(broadcast.failure_reason);
  const active = isActive(broadcast.status);
  const waiting = active ? waitingNote(broadcast) : null;
  const icon = broadcast.status === "failed"
    ? <AlertTriangle size={18} className="text-rose-300" aria-hidden="true" />
    : active
      ? broadcast.status === "scheduled" ? <Clock size={18} className="text-cyan-300" aria-hidden="true" /> : <CircleDashed size={18} className="animate-spin text-[#a895ff]" aria-hidden="true" />
      : <CheckCircle2 size={18} className="text-emerald-300" aria-hidden="true" />;

  return (
    <section className="nx-panel space-y-4 p-5" aria-label="Broadcast progress" aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5">{icon}</span>
          <div>
            <h2 className="text-sm font-semibold text-white">
              {broadcast.channel === "sms" ? "SMS" : "Email"} {PURPOSE_META[broadcast.purpose].short.toLowerCase()} · {broadcast.audience.description}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {broadcast.status === "scheduled" ? `Starts ${formatKenyaTime(broadcast.scheduled_for)}` : `${formatCount(broadcast.recipient_count)} recipients`}
              {broadcast.subject ? ` · ${broadcast.subject}` : ""}
            </p>
          </div>
        </div>
        <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
      </div>

      <div className="space-y-1.5">
        <ProgressBar percent={progress.percent} tone={broadcast.status === "failed" ? "rose" : broadcast.status === "completed" ? "emerald" : "violet"} label="Delivery progress" />
        <p className="text-[11px] text-slate-500">{formatCount(progress.done)} of {formatCount(progress.total)} handled</p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Sent" value={formatCount(broadcast.delivery.sent)} tone="good" hint="Accepted by the provider. A delivery report, when the provider sends one, marks it delivered." />
        <Stat label="Waiting" value={formatCount(broadcast.delivery.pending)} />
        <Stat label="Failed" value={formatCount(broadcast.delivery.failed)} tone={broadcast.delivery.failed ? "bad" : "neutral"} />
        <Stat label="Not sent" value={formatCount(broadcast.delivery.skipped + broadcast.delivery.cancelled)} hint="Skipped at send time (opted out, unsubscribed, suspended) or stopped." />
      </div>

      {failure ? <Notice tone="danger" icon={<AlertTriangle size={14} />}>{failure}</Notice> : null}
      {!failure && waiting ? <Notice tone={waiting.tone} icon={<Clock size={14} />}>{waiting.text}</Notice> : null}
      {actions.error && !failure ? <Notice tone="danger">{actions.error}</Notice> : null}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={secondaryButton} onClick={() => onOpen(broadcast.id)}>View details</button>
        {active ? <button type="button" className={dangerButton} onClick={actions.askToStop}><Octagon size={13} aria-hidden="true" />Stop sending</button> : null}
        <button type="button" className={secondaryButton} onClick={onWriteAnother}><PenLine size={13} aria-hidden="true" />Write another</button>
      </div>
      {actions.dialog}
    </section>
  );
}
