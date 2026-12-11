"use client";

import { useId } from "react";

import type { ZenoAvailability } from "@/components/jarvis/provider";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";

import styles from "./core.module.css";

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

const COLOURS: Record<CoreState, { from: string; to: string; core: string; dot: string }> = {
  checking: { from: "#947bff", to: "#64748b", core: "#94a3b8", dot: "#cbd5e1" },
  ready: { from: "#55ddf2", to: "#947bff", core: "#55ddf2", dot: "#e0fbff" },
  analysing: { from: "#947bff", to: "#55ddf2", core: "#947bff", dot: "#ded8ff" },
  attention: { from: "#e7bd68", to: "#ff718d", core: "#e7bd68", dot: "#fff3c4" },
  disabled: { from: "#475569", to: "#334155", core: "#475569", dot: "#94a3b8" },
  unavailable: { from: "#ff718d", to: "#7f1d1d", core: "#ff718d", dot: "#ffe4e6" },
};

const TICKS = Array.from({ length: 24 }, (_, index) => index);

export function ZenoCore({ state, size = "sm", className }: { state: CoreState; size?: "sm" | "lg"; className?: string }) {
  const idBase = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const ringGradientId = `jv-ring-${idBase}`;
  const haloGradientId = `jv-halo-${idBase}`;
  const reduced = useReducedMotion();
  const colours = COLOURS[state];
  const moving = !reduced;

  const outerMotion = moving && (state === "analysing" ? "jv-orbit" : state === "ready" ? "jv-orbit-slow" : undefined);
  const innerMotion = moving && state !== "disabled" && state !== "unavailable" ? "jv-orbit-reverse" : undefined;
  const dotMotion = moving && (state === "ready" || state === "checking" || state === "analysing") ? "jv-breathe" : undefined;

  const isDimmed = state === "disabled" || state === "unavailable";
  const coreSrc = size === "lg" ? "/jarvis/jarvis-core.webp" : "/jarvis/jarvis-orb-sm.webp";

  return (
    <div
      className={cn(
        "relative inline-grid shrink-0 place-items-center",
        size === "lg" ? "h-44 w-44" : "h-11 w-11",
        className,
      )}
    >
      {/* Custom holographic BROKA intelligence core */}
      <div
        className={cn(
          "pointer-events-none absolute overflow-hidden rounded-full border",
          size === "lg" ? "inset-5" : "inset-1.5",
          isDimmed
            ? "border-slate-500/30 opacity-45 grayscale"
            : state === "attention"
              ? "border-amber-300/40 sepia-[.25]"
              : "border-[#947bff]/40 shadow-[0_0_28px_rgba(148,123,255,0.4)]",
        )}
        aria-hidden="true"
      >
        <img
          src={coreSrc}
          alt=""
          className="h-full w-full scale-110 object-cover"
        />
      </div>

      {/* Accessible orbital telemetry rings */}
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
          <radialGradient id={haloGradientId}>
            <stop offset="0" stopColor={colours.core} stopOpacity="0.18" />
            <stop offset="0.6" stopColor={colours.from} stopOpacity="0.08" />
            <stop offset="1" stopColor={colours.to} stopOpacity="0" />
          </radialGradient>
        </defs>

        <circle cx="60" cy="60" r="58" fill={`url(#${haloGradientId})`} className={cn(moving && styles.halo)} />
        <circle cx="60" cy="60" r="55" fill="none" stroke="rgba(195,202,226,0.12)" strokeWidth="1" />

        <g className={cn(moving && styles.tickRing)}>
          {TICKS.map((index) => {
            const angle = (index / TICKS.length) * Math.PI * 2 - Math.PI / 2;
            const major = index % 6 === 0;
            const inner = major ? 46.5 : 48;
            const outer = 51;
            return (
              <line
                key={index}
                x1={60 + inner * Math.cos(angle)}
                y1={60 + inner * Math.sin(angle)}
                x2={60 + outer * Math.cos(angle)}
                y2={60 + outer * Math.sin(angle)}
                stroke={major ? colours.from : "rgba(195,202,226,0.28)"}
                strokeOpacity={major ? 0.65 : 0.8}
                strokeWidth={major ? 1.1 : 0.6}
                strokeLinecap="round"
              />
            );
          })}
        </g>

        <g className={cn("jv-spin-origin", outerMotion)}>
          <circle
            cx="60"
            cy="60"
            r="52"
            fill="none"
            stroke={`url(#${ringGradientId})`}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeDasharray={state === "analysing" ? "96 230" : "70 256"}
          />
          <circle cx="112" cy="60" r="2.2" fill={colours.dot} opacity="0.95" />
        </g>

        <g className={cn("jv-spin-origin", innerMotion)}>
          <circle cx="60" cy="60" r="43" fill="none" stroke={colours.from} strokeOpacity="0.45" strokeWidth="1" strokeDasharray="2 7" />
          <circle cx="60" cy="17" r="1.5" fill={colours.from} opacity="0.85" />
        </g>

        <circle
          cx="60"
          cy="108"
          r="2.4"
          fill={colours.dot}
          className={cn("origin-center", dotMotion)}
          style={{ transformOrigin: "60px 108px" }}
        />
      </svg>
    </div>
  );
}
