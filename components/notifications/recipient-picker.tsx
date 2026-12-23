"use client";

import { CheckCircle2, CircleDashed, ClipboardList, Plus, Search, Trash2, UserPlus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { inputClass, secondaryButton } from "@/components/notifications/ui";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { NotificationChannel, NotificationPurpose, Recipient } from "@/lib/api/notification-schemas";
import { NOTIFICATION_MAX_CONTACTS } from "@/lib/api/notification-schemas";
import { lookupRecipients } from "@/lib/api/notifications";
import { LOOKUP_REASONS, formatCount, splitPasted } from "@/lib/notifications/format";
import { cn } from "@/lib/utils";

type Props = {
  channel: NotificationChannel;
  purpose: NotificationPurpose;
  includeUnverified: boolean;
  selected: Recipient[];
  onChange: (next: Recipient[]) => void;
};

function contactLine(person: Recipient, channel: NotificationChannel): string {
  const primary = channel === "sms" ? person.phone : person.email;
  const secondary = channel === "sms" ? person.email : person.phone;
  return [primary ?? (channel === "sms" ? "No phone" : "No email"), secondary].filter(Boolean).join(" · ");
}

function Reach({ person }: { person: Recipient }) {
  if (person.reachable) {
    return <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300"><CheckCircle2 size={11} aria-hidden="true" />Reachable</span>;
  }
  return <span className="text-[10px] font-semibold text-amber-300">{LOOKUP_REASONS[person.reason ?? ""] ?? "Not reachable"}</span>;
}

/**
 * Pick people by name, phone number or email - never by account id. Each
 * person is kept by their phone number (unique to an account), which is what
 * the broadcast's audience names. Whether the broadcast reaches them depends
 * on the channel and purpose, so their status is checked again when either
 * changes.
 */
export function RecipientPicker({ channel, purpose, includeUnverified, selected, onChange }: Props) {
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query.trim(), 300);
  const [results, setResults] = useState<Recipient[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [pasteBusy, setPasteBusy] = useState(false);
  const [pasteReport, setPasteReport] = useState<{ added: number; already: number; unmatched: string[]; invalid: string[] } | null>(null);
  const selectedKeys = useMemo(() => new Set(selected.map((person) => person.key)), [selected]);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  useEffect(() => {
    if (debounced.length < 2) {
      setResults([]);
      setSearchError(null);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    lookupRecipients({ channel, purpose, include_unverified: includeUnverified, query: debounced }, controller.signal)
      .then((response) => { setResults(response.items); setSearchError(null); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setSearchError(error instanceof Error ? error.message : "Search failed.");
      })
      .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    return () => controller.abort();
  }, [debounced, channel, purpose, includeUnverified]);

  // Who can be reached changes with the channel and purpose: check the
  // picked people again.
  const recheckKey = `${channel}:${purpose}:${includeUnverified}`;
  useEffect(() => {
    const current = selectedRef.current;
    if (!current.length) return;
    const controller = new AbortController();
    lookupRecipients({ channel, purpose, include_unverified: includeUnverified, contacts: current.map((person) => person.key) }, controller.signal)
      .then((response) => {
        const fresh = new Map(response.items.map((person) => [person.key, person]));
        onChange(selectedRef.current.map((person) => fresh.get(person.key) ?? person));
      })
      .catch(() => undefined);
    return () => controller.abort();
    // Only a change of channel, purpose or widening re-checks the list; the
    // list itself is read through selectedRef.
  }, [recheckKey]);

  function add(people: Recipient[]) {
    const next = [...selected];
    const keys = new Set(selectedKeys);
    for (const person of people) {
      if (keys.has(person.key) || next.length >= NOTIFICATION_MAX_CONTACTS) continue;
      keys.add(person.key);
      next.push(person);
    }
    onChange(next);
    return next.length - selected.length;
  }

  async function checkPasted() {
    const entries = splitPasted(pasted);
    if (!entries.length || pasteBusy) return;
    setPasteBusy(true);
    setPasteReport(null);
    try {
      const capped = entries.slice(0, NOTIFICATION_MAX_CONTACTS);
      const response = await lookupRecipients({ channel, purpose, include_unverified: includeUnverified, contacts: capped });
      const added = add(response.items);
      setPasteReport({ added, already: response.items.length - added, unmatched: response.unmatched, invalid: response.invalid });
      if (!response.unmatched.length && !response.invalid.length) setPasted("");
    } catch (error) {
      setPasteReport({ added: 0, already: 0, unmatched: [], invalid: [] });
      setSearchError(error instanceof Error ? error.message : "Unable to check that list.");
    } finally {
      setPasteBusy(false);
    }
  }

  const reachable = selected.filter((person) => person.reachable).length;

  return (
    <div className="space-y-3">
      <div className="relative">
        <label className="block text-xs font-semibold text-slate-200">
          Find people by name, phone number or email
          <span className="relative block">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 mt-[3px] -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="e.g. Wanjiru, 0712 345 678 or name@example.com"
              className={cn(inputClass, "pl-9")}
              aria-describedby="picker-help"
              autoComplete="off"
            />
          </span>
        </label>
        <p id="picker-help" className="mt-1 text-[11px] text-slate-500">Type at least two characters. Results show whether this message would reach each person.</p>
        {searching ? <CircleDashed size={14} className="absolute right-3 top-9 animate-spin text-slate-500" aria-label="Searching" /> : null}
      </div>
      {searchError ? <p role="alert" className="text-xs text-rose-300">{searchError}</p> : null}
      {debounced.length >= 2 && !searching && !results.length && !searchError ? (
        <p className="text-xs text-slate-500">Nobody matches &ldquo;{debounced}&rdquo;.</p>
      ) : null}
      {results.length ? (
        <ul className="max-h-64 divide-y divide-white/[0.05] overflow-y-auto rounded-xl border border-white/[0.08] bg-black/20" aria-label="Search results">
          {results.map((person) => {
            const added = selectedKeys.has(person.key);
            return (
              <li key={person.key} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-100">{person.name}</p>
                  <p className="truncate text-[11px] text-slate-400">{contactLine(person, channel)}</p>
                  <Reach person={person} />
                </div>
                <button type="button" className={secondaryButton} disabled={added} onClick={() => add([person])}
                  aria-label={added ? `${person.name} is picked` : `Pick ${person.name}`}>
                  {added ? <CheckCircle2 size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
                  {added ? "Picked" : "Add"}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div>
        <button type="button" className="focus-ring inline-flex items-center gap-1.5 text-xs font-semibold text-[#a895ff] hover:text-white"
          aria-expanded={pasteOpen} onClick={() => setPasteOpen((open) => !open)}>
          <ClipboardList size={13} aria-hidden="true" />
          {pasteOpen ? "Hide the list box" : "Paste a list of phone numbers or emails"}
        </button>
        {pasteOpen ? (
          <div className="mt-2 space-y-2">
            <label className="block text-xs font-semibold text-slate-200">
              One per line, or separated by commas
              <textarea value={pasted} onChange={(event) => setPasted(event.target.value)} rows={4}
                className={cn(inputClass, "font-mono text-xs")} placeholder={"0712345678\n+254 733 000 111\njane@example.com"} />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={secondaryButton} onClick={checkPasted} disabled={pasteBusy || !pasted.trim()}>
                {pasteBusy ? <CircleDashed size={13} className="animate-spin" aria-hidden="true" /> : <UserPlus size={13} aria-hidden="true" />}
                Check and add
              </button>
              <span className="text-[11px] text-slate-500">{formatCount(splitPasted(pasted).length)} entries · up to {formatCount(NOTIFICATION_MAX_CONTACTS)}</span>
            </div>
            {pasteReport ? (
              <div className="space-y-1 text-xs" role="status">
                <p className="text-emerald-300">{formatCount(pasteReport.added)} added{pasteReport.already ? `, ${formatCount(pasteReport.already)} already picked` : ""}.</p>
                {pasteReport.unmatched.length ? (
                  <p className="text-amber-200">No BROKA account for: {pasteReport.unmatched.slice(0, 8).join(", ")}{pasteReport.unmatched.length > 8 ? ` and ${pasteReport.unmatched.length - 8} more` : ""}</p>
                ) : null}
                {pasteReport.invalid.length ? (
                  <p className="text-rose-300">Not a phone number or email: {pasteReport.invalid.slice(0, 8).join(", ")}</p>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="rounded-xl border border-white/[0.08] bg-black/20">
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
          <p className="text-xs font-semibold text-slate-200">
            {selected.length ? `${formatCount(selected.length)} picked · ${formatCount(reachable)} reachable` : "Nobody picked yet"}
          </p>
          {selected.length ? (
            <button type="button" className="focus-ring inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-white" onClick={() => onChange([])}>
              <Trash2 size={12} aria-hidden="true" />Clear all
            </button>
          ) : null}
        </div>
        {selected.length ? (
          <ul className="max-h-72 divide-y divide-white/[0.05] overflow-y-auto" aria-label="Picked people">
            {selected.map((person) => (
              <li key={person.key} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm text-slate-100">{person.name}</p>
                  <p className="truncate text-[11px] text-slate-400">{contactLine(person, channel)}</p>
                  <Reach person={person} />
                </div>
                <button type="button" className="focus-ring rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
                  onClick={() => onChange(selected.filter((item) => item.key !== person.key))} aria-label={`Remove ${person.name}`}>
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-3 py-4 text-xs text-slate-500">Search above or paste a list. Each person is kept by their phone number, never their account id.</p>
        )}
      </div>
    </div>
  );
}
