"use client";

import type { ReactNode } from "react";

import type { DeliverySummaryOut } from "@/lib/api/schemas";
import { cn } from "@/lib/utils";

type DeliveryEvidenceProps = {
  delivery?: Partial<DeliverySummaryOut> | null;
};

function metricValue(value: number | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toLocaleString() : "Unavailable";
}

function shareOf(value: number | undefined, total: number | undefined): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || !total || total <= 0) return undefined;
  return Math.max(0, Math.min(100, (value / total) * 100));
}

function EvidenceTile({ label, value, caption, accent = "text-white", tone = "default", share }: {
  label: string;
  value: ReactNode;
  caption: ReactNode;
  accent?: string;
  tone?: "default" | "amber";
  share?: number;
}) {
  return (
    <div className={cn("hud-frame hud-frame--dim relative rounded-xl border p-3 transition duration-200 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0", tone === "amber" ? "border-amber-400/20 bg-amber-400/[0.03]" : "border-white/[0.07] bg-white/[0.02] hover:border-[#8b75ff]/25")}>
      <span className={cn("serial block", tone === "amber" && "text-amber-300/80")}>{label}</span>
      <span className={cn("mt-1 block font-mono text-base font-bold", accent)}>{value}</span>
      {share !== undefined ? <div className="micro-bar mt-1.5" aria-hidden="true"><div className="micro-bar__fill" style={{ width: `${share}%` }} /></div> : null}
      <span className="mt-1 block text-[10px] text-slate-500">{caption}</span>
    </div>
  );
}

export function DeliveryEvidenceGrid({ delivery }: DeliveryEvidenceProps) {
  const total = delivery?.total_recipients;
  return (
    <div className="deck-stagger grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
      <EvidenceTile
        label="Total Recipients"
        value={metricValue(delivery?.total_recipients)}
        caption="Audience rows resolved by the backend"
        share={total ? 100 : undefined}
      />

      <EvidenceTile
        label="In-App Reads"
        value={metricValue(delivery?.read_count)}
        accent="text-emerald-400"
        caption="Read acknowledgements; not push delivery"
        share={shareOf(delivery?.read_count, total)}
      />

      <EvidenceTile
        label="FCM Accepted"
        value={metricValue(delivery?.provider_accepted)}
        accent="text-cyan-300"
        caption="Provider acceptance only; no device-display proof"
        share={shareOf(delivery?.provider_accepted, total)}
      />

      <EvidenceTile
        label="Device Delivery Evidence"
        value="Unavailable"
        accent="text-amber-200"
        tone="amber"
        caption={<>The API&apos;s <code>confirmed_delivered</code> value includes in-app availability, so it is not proof a device displayed the message.</>}
      />

      <EvidenceTile
        label="Pending / Queued"
        value={metricValue(delivery?.pending)}
        accent="text-amber-300"
        caption="In worker pipeline"
        share={shareOf(delivery?.pending, total)}
      />

      <EvidenceTile
        label="Failed / Retry"
        value={<>{metricValue(delivery?.failed)}<span className="ml-1 text-xs text-slate-500">({metricValue(delivery?.retry_scheduled)} queued)</span></>}
        accent="text-rose-400"
        caption="Retry queue is not success"
        share={shareOf(delivery?.failed, total)}
      />
    </div>
  );
}
