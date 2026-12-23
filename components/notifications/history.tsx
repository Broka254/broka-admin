"use client";

import { ChevronLeft, ChevronRight, Mail, MessageSquareText } from "lucide-react";
import { useState } from "react";

import { ProgressBar, secondaryButton } from "@/components/notifications/ui";
import { ResourceState, StatusBadge } from "@/components/ui/primitives";
import { RelativeTime } from "@/components/ui/relative-time";
import { Segmented } from "@/components/intelligence/visuals";
import { useNotificationHistory } from "@/hooks/use-notifications";
import { PURPOSE_META, STATUS_META, formatCount, formatKenyaTime, isActive, progressOf } from "@/lib/notifications/format";

const PAGE = 20;

export function History({ onOpen }: { onOpen: (id: string) => void }) {
  const [channel, setChannel] = useState<"" | "sms" | "email">("");
  const [state, setState] = useState<"" | "active" | "completed" | "cancelled" | "failed">("");
  const [offset, setOffset] = useState(0);
  const history = useNotificationHistory({ channel: channel || undefined, state: state || undefined, offset, limit: PAGE });
  const items = history.data?.items ?? [];
  const total = history.data?.total ?? 0;

  return (
    <section className="nx-panel p-4 sm:p-5" aria-labelledby="history-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="history-title" className="text-sm font-semibold text-slate-100">Sent and scheduled</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Channel filter" value={channel} onChange={(value) => { setChannel(value as typeof channel); setOffset(0); }}
            options={[{ value: "", label: "All" }, { value: "sms", label: "SMS" }, { value: "email", label: "Email" }]} />
          <select aria-label="Status filter" value={state} onChange={(event) => { setState(event.target.value as typeof state); setOffset(0); }}
            className="rounded-lg border border-white/10 bg-[#080a14] px-3 py-2 text-xs text-slate-100">
            <option value="">Any status</option>
            <option value="active">Scheduled or sending</option>
            <option value="completed">Finished</option>
            <option value="cancelled">Stopped</option>
            <option value="failed">Failed</option>
          </select>
        </div>
      </div>

      <div className="mt-4">
        {history.isLoading ? <ResourceState state="loading" message="Loading broadcasts…" /> : null}
        {history.error ? <ResourceState state="error" message={history.error.message} action={<button type="button" className={secondaryButton} onClick={() => history.refetch()}>Try again</button>} /> : null}
        {!history.isLoading && !history.error && !items.length ? (
          <ResourceState state="empty" message={channel || state ? "No broadcasts match these filters." : "Nothing sent yet. Your broadcasts appear here."} />
        ) : null}
        {items.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead className="text-[10px] uppercase tracking-[0.14em] text-slate-500">
                <tr>
                  <th scope="col" className="px-2 py-2 font-bold">Message</th>
                  <th scope="col" className="px-2 py-2 font-bold">Audience</th>
                  <th scope="col" className="px-2 py-2 font-bold">Progress</th>
                  <th scope="col" className="px-2 py-2 font-bold">Status</th>
                  <th scope="col" className="px-2 py-2 font-bold">When</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {items.map((item) => {
                  const progress = progressOf(item);
                  const meta = STATUS_META[item.status];
                  return (
                    <tr key={item.id} className="cursor-pointer align-top transition hover:bg-white/[0.03]" onClick={() => onOpen(item.id)}>
                      <td className="max-w-[22rem] px-2 py-3">
                        <button type="button" className="focus-ring flex w-full items-start gap-2 text-left" onClick={(event) => { event.stopPropagation(); onOpen(item.id); }}
                          aria-label={`Open ${item.channel === "sms" ? "SMS" : "email"}: ${item.subject ?? item.preview}`}>
                          {item.channel === "sms"
                            ? <MessageSquareText size={14} className="mt-0.5 shrink-0 text-cyan-300" aria-hidden="true" />
                            : <Mail size={14} className="mt-0.5 shrink-0 text-[#a895ff]" aria-hidden="true" />}
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-slate-100">{item.subject ?? item.preview}</span>
                            {item.subject ? <span className="block truncate text-[11px] text-slate-500">{item.preview}</span> : null}
                            <span className="mt-0.5 block text-[10px] uppercase tracking-[0.12em] text-slate-500">
                              {PURPOSE_META[item.purpose].short}{item.sender_email ? ` · ${item.sender_email}` : ""} · by {item.created_by.name}
                            </span>
                          </span>
                        </button>
                      </td>
                      <td className="px-2 py-3 text-slate-300">{item.audience.description}</td>
                      <td className="w-44 px-2 py-3">
                        <ProgressBar percent={progress.percent} tone={item.status === "failed" ? "rose" : item.status === "completed" ? "emerald" : "violet"} label="Progress" />
                        <p className="mt-1 text-[11px] text-slate-400">{formatCount(item.delivery.sent)} sent of {formatCount(progress.total)}{item.delivery.failed ? ` · ${formatCount(item.delivery.failed)} failed` : ""}</p>
                        {isActive(item.status) && item.delivery.waiting.quiet_hours ? (
                          <p className="text-[11px] text-cyan-200/80">Quiet hours: starts {formatKenyaTime(item.delivery.next_attempt_at)}</p>
                        ) : null}
                      </td>
                      <td className="px-2 py-3"><StatusBadge tone={meta.tone}>{meta.label}</StatusBadge></td>
                      <td className="whitespace-nowrap px-2 py-3 text-slate-400">
                        {item.status === "scheduled" && item.scheduled_for
                          ? <span title={item.scheduled_for}>{formatKenyaTime(item.scheduled_for)}</span>
                          : <RelativeTime iso={item.created_at} />}
                      </td>
                    </tr>
                  );
                })}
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
