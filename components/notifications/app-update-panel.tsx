"use client";

import {
  AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, CircleDashed, Download,
  MessageSquareText, RefreshCw, Send, Smartphone,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { ReauthDialog } from "@/components/dashboard/security/reauth-dialog";
import { TYPED_CONFIRMATION_FROM } from "@/components/notifications/confirm-send-dialog";
import { Modal, Notice, Section, inputClass, secondaryButton } from "@/components/notifications/ui";
import { ResourceState, StatusBadge, type Tone } from "@/components/ui/primitives";
import { RelativeTime } from "@/components/ui/relative-time";
import { AdminRequestError, isEndpointMissing } from "@/hooks/use-admin-resource";
import {
  useAppUpdateConfig, useAppUpdateHistory, useAppUpdatePreview, useInvalidateAppUpdates,
} from "@/hooks/use-app-updates";
import { mayHaveBeenSent } from "@/hooks/use-send-admin-email";
import {
  APP_UPDATE_ERROR_CODES, APP_UPDATE_MESSAGE_MAX, AppUpdateNotifyInSchema, appUpdateLinkError,
  type AppUpdateChannel, type AppUpdateConfig, type AppUpdateHistoryItem, type AppUpdateNotifyOut,
  type AppUpdateStatus,
} from "@/lib/api/app-update-schemas";
import { notifyAppUpdate } from "@/lib/api/app-updates";
import { isReauthError } from "@/lib/api/marketplace-client";
import { IdempotencyKeyLedger, operationFingerprint, SingleFlight } from "@/lib/communications/idempotency";
import { formatCount, formatMoneyMinor, formatKenyaTime, plural } from "@/lib/notifications/format";
import { analyseSms } from "@/lib/notifications/sms";
import { cn } from "@/lib/utils";

const PAGE = 10;

// A refusal the backend names (nothing reachable, not configured, a bad field)
// sent nothing; anything else may have.
const REFUSALS: ReadonlySet<string> = new Set(APP_UPDATE_ERROR_CODES.filter((code) => code !== "idempotency_conflict"));

const STATUS_META: Record<AppUpdateStatus, { label: string; tone: Tone }> = {
  sent: { label: "Sent", tone: "success" },
  sending: { label: "Sending", tone: "warning" },
  pending_approval: { label: "Awaiting approval", tone: "info" },
  failed: { label: "Failed", tone: "danger" },
};

const CHANNEL_LABEL: Record<AppUpdateChannel, string> = { in_app: "In-app", sms: "SMS" };

function mayHaveSent(error: AdminRequestError): boolean {
  if (error.code && REFUSALS.has(error.code)) return false;
  return mayHaveBeenSent(error);
}

function channelSummary(channels: AppUpdateChannel[]): string {
  if (channels.includes("in_app") && channels.includes("sms")) return "In-app and SMS";
  return channels.includes("sms") ? "SMS" : "In-app";
}

function defaultTitle(version: string, title: string): string {
  if (title.trim()) return title.trim();
  const clean = version.trim().replace(/^[vV]+/, "");
  return clean ? `BROKA ${clean} is ready` : "BROKA app update";
}

export function AppUpdatePanel() {
  const config = useAppUpdateConfig();
  const invalidate = useInvalidateAppUpdates();

  if (config.error && isEndpointMissing(config.error)) {
    return (
      <ResourceState
        state="unavailable"
        message="This needs the upgraded BROKA API (GET /admin/app-updates/config). Deploy the backend, then reload."
      />
    );
  }
  if (config.error) {
    return (
      <ResourceState
        state="error"
        message={config.error.message}
        action={<button type="button" className={secondaryButton} onClick={() => config.refetch()}>Try again</button>}
      />
    );
  }
  if (!config.data) return <ResourceState state="loading" message="Loading app update settings…" />;

  return (
    <div className="space-y-5">
      <AppUpdateComposer config={config.data} onSent={() => void invalidate()} />
      <AppUpdateHistory onRefresh={() => void invalidate()} />
    </div>
  );
}

function AppUpdateComposer({ config, onSent }: { config: AppUpdateConfig; onSent: () => void }) {
  const [version, setVersion] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [inApp, setInApp] = useState(true);
  const [sms, setSms] = useState(true);
  const [includeLink, setIncludeLink] = useState(true);
  const [link, setLink] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [result, setResult] = useState<AppUpdateNotifyOut | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);
  const ledger = useRef(new IdempotencyKeyLedger());
  const flight = useRef(new SingleFlight());
  const pendingRetry = useRef<(() => void) | null>(null);

  const channels = useMemo<AppUpdateChannel[]>(() => [
    ...(inApp ? ["in_app" as const] : []),
    ...(sms ? ["sms" as const] : []),
  ], [inApp, sms]);
  const preview = useAppUpdatePreview(channels);
  const previewKey = channels.length ? [...channels].sort().join(",") : "";
  const previewCurrent = Boolean(preview.data && preview.key === previewKey && !preview.loading);

  const defaultLink = config.default_download_link;
  const trimmedLink = link.trim();
  const linkError = includeLink ? appUpdateLinkError(trimmedLink) : null;
  const effectiveLink = includeLink ? (trimmedLink || defaultLink) : null;
  const smsText = message.trim() ? `${message.trim()}${effectiveLink ? `\nDownload: ${effectiveLink}` : ""}` : "";
  const inAppBody = message.trim() ? `${message.trim()}${effectiveLink ? `\n\nDownload: ${effectiveLink}` : ""}` : "";
  // Texin (and the console simulator) take GSM-7 only, so emoji and accents
  // are dropped before sending - the same rule the backend bills by.
  const gsm7Only = config.sms.provider === "texin" || config.sms.provider === "console";
  const smsAnalysis = sms && smsText
    ? analyseSms(smsText, { marketing: false, optOutLine: "", gsm7Only })
    : null;
  const smsTooLong = Boolean(sms && smsText && smsText.length > config.sms.max_length);

  const input = {
    ...(version.trim() ? { version: version.trim() } : {}),
    ...(title.trim() ? { title: title.trim() } : {}),
    message: message.trim(),
    channels,
    include_download_link: includeLink,
    ...(includeLink && trimmedLink ? { download_link: trimmedLink } : {}),
  };
  const parsed = AppUpdateNotifyInSchema.safeParse(input);
  const firstIssue = parsed.success ? null : parsed.error.issues[0]?.message ?? "Check the update.";

  const inAppReach = previewCurrent && inApp ? preview.data?.in_app ?? null : null;
  const smsReach = previewCurrent && sms ? preview.data?.sms ?? null : null;
  const approvalNeeded = Boolean(smsReach && smsReach.reachable > config.two_person_threshold);

  const blockers: string[] = [];
  if (!channels.length) blockers.push("Choose in-app, SMS or both.");
  if (sms && !config.sms.configured) blockers.push("SMS sending is not configured on this server.");
  if (!message.trim()) blockers.push("Write the update message.");
  else if (firstIssue) blockers.push(firstIssue);
  if (linkError) blockers.push(linkError);
  if (smsTooLong) blockers.push(`With the download link the SMS is ${formatCount(smsText.length)} characters; the maximum is ${formatCount(config.sms.max_length)}. Shorten the message or leave the link out.`);
  if (previewCurrent && inApp && inAppReach && inAppReach.reachable === 0) blockers.push("There are no accounts to notify in-app.");
  if (previewCurrent && sms && smsReach && smsReach.reachable === 0) blockers.push("Nobody has a verified phone number to text.");
  if (previewCurrent && ((inAppReach && !inAppReach.allowed && inAppReach.reachable > 0) || (smsReach && !smsReach.allowed && smsReach.reachable > 0))) {
    blockers.push("This audience is over the limit for one notification.");
  }
  const ready = blockers.length === 0 && parsed.success && previewCurrent && Boolean(inAppReach?.reachable || smsReach?.reachable);

  async function send() {
    if (!parsed.success || !ready || sending || !flight.current.tryBegin()) return;
    setSending(true);
    setSendError(null);
    const key = ledger.current.keyFor(operationFingerprint("app-update-notify", parsed.data));
    try {
      const sent = await notifyAppUpdate(AppUpdateNotifyInSchema.parse(parsed.data), key);
      ledger.current.reset();
      setConfirmOpen(false);
      setResult(sent);
      onSent();
    } catch (error) {
      if (isReauthError(error)) {
        // Close the confirmation (it sits above the step-up dialog) and replay
        // the same request - same key - once reauthentication succeeds.
        setConfirmOpen(false);
        pendingRetry.current = () => { void send(); };
        setReauthOpen(true);
        return;
      }
      const failure = error instanceof AdminRequestError
        ? error
        : new AdminRequestError(error instanceof Error ? error.message : "The app update could not be sent.", 0);
      // A failure that may have sent keeps its key: sending again is then
      // answered with the first result, never a second announcement.
      if (mayHaveSent(failure)) {
        setSendError(`${failure.message} It may already have gone out: check the history before changing anything. Sending again with the same details is safe.`);
      } else {
        ledger.current.reset();
        setSendError(failure.message);
      }
    } finally {
      flight.current.end();
      setSending(false);
    }
  }

  function reauthenticated() {
    const retry = pendingRetry.current;
    pendingRetry.current = null;
    setReauthOpen(false);
    retry?.();
  }

  function writeAnother() {
    setResult(null);
    setVersion("");
    setTitle("");
    setMessage("");
    setIncludeLink(true);
    setLink("");
    setSendError(null);
  }

  if (result) {
    return <AppUpdateResult result={result} onWriteAnother={writeAnother} />;
  }

  const facts = preview.data && ready ? {
    channels,
    inAppReach: inAppReach?.reachable ?? 0,
    smsReach: smsReach?.reachable ?? 0,
    link: effectiveLink,
    message: message.trim(),
    smsText,
    approvalNeeded,
  } : null;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,22rem)]">
      <form
        className="nx-panel space-y-7 p-4 sm:p-6"
        aria-label="Compose an app update"
        noValidate
        onSubmit={(event) => { event.preventDefault(); if (ready) { setSendError(null); setConfirmOpen(true); } }}
      >
        <Section step={1} title="What changed" description="One message tells people a new BROKA build is ready. It is shown in the app and texted exactly as written.">
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-slate-200">
              Version (optional)
              <input value={version} onChange={(event) => { setVersion(event.target.value); setSendError(null); }}
                className={inputClass} placeholder="2.4.0" maxLength={32} autoComplete="off" aria-label="App version" />
            </label>
            <label className="block text-xs font-semibold text-slate-200">
              Update message
              <textarea value={message} onChange={(event) => { setMessage(event.target.value); setSendError(null); }}
                className={cn(inputClass, "min-h-[7.5rem] resize-y leading-6")} rows={5}
                placeholder="BROKA 2.4 is ready: faster calls, a new look and quicker chat." maxLength={APP_UPDATE_MESSAGE_MAX}
                aria-label="Update message" />
            </label>
            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
              <span>No {"{…}"} placeholders: the same words reach the app and every phone.</span>
              <span className="font-mono tabular-nums">{formatCount(message.trim().length)} / {formatCount(config.message_max)}</span>
            </div>
            <label className="block text-xs font-semibold text-slate-200">
              In-app title (optional)
              <input value={title} onChange={(event) => { setTitle(event.target.value); setSendError(null); }}
                className={inputClass} placeholder={defaultTitle(version, title)} maxLength={config.title_max}
                autoComplete="off" aria-label="In-app title" />
            </label>
          </div>
        </Section>

        <Section step={2} title="Send it by" description="The in-app announcement publishes at once; SMS goes through the same broadcast queue as the SMS campaign tool.">
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2" role="group" aria-label="Channels">
              <ChannelToggle checked={inApp} onChange={(next) => { setInApp(next); setSendError(null); }}
                title="In-app notification" detail="An announcement in every eligible account, with the download link." icon={<Smartphone size={16} />} />
              <ChannelToggle checked={sms} onChange={(next) => { setSms(next); setSendError(null); }}
                title="SMS" detail="A text to every verified phone number. Quiet hours and consent rules apply." icon={<MessageSquareText size={16} />}
                disabled={!config.sms.configured} />
            </div>
            {!config.sms.configured ? (
              <Notice tone="warning" icon={<AlertTriangle size={14} />}>SMS sending is not configured on this server. You can still publish an in-app notification.</Notice>
            ) : null}
            {sms && config.sms.simulated ? (
              <Notice tone="info">This server has no SMS provider: texts are logged, not sent.</Notice>
            ) : null}
            {approvalNeeded ? (
              <Notice tone="info">
                This SMS reaches {plural(smsReach?.reachable ?? 0, "person", "people")}, above the {formatCount(config.two_person_threshold)}-recipient threshold. A second administrator must approve the texts; the in-app announcement still publishes now.
              </Notice>
            ) : null}
          </div>
        </Section>

        <Section step={3} title="Download link" description="Shown in the announcement and appended to the SMS. Only https://broka.co.ke links are allowed.">
          <div className="space-y-3">
            <label className="flex items-start gap-2 text-xs text-slate-300">
              <input type="checkbox" className="mt-0.5" checked={includeLink} onChange={(event) => { setIncludeLink(event.target.checked); setSendError(null); }} />
              <span>Include the download link<span className="block text-slate-500">Leave off to send only the message.</span></span>
            </label>
            {includeLink ? (
              <label className="block text-xs font-semibold text-slate-200">
                Download link
                <input value={link} onChange={(event) => { setLink(event.target.value); setSendError(null); }}
                  className={inputClass} placeholder={defaultLink} inputMode="url" autoComplete="off"
                  maxLength={512} aria-label="Download link" aria-invalid={linkError ? true : undefined} />
                {linkError ? (
                  <span role="alert" className="mt-1 block text-[11px] font-normal text-rose-300">{linkError}</span>
                ) : (
                  <span className="mt-1 block text-[11px] font-normal text-slate-500">
                    Leave blank to use {defaultLink}. It is added as “Download: {trimmedLink || defaultLink}”.
                  </span>
                )}
              </label>
            ) : null}
          </div>
        </Section>
      </form>

      <aside className="nx-panel space-y-4 p-4 sm:p-5" aria-label="Before you send">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Who receives it</p>
          <p className="mt-1 text-xs leading-5 text-slate-400">Every eligible account. Suspended, flagged and unverified-phone accounts are left out of the channels they cannot receive.</p>
        </div>

        {!channels.length ? (
          <p className="text-xs text-slate-400">Choose in-app, SMS or both to count who this reaches.</p>
        ) : null}

        {inApp ? (
          <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200"><Smartphone size={14} className="text-cyan-300" aria-hidden="true" />In-app</span>
              <span className="font-mono text-lg font-semibold tabular-nums text-white">
                {inAppReach ? formatCount(inAppReach.reachable) : preview.loading ? "…" : "—"}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">accounts with the announcement</p>
          </div>
        ) : null}

        {sms ? (
          <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-200"><MessageSquareText size={14} className="text-[#a895ff]" aria-hidden="true" />SMS</span>
              <span className="font-mono text-lg font-semibold tabular-nums text-white">
                {smsReach ? formatCount(smsReach.reachable) : preview.loading ? "…" : "—"}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500">verified phone numbers</p>
            {smsReach && smsReach.reachable > 0 && smsAnalysis && smsReach.unit_price ? (
              <p className="mt-1 text-[11px] text-slate-400">
                {plural(smsAnalysis.segments, "part", "parts")} · about {formatMoneyMinor(smsReach.unit_price.amount_minor * smsAnalysis.segments * smsReach.reachable, smsReach.unit_price.currency)}
              </p>
            ) : null}
          </div>
        ) : null}

        {preview.error ? (
          <p role="alert" className="text-[11px] text-rose-300">{preview.error}</p>
        ) : null}

        <div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">What people see</p>
            <button type="button" className="focus-ring inline-flex items-center gap-1 text-[11px] font-semibold text-[#a895ff] hover:text-white" onClick={preview.refresh}>
              <RefreshCw size={11} aria-hidden="true" /> Recount
            </button>
          </div>
          {message.trim() ? (
            <div className="mt-2 space-y-2">
              {inApp ? (
                <div className="rounded-lg border border-white/[0.07] bg-black/30 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-cyan-200/80">In-app</p>
                  <p className="mt-1 text-xs font-semibold text-slate-100">{defaultTitle(version, title)}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-slate-300">{inAppBody}</p>
                </div>
              ) : null}
              {sms ? (
                <div className="rounded-lg border border-white/[0.07] bg-black/30 p-3">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#cfc5ff]">SMS</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-slate-300">{smsAnalysis?.sentText || smsText}</p>
                  <p className={cn("mt-1 text-[11px]", smsTooLong ? "text-rose-300" : "text-slate-500")}>
                    {formatCount(smsText.length)} / {formatCount(config.sms.max_length)} characters
                  </p>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">Write the update message to preview it here.</p>
          )}
        </div>

        {blockers.length && (message.trim() || channels.length) ? (
          <ul className="space-y-1 text-[11px] text-slate-400" aria-label="Still needed">
            {blockers.slice(0, 3).map((item) => <li key={item}>• {item}</li>)}
          </ul>
        ) : null}

        <button type="button" className="focus-ring deck-button glint w-full justify-center px-4 py-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
          disabled={!ready} onClick={() => { setSendError(null); setConfirmOpen(true); }}>
          <Send size={14} aria-hidden="true" />
          Review and send
        </button>
        {sendError && !confirmOpen ? <p role="alert" className="text-[11px] text-rose-300">{sendError}</p> : null}
      </aside>

      <ConfirmAppUpdateDialog
        open={confirmOpen}
        facts={facts}
        busy={sending}
        error={sendError}
        onCancel={() => { if (!sending) setConfirmOpen(false); }}
        onConfirm={() => { void send(); }}
      />

      <ReauthDialog
        open={reauthOpen}
        actionLabel="Send app update"
        onClose={() => { pendingRetry.current = null; setReauthOpen(false); }}
        onReauthenticated={reauthenticated}
      />
    </div>
  );
}

function ChannelToggle({ checked, onChange, title, detail, icon, disabled }: {
  checked: boolean; onChange: (next: boolean) => void; title: string; detail: string; icon: ReactNode; disabled?: boolean;
}) {
  return (
    <label className={cn(
      "relative flex cursor-pointer gap-3 rounded-xl border p-3 transition focus-within:ring-2 focus-within:ring-[#8b75ff]/40",
      checked ? "border-[#8b75ff]/60 bg-[#8b75ff]/[0.09]" : "border-white/10 bg-white/[0.02] hover:border-white/20",
      disabled && "cursor-not-allowed opacity-50",
    )}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} className="sr-only" />
      <span className={cn("mt-0.5 shrink-0", checked ? "text-[#cfc5ff]" : "text-slate-400")} aria-hidden="true">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-100">{title}</span>
        <span className="mt-0.5 block text-xs leading-5 text-slate-400">{detail}</span>
      </span>
      <span className={cn("mt-1 grid h-4 w-4 shrink-0 place-items-center rounded border-2", checked ? "border-[#a895ff] bg-[#a895ff] text-[#0b0d1a]" : "border-slate-600")} aria-hidden="true">
        {checked ? <CheckCircle2 size={12} /> : null}
      </span>
    </label>
  );
}

