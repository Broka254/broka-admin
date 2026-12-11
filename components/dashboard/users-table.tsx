"use client";

import { Ban, Flag, ShieldCheck, ShieldOff } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

import type { AdminResourcePayloads, AccountStatusChangeIn } from "@/lib/api/schemas";
import {
  DURATION_LABELS,
  canSubmitAccountChange,
  statusLabel,
  submitAccountChange,
  type AccountChange,
  type SuspensionDuration,
} from "@/lib/api/account-status";
import { formatDateTime } from "@/lib/format";
import { StatusBadge } from "@/components/ui/primitives";
import { DataTable, type Column } from "@/components/dashboard/data-table";

type AdminUser = AdminResourcePayloads["users"][number];

type QuickActionKind = "flag" | "unflag" | "ban" | "suspend" | "restrict" | "reinstate";

function accountBadge(user: AdminUser) {
  const status = user.account_status ?? "active";
  if (status === "suspended") {
    const permanent = !user.suspended_until;
    return (
      <StatusBadge tone="danger">
        {permanent ? "Banned" : "Suspended"}
      </StatusBadge>
    );
  }
  if (status === "restricted") {
    return <StatusBadge tone="warning">Restricted</StatusBadge>;
  }
  if (user.is_flagged) {
    return <StatusBadge tone="danger">Flagged</StatusBadge>;
  }
  if (user.is_admin) {
    return <StatusBadge tone="warning">Admin</StatusBadge>;
  }
  if (user.is_verified) {
    return <StatusBadge tone="info">Verified</StatusBadge>;
  }
  return <StatusBadge tone="neutral">Standard</StatusBadge>;
}

const ACTION_TITLE: Record<QuickActionKind, string> = {
  flag: "Flag account",
  unflag: "Unflag account",
  ban: "Ban account permanently",
  suspend: "Suspend account",
  restrict: "Restrict account",
  reinstate: "Reinstate account",
};

