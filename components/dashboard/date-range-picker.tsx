"use client";

import { useMemo } from "react";

import type { RevenueBucket } from "@/lib/api/revenue";
import type { DateRangeSelection } from "@/lib/date-range";

export type { DateRangeSelection };

interface DateRangePickerProps extends DateRangeSelection {
  onChange: (selection: DateRangeSelection) => void;
  showBucket?: boolean;
}

type Preset = "7d" | "30d" | "90d" | "custom";

function toISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function rangeForPreset(preset: Exclude<Preset, "custom">, bucket: RevenueBucket): DateRangeSelection {
  const days = preset === "7d" ? 7 : preset === "30d" ? 30 : 90;
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - (days - 1));
  return { from: toISODate(from), to: toISODate(to), bucket };
}

export function DateRangePicker({ from, to, bucket, onChange, showBucket = true }: DateRangePickerProps) {
  const activePreset = useMemo<Preset>(() => {
    for (const preset of ["7d", "30d", "90d"] as const) {
      const candidate = rangeForPreset(preset, bucket);
      if (candidate.from === from && candidate.to === to) return preset;
    }
    return "custom";
  }, [from, to, bucket]);

  const controlClass =
    "rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-slate-200 outline-none transition [color-scheme:dark] hover:border-[#8b75ff]/35 focus:border-[#8b75ff]/60 focus-visible:outline-2 focus-visible:outline-[#8b75ff]";

  return (
    <div className="deck-inset hud-frame hud-frame--dim relative p-3" role="group" aria-label="Date range">
      <div className="mb-2.5 flex items-center gap-3" aria-hidden="true">
        <span className="serial shrink-0">WINDOW</span>
        <span className="coord-ticks min-w-0 flex-1" />
        <span className="serial hidden shrink-0 tabular-nums sm:inline">{from} → {to}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(["7d", "30d", "90d"] as const).map((preset) => (
          <button
            key={preset}
            type="button"
            aria-pressed={activePreset === preset}
            onClick={() => onChange(rangeForPreset(preset, bucket))}
            className={
              activePreset === preset
                ? "relative overflow-hidden rounded-lg border border-[#8b75ff]/60 bg-[#8b75ff]/15 px-3 py-2 text-xs font-semibold text-white shadow-[0_0_24px_rgba(139,117,255,0.18)]"
                : "rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition hover:-translate-y-px motion-reduce:hover:translate-y-0 hover:border-[#8b75ff]/40 hover:text-white"
            }
          >
            {preset === "7d" ? "Last 7 days" : preset === "30d" ? "Last 30 days" : "Last 90 days"}
          </button>
        ))}
        <label className="flex items-center gap-1.5 text-xs text-slate-400">
          From
          <input
            type="date"
            aria-label="From date"
            value={from}
            max={to}
            required
            onChange={(event) => {
              if (event.target.value) onChange({ from: event.target.value, to, bucket });
            }}
            className={controlClass}
          />
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-400">
          Through
          <input
            type="date"
            aria-label="Through date"
            value={to}
            min={from}
            required
            onChange={(event) => {
              if (event.target.value) onChange({ from, to: event.target.value, bucket });
            }}
            className={controlClass}
          />
        </label>
        {showBucket ? (
          <label className="flex items-center gap-1.5 text-xs text-slate-400">
            Bucket
            <select
              aria-label="Bucket"
              value={bucket}
              onChange={(event) => onChange({ from, to, bucket: event.target.value as RevenueBucket })}
              className={controlClass}
            >
              <option value="day">Daily</option>
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
            </select>
          </label>
        ) : null}
      </div>
    </div>
  );
}