type ConfirmFacts = {
  channels: AppUpdateChannel[];
  inAppReach: number;
  smsReach: number;
  link: string | null;
  message: string;
  smsText: string;
  approvalNeeded: boolean;
};

function ConfirmAppUpdateDialog({ open, facts, busy, error, onCancel, onConfirm }: {
  open: boolean; facts: ConfirmFacts | null; busy: boolean; error: string | null; onCancel: () => void; onConfirm: () => void;
}) {
  const [typed, setTyped] = useState("");
  useEffect(() => { if (open) setTyped(""); }, [open]);
  if (!facts) return null;
  const hasSms = facts.channels.includes("sms");
  const hasInApp = facts.channels.includes("in_app");
  // Texts are the irreversible, billed part; above the threshold the count is
  // typed out before sending, exactly like the SMS campaign composer.
  const confirmReach = hasSms ? facts.smsReach : facts.inAppReach;
  const needsTyping = confirmReach >= TYPED_CONFIRMATION_FROM;
  const typedOk = !needsTyping || typed.replace(/\D/g, "") === String(confirmReach);

  return (
    <Modal
      open={open}
      onClose={onCancel}
      busy={busy}
      title="Send this app update?"
      footer={(
        <>
          <button type="button" className={secondaryButton} onClick={onCancel} disabled={busy}>Back to editing</button>
          <button type="button" className="focus-ring deck-button glint px-4 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
            onClick={onConfirm} disabled={busy || !typedOk}>
            {busy ? <CircleDashed size={14} className="animate-spin" aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}
            {busy ? "Sending…" : "Send app update"}
          </button>
        </>
      )}
    >
      <div className="space-y-4">
        <dl className="grid grid-cols-[8rem_1fr] gap-x-3 gap-y-2 text-xs">
          <dt className="text-slate-500">Channels</dt><dd className="font-semibold text-white">{channelSummary(facts.channels)}</dd>
          {hasInApp ? (<><dt className="text-slate-500">In-app</dt><dd className="text-slate-200">{plural(facts.inAppReach, "account", "accounts")}</dd></>) : null}
          {hasSms ? (<><dt className="text-slate-500">SMS</dt><dd className="text-slate-200">{plural(facts.smsReach, "phone number", "phone numbers")}</dd></>) : null}
          <dt className="text-slate-500">Download link</dt>
          <dd className="break-all text-slate-200">{facts.link ?? "Not included"}</dd>
          {hasSms && facts.approvalNeeded ? (
            <><dt className="text-slate-500">Approval</dt><dd className="text-amber-200">The texts wait for a second administrator; the in-app announcement publishes now.</dd></>
          ) : null}
        </dl>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Message</p>
          <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-white/[0.07] bg-black/30 p-3 text-xs leading-5 text-slate-200">
            {facts.message}
          </p>
          {hasSms ? (
            <>
              <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Texted exactly as</p>
              <p className="mt-1 whitespace-pre-wrap break-words rounded-lg border border-white/[0.07] bg-black/30 p-3 text-xs leading-5 text-slate-200">{facts.smsText}</p>
            </>
          ) : null}
        </div>
        {hasSms ? (
          <Notice tone="warning" icon={<AlertTriangle size={14} />}>
            A text cannot be recalled once the provider has it. The in-app announcement is visible as soon as it publishes.
          </Notice>
        ) : null}
        {needsTyping ? (
          <label className="block text-xs font-semibold text-slate-200">
            Type {formatCount(confirmReach)} to confirm the number of people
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

function AppUpdateResult({ result, onWriteAnother }: { result: AppUpdateNotifyOut; onWriteAnother: () => void }) {
  const inApp = result.in_app;
  const sms = result.sms;
  return (
    <section className="nx-panel space-y-5 p-4 sm:p-6" role="status" aria-label="App update sent">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-emerald-400/25 bg-emerald-400/10 text-emerald-200" aria-hidden="true">
          <CheckCircle2 size={18} />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-slate-100">
            {inApp && sms ? "The announcement is live and the texts are queued" : inApp ? "The announcement is live" : "The texts are queued"}
          </h2>
          <p className="mt-1 text-xs leading-5 text-slate-400">
            {result.version ? `BROKA ${result.version}. ` : ""}
            {result.download_link ? `Download link: ${result.download_link}` : "No download link was included."}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {inApp ? (
          <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-200/80">In-app announcement</p>
            <p className="mt-1 text-sm font-semibold text-slate-100">{inApp.title}</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-slate-400">{inApp.body}</p>
            <p className="mt-2 text-[11px] text-slate-500">
              Published to {plural(inApp.audience, "account", "accounts")} · status {inApp.status}
            </p>
          </div>
        ) : null}
        {sms ? (
          <div className="rounded-xl border border-white/[0.07] bg-black/20 p-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#cfc5ff]">SMS</p>
            {sms.approval_required ? (
              <>
                <p className="mt-1 text-sm font-semibold text-amber-200">Waiting for a second administrator</p>
                <p className="mt-1 text-xs leading-5 text-slate-400">
                  {plural(sms.recipients, "recipient", "recipients")}. The texts go out once another administrator approves the request in Approvals.
                </p>
                {sms.approval_id ? <p className="mt-2 break-all text-[11px] text-slate-500">Approval {sms.approval_id}</p> : null}
              </>
            ) : (
              <>
                <p className="mt-1 text-sm font-semibold text-slate-100">Queued to {plural(sms.recipients, "recipient", "recipients")}</p>
                <p className="mt-1 text-xs leading-5 text-slate-400">
                  {sms.sms_segments ? `${plural(sms.sms_segments, "part", "parts")} per text. ` : ""}
                  {sms.estimated_cost ? `Estimated cost about ${formatMoneyMinor(sms.estimated_cost.amount_minor, sms.estimated_cost.currency)}. ` : ""}
                  Status {sms.status}. Quiet hours (21:00–07:00 EAT) may hold the texts.
                </p>
              </>
            )}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="focus-ring deck-button glint px-4 py-2 text-xs" onClick={onWriteAnother}>Send another update</button>
      </div>
    </section>
  );
}

function AppUpdateHistory({ onRefresh }: { onRefresh: () => void }) {
  const [offset, setOffset] = useState(0);
  const history = useAppUpdateHistory({ offset, limit: PAGE });
  const items = history.data?.items ?? [];
  const total = history.data?.total ?? 0;

  return (
    <section className="nx-panel p-4 sm:p-5" aria-labelledby="app-update-history-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="app-update-history-title" className="text-sm font-semibold text-slate-100">App update history</h2>
          <p className="mt-0.5 text-xs text-slate-500">Every update announced from this screen, and what became of each channel.</p>
        </div>
        <button type="button" className={secondaryButton} onClick={() => { history.refetch(); onRefresh(); }}>
          <RefreshCw size={13} aria-hidden="true" /> Refresh
        </button>
      </div>

      <div className="mt-4">
        {history.isLoading ? <ResourceState state="loading" message="Loading app updates…" /> : null}
        {history.error ? (
          <ResourceState state="error" message={history.error.message}
            action={<button type="button" className={secondaryButton} onClick={() => history.refetch()}>Try again</button>} />
        ) : null}
        {!history.isLoading && !history.error && !items.length ? (
          <ResourceState state="empty" message="No app updates announced yet. The first one appears here." />
        ) : null}
        {items.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="text-[10px] uppercase tracking-[0.14em] text-slate-500">
                <tr>
                  <th scope="col" className="px-2 py-2 font-bold">Update</th>
                  <th scope="col" className="px-2 py-2 font-bold">Channels</th>
                  <th scope="col" className="px-2 py-2 font-bold">Download link</th>
                  <th scope="col" className="px-2 py-2 font-bold">Status</th>
                  <th scope="col" className="px-2 py-2 font-bold">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {items.map((item) => <HistoryRow key={item.id} item={item} />)}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      {total > PAGE ? (
        <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
          <span>{formatCount(offset + 1)}–{formatCount(Math.min(offset + PAGE, total))} of {formatCount(total)}</span>
          <div className="flex gap-2">
            <button type="button" className={secondaryButton} disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))} aria-label="Previous page"><ChevronLeft size={14} /></button>
            <button type="button" className={secondaryButton} disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)} aria-label="Next page"><ChevronRight size={14} /></button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function HistoryRow({ item }: { item: AppUpdateHistoryItem }) {
  const meta = STATUS_META[item.status];
  const details: string[] = [];
  if (item.in_app?.audience_count) details.push(`${formatCount(item.in_app.audience_count)} in-app`);
  if (item.sms?.recipient_count) details.push(`${formatCount(item.sms.recipient_count)} by SMS`);
  return (
    <tr className="align-top">
      <td className="max-w-[24rem] px-2 py-3">
        <p className="font-semibold text-slate-100">
          {item.version ? `BROKA ${item.version}` : item.title ?? "BROKA app update"}
        </p>
        <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap break-words text-[11px] leading-5 text-slate-400">{item.message}</p>
        <p className="mt-1 text-[10px] uppercase tracking-[0.12em] text-slate-500">
          by {item.created_by.name}{details.length ? ` · ${details.join(" · ")}` : ""}
        </p>
      </td>
      <td className="px-2 py-3">
        <div className="flex flex-wrap gap-1.5">
          {item.channels.map((channel) => (
            <span key={channel} className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] font-semibold text-slate-300">
              {channel === "sms" ? <MessageSquareText size={11} className="text-[#a895ff]" aria-hidden="true" /> : <Smartphone size={11} className="text-cyan-300" aria-hidden="true" />}
              {CHANNEL_LABEL[channel]}
            </span>
          ))}
        </div>
      </td>
      <td className="max-w-[15rem] px-2 py-3">
        {item.download_link ? (
          <span className="inline-flex items-start gap-1.5 text-slate-300" title={item.download_link}>
            <Download size={12} className="mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="truncate">{item.download_link}</span>
          </span>
        ) : (
          <span className="text-slate-500">Not included</span>
        )}
      </td>
      <td className="px-2 py-3"><StatusBadge tone={meta.tone}>{meta.label}</StatusBadge></td>
      <td className="whitespace-nowrap px-2 py-3 text-slate-400" title={item.created_at ? formatKenyaTime(item.created_at) : undefined}>
        <RelativeTime iso={item.created_at} />
      </td>
    </tr>
  );
}
