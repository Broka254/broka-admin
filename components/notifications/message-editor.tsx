"use client";

import { AlertTriangle, Eye, EyeOff, UserRound } from "lucide-react";
import { useId, useRef, useState } from "react";

import { inputClass, secondaryButton } from "@/components/notifications/ui";
import { EMAIL_MESSAGE_MAX, EMAIL_SUBJECT_MAX } from "@/lib/api/email-schemas";
import {
  FIRST_NAME_PLACEHOLDER,
  NOTIFICATION_SMS_MESSAGE_MAX,
  unknownPlaceholders,
  type NotificationChannel,
  type NotificationPurpose,
} from "@/lib/api/notification-schemas";
import { formatCount } from "@/lib/notifications/format";
import { ESTIMATE_NAME, analyseSms } from "@/lib/notifications/sms";
import { cn } from "@/lib/utils";

type Props = {
  channel: NotificationChannel;
  purpose: NotificationPurpose;
  subject: string;
  body: string;
  onSubject: (value: string) => void;
  onBody: (value: string) => void;
  optOutLine: string;
  gsm7Only: boolean;
  fromHeader: string | null;
};

function insertAt(element: HTMLTextAreaElement | HTMLInputElement | null, current: string, text: string): { value: string; caret: number } {
  const start = element?.selectionStart ?? current.length;
  const end = element?.selectionEnd ?? current.length;
  return { value: current.slice(0, start) + text + current.slice(end), caret: start + text.length };
}

function emailFooter(purpose: NotificationPurpose): { line: string; link: string } {
  return purpose === "marketing"
    ? { line: "You are receiving this because you asked BROKA for offers and news by email.", link: "Unsubscribe from BROKA offers" }
    : { line: "You are receiving this because you have a BROKA account.", link: "Unsubscribe from BROKA announcements" };
}