export function UsersTable({ users, filter = "all" }: { users: AdminUser[]; filter?: string }) {
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<AdminUser | null>(null);
  const [kind, setKind] = useState<QuickActionKind>("flag");
  const [duration, setDuration] = useState<SuspensionDuration>("7d");
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [attemptKey, setAttemptKey] = useState<string | null>(null);

  const visibleUsers = filter === "admin" ? users.filter((user) => user.is_admin) : users;
  if (!visibleUsers.length) return <div className="p-5 text-sm text-slate-500">No users matched the backend response.</div>;

  function openAction(user: AdminUser, nextKind: QuickActionKind) {
    setTarget(user);
    setKind(nextKind);
    setDuration(nextKind === "ban" ? "permanent" : "7d");
    setReason("");
    setConfirmation("");
    setError(null);
    setBusy(false);
    setAttemptKey(crypto.randomUUID());
  }

  function closeModal() {
    setTarget(null);
    setReason("");
    setConfirmation("");
    setError(null);
    setBusy(false);
    setAttemptKey(null);
  }

  const isFlagAction = kind === "flag" || kind === "unflag";
  const reasonTrimmed = reason.trim();
  const reasonRequired = kind !== "unflag";
  const formReady =
    confirmation === "CONFIRM" &&
    (!reasonRequired || (reasonTrimmed.length >= 3 && reasonTrimmed.length <= 500));

  async function submitAction() {
    if (!target || !formReady) return;
    setBusy(true);
    setError(null);
    try {
      if (isFlagAction) {
        const res = await fetch(`/api/broka/users/${encodeURIComponent(target.id)}/${kind}`, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            "Content-Type": "application/json",
            "X-Idempotency-Key": attemptKey ?? crypto.randomUUID(),
          },
          body: JSON.stringify(reasonTrimmed ? { reason: reasonTrimmed } : {}),
        });
        const payload = (await res.json().catch(() => ({}))) as { message?: string };
        if (!res.ok) throw new Error(payload.message ?? `Failed to ${kind} user.`);
        setFeedback(`${target.name}: ${kind === "flag" ? "flagged" : "unflagged"}. Recorded in audit log.`);
      } else {
        const modRes = await fetch(`/api/broka/admin/users/${encodeURIComponent(target.id)}/moderation`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        const modPayload = (await modRes.json().catch(() => ({}))) as {
          status_version?: number;
          message?: string;
        };
        if (!modRes.ok || typeof modPayload.status_version !== "number") {
          throw new Error(modPayload.message ?? "Unable to read current account version.");
        }
        const change: AccountChange = kind === "ban" ? "suspend" : kind;
        const effectiveDuration: SuspensionDuration | null =
          kind === "ban" ? "permanent" : kind === "suspend" ? duration : null;
        if (
          !canSubmitAccountChange({
            change,
            duration: effectiveDuration,
            reason: reasonTrimmed,
            confirmation,
            expectedVersion: modPayload.status_version,
          })
        ) {
          throw new Error("Please enter a valid reason and type CONFIRM.");
        }
        const body: AccountStatusChangeIn = {
          reason: reasonTrimmed,
          expected_version: modPayload.status_version,
          ...(change === "suspend" && effectiveDuration ? { duration: effectiveDuration } : {}),
        };
        const state = await submitAccountChange(change, target.id, body);
        setFeedback(`${target.name}: now ${statusLabel(state)}. Recorded in audit log.`);
      }
      closeModal();
      void queryClient.invalidateQueries({ queryKey: ["broka-admin"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
      setBusy(false);
    }
  }

  const columns: Column<AdminUser>[] = [
    {
      key: "identity",
      header: "User",
      primary: true,
      render: (user) => (
        <div className="min-w-0">
          <Link href={`/users/${encodeURIComponent(user.id)}`} className="focus-ring cell-primary hover:text-[#ded8ff]">
            {user.name}
          </Link>
          <p className="cell-secondary truncate">{user.email ?? user.phone ?? "No contact supplied"}</p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Status",
      render: (user) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {accountBadge(user)}
          {user.is_flagged && (user.account_status === "restricted" || user.account_status === "suspended") ? (
            <StatusBadge tone="danger">Flagged</StatusBadge>
          ) : null}
        </div>
      ),
    },
    {
      key: "trust",
      header: "Trust",
      align: "right",
      render: (user) => (
        <div className="text-right">
          <span className="text-[12px] font-semibold tabular-nums text-slate-200">{user.trust_score}</span>
          <span className="block text-[10px] text-slate-500">{user.trust_band}</span>
          <div className="micro-bar ml-auto mt-1 w-16">
            <div className="micro-bar__fill" style={{ width: `${Math.max(0, Math.min(100, user.trust_score))}%` }} />
          </div>
        </div>
      ),
    },
    {
      key: "deals",
      header: "Completed deals",
      align: "right",
      render: (user) => <span className="tabular-nums text-slate-300">{user.completed_deals.toLocaleString("en-KE")}</span>,
    },
    {
      key: "rating",
      header: "Rating",
      align: "right",
      render: (user) => <span className="tabular-nums text-slate-300">{user.rating ?? "—"}</span>,
    },
    {
      key: "registered",
      header: "Registered",
      render: (user) => (
        <span className="text-[11px] text-slate-400">{user.created_at ? formatDateTime(user.created_at) : "—"}</span>
      ),
    },
    {
      key: "actions",
      header: "Moderation",
      align: "right",
      render: (user) => {
        if (user.is_admin) {
          return <span className="text-[10px] text-slate-600">Protected</span>;
        }
        const isRestrictedOrSuspended = user.account_status === "restricted" || user.account_status === "suspended";
        return (
          <div className="flex flex-wrap justify-end gap-1.5">
            <button
              type="button"
              onClick={() => openAction(user, user.is_flagged ? "unflag" : "flag")}
              className={`focus-ring inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                user.is_flagged
                  ? "border-amber-300/25 bg-amber-400/10 text-amber-200 hover:bg-amber-400/20"
                  : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-amber-300/30 hover:text-amber-200"
              }`}
              title={user.is_flagged ? "Unflag account" : "Flag account"}
            >
              {user.is_flagged ? <ShieldOff size={11} aria-hidden="true" /> : <Flag size={11} aria-hidden="true" />}
              {user.is_flagged ? "Unflag" : "Flag"}
            </button>
            {isRestrictedOrSuspended ? (
              <button
                type="button"
                onClick={() => openAction(user, "reinstate")}
                className="focus-ring inline-flex items-center gap-1 rounded-md border border-emerald-300/25 bg-emerald-400/10 px-2 py-1 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-400/20"
              >
                <ShieldCheck size={11} aria-hidden="true" />
                Reinstate
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAction(user, "ban")}
                className="focus-ring inline-flex items-center gap-1 rounded-md border border-rose-300/25 bg-rose-400/10 px-2 py-1 text-[11px] font-semibold text-rose-200 transition hover:bg-rose-400/20"
              >
                <Ban size={11} aria-hidden="true" />
                Ban / Suspend
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="relative">
      <div className="flex items-center gap-3 border-b border-white/[0.06] px-4 py-2" aria-hidden="true">
        <span className="serial shrink-0">IDENTITY REGISTER</span>
        <span className="coord-ticks min-w-0 flex-1" />
        <span className="serial shrink-0 tabular-nums">
          {visibleUsers.length} ROW{visibleUsers.length === 1 ? "" : "S"}
        </span>
      </div>
      {feedback ? (
        <div role="status" className="border-b border-emerald-400/20 bg-emerald-400/[0.06] px-4 py-2 text-xs text-emerald-200">
          {feedback}
        </div>
      ) : null}
      <DataTable rows={visibleUsers} columns={columns} label="Users" rowKey={(user) => user.id} />

      {target ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={ACTION_TITLE[kind]}>
          <div className="deck-surface deck-surface--raised hud-frame hud-frame--spectrum relative w-full max-w-md space-y-4 p-5 shadow-2xl">
            <div>
              <p className="font-display text-base font-semibold text-slate-100">{ACTION_TITLE[kind]}</p>
              <p className="mt-1 text-xs text-slate-400">
                Target: <span className="font-semibold text-slate-200">{target.name}</span> ({target.email ?? target.phone ?? target.id})
              </p>
            </div>

            {!isFlagAction && kind !== "reinstate" ? (
              <label className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Action
                <select
                  value={kind}
                  onChange={(event) => {
                    const next = event.target.value as QuickActionKind;
                    setKind(next);
                    if (next === "ban") setDuration("permanent");
                    else if (next === "suspend" && duration === "permanent") setDuration("7d");
                  }}
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#080a14] p-2.5 text-xs font-semibold text-slate-200 [&>option]:bg-[#0b0e1a]"
                >
                  <option value="ban">Ban permanently (cannot sign in)</option>
                  <option value="suspend">Suspend temporarily</option>
                  <option value="restrict">Restrict (can sign in, cannot transact)</option>
                </select>
              </label>
            ) : null}

            {kind === "suspend" ? (
              <label className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
                Suspension duration
                <select
                  value={duration}
                  onChange={(event) => setDuration(event.target.value as SuspensionDuration)}
                  className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#080a14] p-2.5 text-xs font-semibold text-slate-200 [&>option]:bg-[#0b0e1a]"
                >
                  {(Object.keys(DURATION_LABELS) as SuspensionDuration[]).map((opt) => (
                    <option key={opt} value={opt}>
                      {DURATION_LABELS[opt]}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <label className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
              Reason {reasonRequired ? "(required)" : "(optional)"}
              <textarea
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="State why this action is being taken for the audit log…"
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 p-2.5 text-xs text-slate-100 placeholder:text-slate-600 focus:border-[#8b75ff]/60 focus:outline-none"
              />
            </label>

            <label className="block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">
              Type CONFIRM to execute
              <input
                value={confirmation}
                onChange={(event) => setConfirmation(event.target.value)}
                placeholder="CONFIRM"
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-black/30 p-2.5 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-[#8b75ff]/60 focus:outline-none"
              />
            </label>

            {error ? <p role="alert" className="text-xs text-rose-200">{error}</p> : null}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeModal}
                disabled={busy}
                className="focus-ring rounded-lg border border-white/10 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void submitAction()}
                disabled={busy || !formReady}
                className="focus-ring rounded-lg border border-rose-300/30 bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? "Applying…" : ACTION_TITLE[kind]}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
