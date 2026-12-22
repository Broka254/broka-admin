"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle, CheckCircle2, CircleDashed, Mail, MessageSquareText, Send, ShieldCheck, Users,
} from "lucide-react";

import { PageHeader } from "@/components/intelligence/visuals";
import { AdminRequestError, useAdminResource } from "@/hooks/use-admin-resource";
import { mayHaveBeenSent } from "@/hooks/use-send-admin-email";
import {
  EmailBroadcastInSchema,
  NotificationPreviewInSchema,
  SmsBroadcastInSchema,
  type EmailBroadcastIn,
  type NotificationAudience,
  type NotificationBroadcast,
  type NotificationPreviewOut,
  type NotificationSender,
  type SmsBroadcastIn,
} from "@/lib/api/notification-schemas";
import {
  getNotification,
  previewNotificationAudience,
  requestSenderEmail,
  sendEmailNotification,
  sendSmsNotification,
  verifySenderEmail,
} from "@/lib/api/notifications";
import { IdempotencyKeyLedger, operationFingerprint, SingleFlight } from "@/lib/communications/idempotency";
import { cn } from "@/lib/utils";

type Channel = "sms" | "email";
type Mode = "all" | "selected";
type Filters = { search: string; phone: string; name: string; email: string };

const EMPTY_FILTERS: Filters = { search: "", phone: "", name: "", email: "" };
const inputClass = "mt-1.5 w-full rounded-xl border border-white/10 bg-[#080a14] px-3 py-2.5 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-[#8b75ff]/60 focus:ring-2 focus:ring-[#8b75ff]/15 disabled:opacity-60";

