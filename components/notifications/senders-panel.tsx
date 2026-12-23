"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleDashed, MailPlus, Pencil, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";

import { Modal, Notice, dangerButton, inputClass, secondaryButton } from "@/components/notifications/ui";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { notificationKeys, useNotificationSenders } from "@/hooks/use-notifications";
import { SENDER_NAME_MAX, SenderRequestInSchema, type NotificationSender, type NotificationSenderList } from "@/lib/api/notification-schemas";
import { removeSender, renameSender, requestSenderEmail, verifySenderEmail } from "@/lib/api/notifications";
import { DOMAIN_META, formatKenyaTime } from "@/lib/notifications/format";

const SEND_AGAIN_AFTER_SECONDS = 60;

// Seconds left of `seconds` counted from `startedAt` (each new code),
// worked out on every render so the first one already shows it; the
// interval only asks for the next render.
function useCountdown(seconds: number | null, startedAt: number | null) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (seconds === null || startedAt === null) return;
    const timer = window.setInterval(() => {
      setTick((value) => value + 1);
      if (Date.now() - startedAt >= seconds * 1000) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [seconds, startedAt]);
  if (seconds === null || startedAt === null) return null;
  return Math.max(0, seconds - Math.floor((Date.now() - startedAt) / 1000));
}

function mmss(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function AddSender({ onAdded }: { onAdded: (sender: NotificationSender) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"details" | "code">("details");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expiresIn, setExpiresIn] = useState<number | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const expiry = useCountdown(expiresIn, sentAt);
  const againWait = useCountdown(sentAt === null ? null : SEND_AGAIN_AFTER_SECONDS, sentAt);

  const details = SenderRequestInSchema.safeParse({ email: email.trim(), ...(name.trim() ? { display_name: name.trim() } : {}) });

  async function requestCode(event?: FormEvent) {
    event?.preventDefault();
    if (busy || !details.success) {
      if (!details.success) setError(details.error.issues[0]?.message ?? "Check the address.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await requestSenderEmail(details.data);
      setStage("code");
      setCode("");
      setExpiresIn(response.expires_in_seconds);
      setSentAt(Date.now());
      setNotice(response.debug_code
        ? `Development server: the code is ${response.debug_code}.`
        : `We emailed a code to ${response.email}. Open that inbox and enter it here.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to send a code.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (busy || !details.success) return;
    setBusy(true);
    setError(null);
    try {
      const sender = await verifySenderEmail({ ...details.data, code: code.trim() });
      onAdded(sender);
      setStage("details");
      setEmail("");
      setName("");
      setCode("");
      setExpiresIn(null);
      setSentAt(null);
      setNotice(`${sender.from_header} is verified and ready to use.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to verify this sender.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="nx-panel space-y-4 p-4 sm:p-5" aria-labelledby="add-sender-title">
      <div className="flex items-start gap-3">
        <MailPlus size={17} className="mt-0.5 shrink-0 text-[#a895ff]" aria-hidden="true" />
        <div>
          <h2 id="add-sender-title" className="text-sm font-semibold text-slate-100">Add a sender</h2>
          <p className="mt-0.5 text-xs leading-5 text-slate-400">
            Any domain works - broka.co.ke today, broka.com tomorrow. We email a one-time code to the address to prove you can read its inbox.
            The email provider must also have the address&rsquo;s domain verified, or emails from it are refused.
          </p>
        </div>
      </div>
      {stage === "details" ? (
        <form onSubmit={requestCode} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label className="text-xs font-semibold text-slate-200">
            Email address
            <input type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(null); }}
              placeholder="marketing@broka.co.ke" className={inputClass} disabled={busy} autoComplete="off" />
          </label>
          <label className="text-xs font-semibold text-slate-200">
            Name people see <span className="font-normal text-slate-500">(optional)</span>
            <input value={name} onChange={(event) => { setName(event.target.value); setError(null); }} maxLength={SENDER_NAME_MAX}
              placeholder="BROKA Marketing" className={inputClass} disabled={busy} />
          </label>
          <button type="submit" className={`${secondaryButton} h-[42px]`} disabled={busy || !email.trim()}>
            {busy ? <CircleDashed size={13} className="animate-spin" aria-hidden="true" /> : null}
            Email me a code
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-3">
          <p className="text-xs text-slate-300">Code sent to <strong className="text-white">{email.trim()}</strong>{name.trim() ? <> as <strong className="text-white">{name.trim()}</strong></> : null}.</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-semibold text-slate-200">
              Verification code
              <input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 12))}
                inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" className={`${inputClass} w-40 font-mono tracking-[0.3em]`} disabled={busy} autoFocus />
            </label>
            <button type="submit" className="focus-ring deck-button glint h-[42px] px-4 text-xs disabled:opacity-50" disabled={busy || code.length < 4 || expiry === 0}>
              {busy ? <CircleDashed size={13} className="animate-spin" aria-hidden="true" /> : <ShieldCheck size={13} aria-hidden="true" />}
              Verify sender
            </button>
            <button type="button" className={`${secondaryButton} h-[42px]`} disabled={busy || (againWait ?? 0) > 0} onClick={() => requestCode()}>
              {(againWait ?? 0) > 0 ? `Send again in ${againWait}s` : "Send a new code"}
            </button>
            <button type="button" className="focus-ring h-[42px] px-2 text-xs font-semibold text-slate-400 hover:text-white" onClick={() => { setStage("details"); setNotice(null); setError(null); }} disabled={busy}>
              Change address
            </button>
          </div>
          {expiry !== null ? (
            <p className={`text-[11px] ${expiry === 0 ? "text-rose-300" : "text-slate-500"}`}>
              {expiry === 0 ? "This code has expired. Send a new one." : `The code expires in ${mmss(expiry)}.`}
            </p>
          ) : null}
        </form>
      )}
      {notice ? <Notice tone="success" icon={<CheckCircle2 size={14} />}>{notice}</Notice> : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
    </section>
  );
}