export function MessageEditor({ channel, purpose, subject, body, onSubject, onBody, optOutLine, gsm7Only, fromHeader }: Props) {
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const bodyId = useId();
  const subjectId = useId();
  const subjectRef = useRef<HTMLInputElement>(null);
  const [showPreview, setShowPreview] = useState(true);
  const unknown = [...new Set([...unknownPlaceholders(body), ...unknownPlaceholders(subject)])];
  const max = channel === "sms" ? NOTIFICATION_SMS_MESSAGE_MAX : EMAIL_MESSAGE_MAX;
  const sms = channel === "sms" ? analyseSms(body, { marketing: purpose === "marketing", optOutLine, gsm7Only }) : null;

  function insertName(target: "body" | "subject") {
    if (target === "subject") {
      const next = insertAt(subjectRef.current, subject, FIRST_NAME_PLACEHOLDER);
      onSubject(next.value);
      requestAnimationFrame(() => subjectRef.current?.setSelectionRange(next.caret, next.caret));
      return;
    }
    const next = insertAt(bodyRef.current, body, FIRST_NAME_PLACEHOLDER);
    onBody(next.value);
    requestAnimationFrame(() => {
      bodyRef.current?.focus();
      bodyRef.current?.setSelectionRange(next.caret, next.caret);
    });
  }

  const personalise = (text: string) => text.replaceAll(FIRST_NAME_PLACEHOLDER, ESTIMATE_NAME);
  const footer = emailFooter(purpose);

  return (
    <div className="space-y-3">
      {channel === "email" ? (
        <div>
          <label htmlFor={subjectId} className="block text-xs font-semibold text-slate-200">Subject</label>
          <div className="flex gap-2">
            <input id={subjectId} ref={subjectRef} value={subject} onChange={(event) => onSubject(event.target.value)}
              maxLength={EMAIL_SUBJECT_MAX} className={inputClass} placeholder="What is this about?" />
            <button type="button" className={cn(secondaryButton, "mt-1.5 shrink-0")} onClick={() => insertName("subject")}
              title={`Insert ${FIRST_NAME_PLACEHOLDER}`} aria-label="Insert first name into the subject">
              <UserRound size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}

      <div>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={bodyId} className="text-xs font-semibold text-slate-200">{channel === "email" ? "Email message" : "SMS message"}</label>
          <button type="button" className="focus-ring inline-flex items-center gap-1 text-[11px] font-semibold text-[#a895ff] hover:text-white"
            onClick={() => insertName("body")}>
            <UserRound size={12} aria-hidden="true" />Insert first name
          </button>
        </div>
        <textarea
          id={bodyId}
          ref={bodyRef}
          value={body}
          onChange={(event) => onBody(event.target.value)}
          rows={channel === "email" ? 10 : 5}
          maxLength={max}
          className={cn(inputClass, "resize-y leading-6")}
          placeholder={channel === "email"
            ? "Hi {first_name},\n\nWrite the email in plain text. Blank lines start new paragraphs."
            : "Hi {first_name}, ..."}
        />
      </div>
      <p className="text-[11px] text-slate-500">
        {FIRST_NAME_PLACEHOLDER} becomes each person&rsquo;s first name (or &ldquo;there&rdquo; when we have none).
      </p>

      {unknown.length ? (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-rose-300">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
          {unknown.join(", ")} would be sent exactly as typed. The only placeholder is {FIRST_NAME_PLACEHOLDER}.
        </p>
      ) : null}

      {sms ? (
        <div className="rounded-xl border border-white/[0.08] bg-black/20 p-3 text-xs" aria-live="polite">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-300">
            <span><strong className="font-mono text-slate-100">{formatCount(sms.characters)}</strong> characters</span>
            <span><strong className="font-mono text-slate-100">{sms.segments}</strong> SMS {sms.segments === 1 ? "part" : "parts"} per person</span>
            {sms.remainingInSegment !== null && body.trim() ? (
              <span className="text-slate-500">{formatCount(Math.max(0, sms.remainingInSegment))} left before the next part</span>
            ) : null}
          </div>
          {sms.segments > 1 ? (
            <p className="mt-1.5 text-slate-400">Each part is billed separately. Shorter messages cost less.</p>
          ) : null}
          {sms.removed.length ? (
            <p className="mt-1.5 flex items-start gap-1.5 text-amber-200" role="alert">
              <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
              The SMS provider cannot carry {sms.removed.slice(0, 12).join(" ")} - {sms.removed.length === 1 ? "it is" : "they are"} removed before sending.
            </p>
          ) : null}
          {purpose === "marketing" ? (
            <p className="mt-1.5 text-slate-400">Every promotion ends with the opt-out line: <span className="font-mono text-slate-300">{optOutLine}</span></p>
          ) : null}
          {body.trim() ? (
            <div className="mt-2.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">What a person receives</p>
              <p className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-[#0d1020] px-3 py-2 font-mono text-[12px] leading-5 text-slate-200">{sms.sentText}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {channel === "email" ? (
        <div className="rounded-xl border border-white/[0.08] bg-black/20">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Inbox preview</p>
            <button type="button" className="focus-ring inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white"
              onClick={() => setShowPreview((open) => !open)} aria-expanded={showPreview}>
              {showPreview ? <EyeOff size={12} aria-hidden="true" /> : <Eye size={12} aria-hidden="true" />}
              {showPreview ? "Hide" : "Show"}
            </button>
          </div>
          {showPreview ? (
            <div className="space-y-3 p-3">
              <dl className="grid grid-cols-[4.5rem_1fr] gap-x-2 gap-y-1 text-[11px]">
                <dt className="text-slate-500">From</dt><dd className="truncate text-slate-200">{fromHeader ?? "Choose a sender"}</dd>
                <dt className="text-slate-500">Subject</dt><dd className="truncate text-slate-200">{subject.trim() ? personalise(subject.trim()) : "—"}</dd>
              </dl>
              <div className="rounded-lg bg-white p-4 text-[13px] leading-6 text-slate-900">
                {body.trim() ? personalise(body.trim()).split(/\n[ \t]*\n\s*/).map((paragraph, index) => (
                  <p key={index} className="mb-3 whitespace-pre-wrap break-words last:mb-0">{paragraph}</p>
                )) : <p className="text-slate-400">Your message appears here.</p>}
                <div className="mt-4 border-t border-slate-200 pt-3 text-[11px] leading-5 text-slate-500">
                  <p>{footer.line}</p>
                  <p className="underline">{footer.link}</p>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">Shown with &ldquo;{ESTIMATE_NAME}&rdquo; as the first name. Every email carries the unsubscribe link, as Gmail and Yahoo require of bulk mail.</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