export function NotificationComposer() {
  const sendersQuery = useAdminResource("notificationSenders");
  const recentQuery = useAdminResource("notifications");
  const [channel, setChannel] = useState<Channel>("sms");
  const [mode, setMode] = useState<Mode>("all");
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [sender, setSender] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<{ key: string; channel: Channel; result: NotificationPreviewOut } | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [sendBusy, setSendBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NotificationBroadcast | null>(null);
  const [senderEmail, setSenderEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [senderBusy, setSenderBusy] = useState(false);
  const [senderError, setSenderError] = useState<string | null>(null);
  const [senderNotice, setSenderNotice] = useState<string | null>(null);
  const [verificationPending, setVerificationPending] = useState(false);
  const [verifiedSenders, setVerifiedSenders] = useState<NotificationSender[]>([]);
  const ledger = useRef(new IdempotencyKeyLedger());
  const flight = useRef(new SingleFlight());

  const senders = useMemo(() => {
    const items = [...(sendersQuery.data?.items ?? [])];
    for (const item of verifiedSenders) {
      if (!items.some((existing) => existing.email === item.email)) items.push(item);
    }
    return items;
  }, [sendersQuery.data, verifiedSenders]);
  useEffect(() => {
    if (sender || !senders.length) return;
    setSender((senders.find((item) => item.is_default) ?? senders[0]).email);
  }, [sender, senders]);

  const audience = useMemo<NotificationAudience>(() => {
    const value: NotificationAudience = { kind: mode };
    for (const key of ["search", "phone", "name", "email"] as const) {
      const filter = filters[key].trim();
      if (filter) value[key] = filter;
    }
    return value;
  }, [filters, mode]);
  const audienceKey = JSON.stringify(audience);
  const previewCurrent = Boolean(
    preview && preview.key === audienceKey && preview.channel === channel && preview.result.allowed && preview.result.count > 0,
  );

  const emailInput: EmailBroadcastIn = {
    subject: subject.trim(), message: message.trim(), audience, sender: sender || undefined,
  };
  const smsInput: SmsBroadcastIn = { message: message.trim(), audience };
  const valid = channel === "email"
    ? Boolean(sender) && senders.length > 0 && EmailBroadcastInSchema.safeParse(emailInput).success
    : SmsBroadcastInSchema.safeParse(smsInput).success;

  function changeChannel(next: Channel) {
    setChannel(next);
    setPreview(null);
    setResult(null);
    setError(null);
    setVerificationPending(false);
    setOtpCode("");
  }

  function changeSenderEmail(value: string) {
    setSenderEmail(value);
    setVerificationPending(false);
    setOtpCode("");
    setSenderNotice(null);
    setSenderError(null);
  }

  function changeFilter(key: keyof Filters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPreview(null);
    setResult(null);
    setError(null);
  }

  async function runPreview() {
    if (previewBusy) return;
    setPreviewBusy(true);
    setError(null);
    try {
      const input = NotificationPreviewInSchema.parse({ channel, audience });
      const response = await previewNotificationAudience(input);
      setPreview({ key: audienceKey, channel, result: response });
      if (!response.allowed) setError(`This audience exceeds the ${response.max_audience.toLocaleString()} recipient limit.`);
      if (!response.count) setError("No reachable users match this audience.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to preview this audience.");
    } finally {
      setPreviewBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sendBusy || !flight.current.tryBegin()) return;
    if (!valid) {
      setError(channel === "email" ? "Check the sender, subject and message." : "Write an SMS message.");
      flight.current.end();
      return;
    }
    if (!previewCurrent) {
      setError("Preview the current audience and wait for a non-zero recipient count before sending.");
      flight.current.end();
      return;
    }
    setSendBusy(true);
    setError(null);
    const input = channel === "email" ? emailInput : smsInput;
    const key = ledger.current.keyFor(operationFingerprint(`notification-${channel}`, input));
    try {
      const response = channel === "email"
        ? await sendEmailNotification(emailInput, key)
        : await sendSmsNotification(smsInput, key);
      ledger.current.reset();
      setResult(response);
      setPreview(null);
      void recentQuery.refetch().catch(() => undefined);
    } catch (caught) {
      const requestError = caught instanceof AdminRequestError
        ? caught
        : new AdminRequestError(caught instanceof Error ? caught.message : "The notification could not be sent.", 0);
      setError(requestError.message);
      if (!mayHaveBeenSent(requestError)) ledger.current.reset();
    } finally {
      flight.current.end();
      setSendBusy(false);
    }
  }

  async function addSender(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (senderBusy) return;
    setSenderBusy(true);
    setSenderError(null);
    setSenderNotice(null);
    setVerificationPending(false);
    try {
      const response = await requestSenderEmail({ email: senderEmail.trim() });
      setOtpCode("");
      setVerificationPending(true);
      setSenderNotice(response.debug_code
        ? `Development verification code: ${response.debug_code}`
        : `A verification code was sent to ${response.email}.`);
    } catch (caught) {
      setSenderError(caught instanceof Error ? caught.message : "Unable to request a verification code.");
    } finally {
      setSenderBusy(false);
    }
  }

  async function confirmSender(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (senderBusy) return;
    setSenderBusy(true);
    setSenderError(null);
    setSenderNotice(null);
    try {
      const response = await verifySenderEmail({ email: senderEmail.trim(), code: otpCode.trim() });
      setVerificationPending(false);
      setVerifiedSenders((current) => [...current.filter((item) => item.email !== response.email), response]);
      setSender(response.email);
      setSenderEmail("");
      setOtpCode("");
      setSenderNotice(`${response.email} is verified and ready to use.`);
      void sendersQuery.refetch().catch(() => undefined);
    } catch (caught) {
      setSenderError(caught instanceof Error ? caught.message : "Unable to verify this sender.");
    } finally {
      setSenderBusy(false);
    }
  }

  async function openResult(item: NotificationBroadcast) {
    try {
      setResult(await getNotification(item.id));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load this notification.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        accent="azure"
        eyebrow="Respond"
        title="Notifications"
        icon={<MessageSquareText size={14} />}
        description="Send an SMS or email to every eligible user or to a contact-filtered audience. Bulk sends are queued and retried safely."
      />

      <div className="flex flex-wrap gap-2" aria-label="Notification channel">
        {(["sms", "email"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={channel === value}
            onClick={() => changeChannel(value)}
            className={cn(
              "focus-ring rounded-lg border px-4 py-2 text-xs font-semibold transition",
              channel === value ? "border-[#8b75ff]/60 bg-[#8b75ff]/15 text-white" : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white",
            )}
          >
            {value === "sms" ? <MessageSquareText className="mr-2 inline" size={14} /> : <Mail className="mr-2 inline" size={14} />}
            {value === "sms" ? "SMS" : "Email"}
          </button>
        ))}
      </div>

      {channel === "email" ? (
        <section className="nx-panel p-4 sm:p-5" aria-labelledby="sender-settings-title">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 shrink-0 text-emerald-300" size={17} />
            <div>
              <h2 id="sender-settings-title" className="text-sm font-semibold text-slate-100">Verified email senders</h2>
              <p className="mt-1 text-xs leading-5 text-slate-400">Add any valid email domain. The address must prove ownership with an OTP; the email provider must also allow its sending domain.</p>
            </div>
          </div>
          {sendersQuery.error ? <p role="alert" className="mt-3 text-xs text-rose-300">{sendersQuery.error.message}</p> : null}
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <label className="text-xs font-semibold text-slate-200">
              Sender used for this message
              <select value={sender} onChange={(event) => setSender(event.target.value)} className={inputClass} disabled={!senders.length || sendBusy}>
                {!senders.length ? <option value="">Loading verified senders…</option> : null}
                {senders.map((item) => <option key={item.id} value={item.email}>{item.email}{item.is_default ? " (default)" : ""}</option>)}
              </select>
            </label>
            <form onSubmit={addSender} className="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 text-xs font-semibold text-slate-200">
                Add a sender email
                <input type="email" value={senderEmail} onChange={(event) => changeSenderEmail(event.target.value)} placeholder="marketing@example.com" className={inputClass} disabled={senderBusy} />
              </label>
              <button type="submit" disabled={senderBusy || !senderEmail.trim()} className="focus-ring rounded-lg border border-white/10 px-3 py-2.5 text-xs font-semibold text-slate-200 disabled:opacity-50">
                {senderBusy ? <CircleDashed className="animate-spin" size={14} /> : "Send OTP"}
              </button>
            </form>
          </div>
          {senderNotice ? <p role="status" className="mt-3 text-xs text-emerald-300">{senderNotice}</p> : null}
          {senderError ? <p role="alert" className="mt-3 text-xs text-rose-300">{senderError}</p> : null}
          {verificationPending ? (
            <form onSubmit={confirmSender} className="mt-3 flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 text-xs font-semibold text-slate-200">
                Verification code
                <input value={otpCode} onChange={(event) => setOtpCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" className={inputClass} disabled={senderBusy} />
              </label>
              <button type="submit" disabled={senderBusy || !otpCode.trim()} className="focus-ring rounded-lg bg-[#8b75ff] px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-50">Verify sender</button>
            </form>
          ) : null}
        </section>
      ) : null}

      <form onSubmit={submit} noValidate className="nx-panel space-y-5 p-4 sm:p-6" aria-label="Compose a notification">
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Audience</h2>
              <p className="mt-1 text-xs text-slate-400">Filters use phone number, name or email — never a user ID. Selected filters are combined.</p>
            </div>
            <select aria-label="Audience type" value={mode} onChange={(event) => { setMode(event.target.value as Mode); setPreview(null); }} className="rounded-lg border border-white/10 bg-[#080a14] px-3 py-2 text-xs text-slate-100">
              <option value="all">All eligible users</option>
              <option value="selected">Selected by contact details</option>
            </select>
          </div>
          {mode === "selected" ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-semibold text-slate-200">Search name, phone or email
                <input value={filters.search} onChange={(event) => changeFilter("search", event.target.value)} className={inputClass} placeholder="e.g. Wanjiru" />
              </label>
              <label className="text-xs font-semibold text-slate-200">Phone number
                <input value={filters.phone} onChange={(event) => changeFilter("phone", event.target.value)} className={inputClass} placeholder="+254712345678" />
              </label>
              <label className="text-xs font-semibold text-slate-200">Name
                <input value={filters.name} onChange={(event) => changeFilter("name", event.target.value)} className={inputClass} placeholder="Full or partial name" />
              </label>
              <label className="text-xs font-semibold text-slate-200">Email address
                <input type="email" value={filters.email} onChange={(event) => changeFilter("email", event.target.value)} className={inputClass} placeholder="person@example.com" />
              </label>
            </div>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="button" onClick={runPreview} disabled={previewBusy} className="focus-ring rounded-lg border border-white/10 px-4 py-2 text-xs font-semibold text-slate-100 disabled:opacity-50">
              {previewBusy ? <CircleDashed className="mr-2 inline animate-spin" size={14} /> : <Users className="mr-2 inline" size={14} />}
              Preview recipients
            </button>
            {preview && preview.key === audienceKey && preview.channel === channel ? (
              <p role="status" className={cn("text-xs", preview.result.count && preview.result.allowed ? "text-emerald-300" : "text-amber-300")}>
                {preview.result.count.toLocaleString()} reachable recipients
              </p>
            ) : <p className="text-xs text-slate-500">Preview required before sending.</p>}
          </div>
        </section>

        {channel === "email" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-xs font-semibold text-slate-200">Subject
              <input aria-label="Subject" value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={200} className={inputClass} placeholder="What is this about?" />
            </label>
            <div className="text-xs text-slate-500 sm:pt-6">Replies go to the selected verified sender.</div>
          </div>
        ) : null}
        <label className="block text-xs font-semibold text-slate-200">
          {channel === "email" ? "Message" : "SMS message"}
          <textarea aria-label={channel === "email" ? "Email message" : "SMS message"} value={message} onChange={(event) => setMessage(event.target.value)} rows={channel === "email" ? 9 : 5} maxLength={channel === "email" ? 10000 : 1600} className={cn(inputClass, "resize-y leading-6")} placeholder={channel === "email" ? "Write the plain-text email…" : "Write the SMS…"} />
          <span className="mt-1 block text-right font-mono text-[10px] font-normal text-slate-500">{message.length.toLocaleString()} / {(channel === "email" ? 10000 : 1600).toLocaleString()}</span>
        </label>

        {error ? (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-400/25 bg-rose-400/[0.07] p-3 text-xs leading-5 text-rose-100">
            <AlertCircle className="mt-0.5 shrink-0" size={15} />{error}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={sendBusy} className="focus-ring deck-button glint px-5 py-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-60">
            {sendBusy ? <CircleDashed className="mr-2 inline animate-spin" size={14} /> : <Send className="mr-2 inline" size={14} />}
            {sendBusy ? "Queuing…" : channel === "email" ? "Queue email" : "Queue SMS"}
          </button>
          <p className="text-[11px] text-slate-500">You can review delivery status after the queue finishes.</p>
        </div>
      </form>

      {result ? (
        <section role="status" className="nx-panel border-emerald-400/25 bg-emerald-400/[0.06] p-5">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-300" size={18} />
            <div>
              <h2 className="text-sm font-semibold text-emerald-100">Notification {result.status}</h2>
              <p className="mt-1 text-xs leading-5 text-emerald-100/75">{result.recipient_count.toLocaleString()} recipients · {result.delivery.sent.toLocaleString()} provider-accepted · {result.delivery.failed.toLocaleString()} failed</p>
              <button type="button" onClick={() => { setResult(null); setMessage(""); setSubject(""); }} className="focus-ring mt-3 text-xs font-semibold text-emerald-200 hover:text-white">Send another</button>
            </div>
          </div>
        </section>
      ) : null}

      <section className="nx-panel p-4 sm:p-5" aria-labelledby="recent-notifications-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="recent-notifications-title" className="text-sm font-semibold text-slate-100">Recent notifications</h2>
          <button type="button" onClick={() => recentQuery.refetch()} className="focus-ring text-xs font-semibold text-[#a895ff] hover:text-white">Refresh</button>
        </div>
        {recentQuery.isLoading ? <p className="mt-3 text-xs text-slate-500">Loading…</p> : null}
        {recentQuery.error ? <p role="alert" className="mt-3 text-xs text-rose-300">{recentQuery.error.message}</p> : null}
        {recentQuery.data?.items.length ? (
          <div className="mt-3 divide-y divide-white/[0.06]">
            {recentQuery.data.items.slice(0, 8).map((item) => (
              <button key={item.id} type="button" onClick={() => openResult(item)} className="flex w-full items-center justify-between gap-3 py-3 text-left">
                <span><span className="block text-xs font-semibold text-slate-200">{item.channel === "email" ? item.subject ?? "Email" : "SMS"}</span><span className="mt-1 block text-[11px] text-slate-500">{item.recipient_count.toLocaleString()} recipients · {item.delivery.sent.toLocaleString()} accepted</span></span>
                <span className="text-[11px] capitalize text-slate-400">{item.status}</span>
              </button>
            ))}
          </div>
        ) : !recentQuery.isLoading && !recentQuery.error ? <p className="mt-3 text-xs text-slate-500">No notifications queued yet.</p> : null}
      </section>
    </div>
  );
}