function SenderRow({ sender, onChanged, onRemoved }: { sender: NotificationSender; onChanged: (sender: NotificationSender) => void; onRemoved: (id: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(sender.display_name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const domain = DOMAIN_META[sender.domain_status];

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onChanged(await renameSender(sender.id, name.trim() || null));
      setEditing(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to rename this sender.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await removeSender(sender.id);
      setConfirmRemove(false);
      onRemoved(sender.id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to remove this sender.");
      setConfirmRemove(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-2 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-100">{sender.from_header}</p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {sender.is_default ? "Default sender, set by BROKA_ADMIN_EMAIL_FROM on the server" : `Verified ${formatKenyaTime(sender.verified_at)}${sender.added_by ? ` by ${sender.added_by}` : ""}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={domain.tone}>{domain.label}</StatusBadge>
          {!sender.is_default ? (
            <>
              <button type="button" className={secondaryButton} onClick={() => { setEditing((open) => !open); setName(sender.display_name ?? ""); }} aria-label={`Rename ${sender.email}`}>
                <Pencil size={12} aria-hidden="true" />Rename
              </button>
              <button type="button" className={dangerButton} onClick={() => setConfirmRemove(true)} aria-label={`Remove ${sender.email}`}>
                <Trash2 size={12} aria-hidden="true" />Remove
              </button>
            </>
          ) : null}
        </div>
      </div>
      {sender.domain_status !== "verified" && sender.domain_status !== "unknown" ? <p className="text-[11px] text-slate-400">{domain.help}</p> : null}
      {editing ? (
        <form onSubmit={save} className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-slate-200">
            Name people see
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={SENDER_NAME_MAX} className={`${inputClass} w-64`} placeholder="Leave empty for the bare address" />
          </label>
          <button type="submit" className={secondaryButton} disabled={busy}>{busy ? <CircleDashed size={12} className="animate-spin" aria-hidden="true" /> : null}Save</button>
        </form>
      ) : null}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Modal open={confirmRemove} onClose={() => setConfirmRemove(false)} busy={busy} title={`Remove ${sender.email}?`}
        footer={(
          <>
            <button type="button" className={secondaryButton} onClick={() => setConfirmRemove(false)} disabled={busy}>Keep it</button>
            <button type="button" className={dangerButton} onClick={remove} disabled={busy}>Remove sender</button>
          </>
        )}>
        <p className="text-xs leading-5 text-slate-300">New broadcasts can no longer use it. Adding it again takes a new code sent to that inbox. Broadcasts already sent keep their record.</p>
      </Modal>
    </li>
  );
}

export function SendersPanel() {
  const senders = useNotificationSenders();
  const client = useQueryClient();
  const [checking, setChecking] = useState(false);

  function update(change: (items: NotificationSender[]) => NotificationSender[]) {
    client.setQueryData<NotificationSenderList>(notificationKeys.senders, (current) => current ? { ...current, items: change(current.items) } : current);
    void client.invalidateQueries({ queryKey: notificationKeys.senders });
  }

  async function recheck() {
    setChecking(true);
    try {
      const response = await fetch("/api/broka/admin/notifications/senders?refresh=true", { credentials: "same-origin", cache: "no-store" });
      if (response.ok) client.setQueryData(notificationKeys.senders, await response.json());
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="nx-panel overflow-hidden" aria-labelledby="senders-title">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3">
          <h2 id="senders-title" className="text-sm font-semibold text-slate-100">Verified senders</h2>
          <button type="button" className="focus-ring inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white" onClick={recheck} disabled={checking}>
            <RefreshCw size={12} className={checking ? "animate-spin" : undefined} aria-hidden="true" />Check domains again
          </button>
        </div>
        {senders.isLoading ? <div className="p-4"><ResourceState state="loading" message="Loading senders…" /></div> : null}
        {senders.error ? <div className="p-4"><ResourceState state="error" message={senders.error.message} /></div> : null}
        {senders.data ? (
          <>
            {!senders.data.domains_checked ? (
              <p className="border-b border-white/[0.06] px-4 py-2 text-[11px] text-slate-500">Domain status could not be read from the email provider (a sending-only key cannot list domains). Send yourself a test before a broadcast.</p>
            ) : null}
            <ul className="divide-y divide-white/[0.06]">
              {senders.data.items.map((sender) => (
                <SenderRow key={sender.id} sender={sender}
                  onChanged={(next) => update((items) => items.map((item) => (item.id === next.id ? next : item)))}
                  onRemoved={(id) => update((items) => items.filter((item) => item.id !== id))} />
              ))}
            </ul>
          </>
        ) : null}
      </section>
      <AddSender onAdded={(sender) => update((items) => [...items.filter((item) => item.id !== sender.id), sender])} />
    </div>
  );
}
