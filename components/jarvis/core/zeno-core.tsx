"use client";

import { useId } from "react";

import type { ZenoAvailability } from "@/components/jarvis/provider";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";

// JARVIS / Zeno's visible presence. The holographic BROKA core sits inside
// accessible orbital telemetry rings that reflect real readiness and active
// investigation state. Motion is CSS transform only and stops for reduced-motion.

export type CoreState = "checking" | "ready" | "analysing" | "attention" | "disabled" | "unavailable";

export const CORE_LABEL: Record<CoreState, string> = {
  checking: "Checking Zeno readiness",
  ready: "Zeno is ready",
  analysing: "Zeno is investigating",
  attention: "The model gateway is not ready",
  disabled: "Jarvis Mode is not enabled",
  unavailable: "Zeno cannot be reached",
};

/** The state the core shows. A disabled or unreachable Zeno wins over an investigation that cannot be running. */
export function coreStateFor(input: { availability: ZenoAvailability; investigating: boolean }): CoreState {
  if (input.availability === "disabled") return "disabled";
  if (input.availability === "unavailable") return "unavailable";
  if (input.availability === "checking") return "checking";
  if (input.availability === "model-not-ready") return "attention";
  return input.investigating ? "analysing" : "ready";
}

const COLOURS: Record<CoreState, { from: string; to: string; glow: string }> = {
  checking: { from: "#947bff", to: "#64748b", glow: "rgba(148,123,255,0.28)" },
  ready: { from: "#55ddf2", to: "#947bff", glow: "rgba(85,221,242,0.34)" },
  analysing: { from: "#947bff", to: "#55ddf2", glow: "rgba(148,123,255,0.52)" },
  attention: { from: "#e7bd68", to: "#ff718d", glow: "rgba(231,189,104,0.35)" },
  disabled: { from: "#475569", to: "#334155", glow: "rgba(71,85,105,0.16)" },
  unavailable: { from: "#ff718d", to: "#7f1d1d", glow: "rgba(255,113,141,0.32)" },
};

const SIZE_CLASSES = {
  sm: "h-11 w-11",
  lg: "h-44 w-44",
  hero: "h-52 w-52 sm:h-60 sm:w-60",
} as const;

export function ZenoCore({
  state,
  size = "sm",
  voiceActive = false,
  className,
}: {
  state: CoreState;
  size?: "sm" | "lg" | "hero";
  voiceActive?: boolean;
  className?: string;
}) {
  const idBase = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const ringGradientId = `jv-ring-${idBase}`;
  const reduced = useReducedMotion();
  const colours = COLOURS[state];
  const moving = !reduced;

  const isDimmed = state === "disabled" || state === "unavailable";
  const isLarge = size === "lg" || size === "hero";
  const coreSrc = isLarge ? "/jarvis/jarvis-core.webp" : "/jarvis/jarvis-orb-sm.webp";

  const outerMotion = moving && (state === "analysing" || voiceActive ? "jv-orbit" : state === "ready" ? "jv-orbit-slow" : undefined);
  const innerMotion = moving && !isDimmed ? "jv-orbit-reverse" : undefined;

  return (
    <div
      className={cn(
        "jv-core-stage shrink-0",
        SIZE_CLASSES[size],
        className,
      )}
    >
      {/* Ambient radial halo */}
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute -inset-2 rounded-full blur-xl transition-opacity duration-500",
          moving && (state === "analysing" || voiceActive) && "jv-breathe",
          isDimmed ? "opacity-20" : "opacity-85",
        )}
        style={{ background: `radial-gradient(circle, ${colours.glow} 0%, transparent 72%)` }}
      />

      {/* Luminous holographic BROKA core artwork */}
      <div
        className={cn(
          "pointer-events-none absolute overflow-hidden rounded-full border bg-[#03040a]",
          size === "hero" ? "inset-5" : size === "lg" ? "inset-4" : "inset-1",
          isDimmed
            ? "border-slate-500/30 opacity-45 grayscale"
            : state === "attention"
              ? "border-amber-300/45 shadow-[0_0_26px_rgba(231,189,104,0.35)]"
              : "border-[#55ddf2]/45 shadow-[0_0_32px_rgba(148,123,255,0.45)]",
        )}
        aria-hidden="true"
      >
        <img
          src={coreSrc}
          alt=""
          className="h-full w-full scale-110 object-cover"
        />
      </div>

      {/* Clean orbital energy arcs & accessible state description */}
      <svg
        viewBox="0 0 120 120"
        role="img"
        aria-label={CORE_LABEL[state]}
        className="relative z-10 h-full w-full"
      >
        <defs>
          <linearGradient id={ringGradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={colours.from} />
            <stop offset="1" stopColor={colours.to} />
          </linearGradient>
        </defs>

        <circle
          cx="60"
          cy="60"
          r="56"
          fill="none"
          stroke={isDimmed ? "rgba(148,163,184,0.14)" : "rgba(85,221,242,0.18)"}
          strokeWidth={isLarge ? "0.9" : "1.1"}
        />

        <g className={cn("jv-spin-origin", outerMotion)}>
          <circle
            cx="60"
            cy="60"
            r="53"
            fill="none"
            stroke={`url(#${ringGradientId})`}
            strokeWidth={isLarge ? "1.8" : "2.4"}
            strokeLinecap="round"
            strokeDasharray={state === "analysing" || voiceActive ? "125 210" : "92 245"}
            opacity={isDimmed ? 0.35 : 0.95}
          />
          {!isDimmed ? <circle cx="113" cy="60" r={isLarge ? "2" : "2.4"} fill={colours.from} /> : null}
        </g>

        {isLarge ? (
          <g className={cn("jv-spin-origin", innerMotion)}>
            <circle
              cx="60"
              cy="60"
              r="47"
              fill="none"
              stroke={colours.to}
              strokeOpacity={isDimmed ? 0.16 : 0.36}
              strokeWidth="1"
              strokeDasharray="58 240"
              strokeLinecap="round"
            />
          </g>
        ) : null}
      </svg>
    </div>
  );
}
