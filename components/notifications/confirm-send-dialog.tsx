"use client";

import { AlertTriangle, CircleDashed, Send } from "lucide-react";
import { useEffect, useState } from "react";

import { Modal, Notice, secondaryButton } from "@/components/notifications/ui";
import type { NotificationChannel, NotificationPurpose } from "@/lib/api/notification-schemas";
import { PURPOSE_META, estimateDuration, formatCount, formatKenyaTime, inKenyaQuietHours, kenyaQuietHoursEnd, plural } from "@/lib/notifications/format";

// Above this many people the administrator types the number to confirm: a
// broadcast cannot be recalled, and reading the figure aloud is the point.
export const TYPED_CONFIRMATION_FROM = 100;

export type SendSummaryFacts = {
  channel: NotificationChannel;
  purpose: NotificationPurpose;
  reach: number;
  audienceLabel: string;
  sender: string | null;
  subject: string | null;
  message: string;
  scheduledFor: string | null;
  cost: string | null;
  perMinute: number;
  urgent: boolean;
};

export function ConfirmSendDialog({ open, facts, busy, error, onCancel, onConfirm }: {
  open: boolean; facts: SendSummaryFacts | null; busy: boolean; error: string | null;
  onCancel: () => void; onConfirm: () => void;
}) {
  const [typed, setTyped] = useState("");
  useEffect(() => { if (open) setTyped(""); }, [open]);
  if (!facts) return null;
  const needsTyping = facts.reach >= TYPED_CONFIRMATION_FROM;
  const typedOk = !needsTyping || typed.replace(/\D/g, "") === String(facts.reach);
  const what = `${facts.channel === "sms" ? "SMS" : "email"} ${PURPOSE_META[facts.purpose].short.toLowerCase()}`;
  const action = facts.scheduledFor ? `Schedule for ${formatCount(facts.reach)}` : `Send to ${plural(facts.reach, "person", "people")}`;
  const start = facts.scheduledFor ? new Date(facts.scheduledFor) : new Date();
  const heldUntil = facts.channel === "sms" && !facts.urgent && inKenyaQuietHours(start) ? kenyaQuietHoursEnd(start) : null;

  return (
    <Modal
      open={open}
      onClose={onCancel}
      busy={busy}
      title={facts.scheduledFor ? `Schedule this ${what}?` : `Send this ${what} now?`}
      footer={(
        <>
          <button type="button" className={secondaryButton} onClick={onCancel} disabled={busy}>Back to editing</button>
          <button type="button" className="focus-ring deck-button glint px-4 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
            onClick={onConfirm} disabled={busy || !typedOk}>
            {busy ? <CircleDashed size={14} className="animate-spin" aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}
            {busy ? "Queuing…" : action}
          </button>
        </>
      )}
    >
      <div className="space-y-4">
        <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2 text-xs">
          <dt className="text-slate-500">Reaches</dt><dd className="font-semibold text-white">{plural(facts.reach, "person", "people")} · {facts.audienceLabel}</dd>
          <dt className="text-slate-500">Purpose</dt><dd className="text-slate-200">{PURPOSE_META[facts.purpose].label}</dd>
          {facts.sender ? (<><dt className="text-slate-500">From</dt><dd className="truncate text-slate-200">{facts.sender}</dd></>) : null}
          {facts.subject ? (<><dt className="text-slate-500">Subject</dt><dd className="truncate text-slate-200">{facts.subject}</dd></>) : null}
          <dt className="text-slate-500">When</dt>
          <dd className="text-slate-200">
            {facts.scheduledFor ? formatKenyaTime(facts.scheduledFor) : "Now"}
            {heldUntil ? ` · quiet hours: texts start ${formatKenyaTime(heldUntil.toISOString())}` : ""}
            {facts.channel === "sms" && !facts.urgent && !heldUntil ? " · texts wait if quiet hours (21:00–07:00) begin" : ""}
            {facts.urgent ? " · sent even during quiet hours" : ""}
          </dd>
          <dt className="text-slate-500">Takes</dt><dd className="text-slate-200">{estimateDuration(facts.reach, facts.perMinute)}</dd>
          {facts.cost ? (<><dt className="text-slate-500">Estimated cost</dt><dd className="text-slate-200">about {facts.cost}</dd></>) : null}
        </dl>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">{facts.channel === "sms" ? "What a person receives (sample name)" : "Message"}</p>
          <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-white/[0.07] bg-black/30 p-3 text-xs leading-5 text-slate-200">{facts.message}</p>
        </div>
        <Notice tone="warning" icon={<AlertTriangle size={14} />}>
          A {facts.channel === "sms" ? "text" : "email"} cannot be recalled once the provider has it. You can stop the rest of a broadcast while it is sending.
        </Notice>
        {needsTyping ? (
          <label className="block text-xs font-semibold text-slate-200">
            Type {formatCount(facts.reach)} to confirm the number of people
            <input value={typed} onChange={(event) => setTyped(event.target.value)} inputMode="numeric" autoComplete="off"
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#080a14] px-3 py-2.5 font-mono text-sm text-slate-100 outline-none focus:border-[#8b75ff]/60"
              aria-label="Number of people" />
          </label>
        ) : null}
        {error ? <Notice tone="danger" icon={<AlertTriangle size={14} />}>{error}</Notice> : null}
      </div>
    </Modal>
  );
}
