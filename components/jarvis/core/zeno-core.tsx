"use client";

import { useId } from "react";

import type { ZenoAvailability } from "@/components/jarvis/provider";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { cn } from "@/lib/utils";

import styles from "./core.module.css";

// Zeno's visible presence. The core shows readiness at a glance and changes
// while an investigation runs. Its motion is CSS transform only, and it stops
// for reduced-motion readers, where the state is still conveyed in its label.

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
  checking: { from: "#8b75ff", to: "#64748b", core: "#94a3b8", dot: "#cbd5e1" },
  ready: { from: "#54d7e9", to: "#8b75ff", core: "#54d7e9", dot: "#e0fbff" },
  analysing: { from: "#8b75ff", to: "#54d7e9", core: "#8b75ff", dot: "#ded8ff" },
  attention: { from: "#dbb75d", to: "#fb7185", core: "#dbb75d", dot: "#fff3c4" },
  disabled: { from: "#475569", to: "#334155", core: "#475569", dot: "#94a3b8" },
  unavailable: { from: "#fb7185", to: "#7f1d1d", core: "#fb7185", dot: "#ffe4e6" },
};

// Twenty-four dial ticks; every sixth is a long mark.
const TICKS = Array.from({ length: 24 }, (_, index) => index);

export function ZenoCore({ state, size = "sm", className }: { state: CoreState; size?: "xs" | "sm" | "lg"; className?: string }) {
  // useId can contain characters that are unsafe inside url(#...), so only
  // letters, digits, underscores and hyphens are kept.
  const idBase = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const ringGradientId = `jv-ring-${idBase}`;
  const coreGradientId = `jv-core-${idBase}`;
  const haloGradientId = `jv-halo-${idBase}`;
  const sphereGradientId = `jv-sphere-${idBase}`;
  const frontClipId = `jv-front-${idBase}`;
  const reduced = useReducedMotion();
  const colours = COLOURS[state];
  const moving = !reduced;
  // At header-chip size (24px) the dial ticks and crosshair turn to mud; the
  // compact mark keeps only the sphere, monogram and orbital rings.
  const compact = size === "xs";

  const outerMotion = moving && (state === "analysing" ? "jv-orbit" : state === "ready" ? "jv-orbit-slow" : undefined);
  const innerMotion = moving && state !== "disabled" && state !== "unavailable" ? "jv-orbit-reverse" : undefined;
  const dotMotion = moving && (state === "ready" || state === "checking" || state === "analysing") ? "jv-breathe" : undefined;

  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      aria-label={CORE_LABEL[state]}
      className={cn(size === "lg" ? "h-44 w-44" : size === "xs" ? "h-6 w-6" : "h-11 w-11", "shrink-0", className)}
    >
      <defs>
        <linearGradient id={ringGradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={colours.from} />
          <stop offset="1" stopColor={colours.to} />
        </linearGradient>
        <radialGradient id={coreGradientId}>
          <stop offset="0" stopColor={colours.core} stopOpacity="0.85" />
          <stop offset="1" stopColor={colours.core} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={haloGradientId}>
          <stop offset="0" stopColor={colours.core} stopOpacity="0.22" />
          <stop offset="0.55" stopColor={colours.from} stopOpacity="0.1" />
          <stop offset="1" stopColor={colours.to} stopOpacity="0" />
        </radialGradient>
        {/* The BROKA intelligence sphere: lit from upper-left, deepening to the
            violet-blue rim, tinted by the state colours like every other part. */}
        <radialGradient id={sphereGradientId} cx="0.35" cy="0.32" r="0.85">
          <stop offset="0" stopColor={colours.dot} stopOpacity="0.95" />
          <stop offset="0.38" stopColor={colours.core} stopOpacity="0.75" />
          <stop offset="0.72" stopColor={colours.from} stopOpacity="0.55" />
          <stop offset="1" stopColor={colours.to} stopOpacity="0.35" />
        </radialGradient>
        {/* Lower half-plane used to redraw the front arc of each orbital ring
            over the sphere, so the rings pass in front at the bottom. */}
        <clipPath id={frontClipId}>
          <rect x="0" y="60" width="120" height="60" />
        </clipPath>
      </defs>

      {/* The bloom behind the dial. It is decoration: the state is in the label. */}
      <circle cx="60" cy="60" r="58" fill={`url(#${haloGradientId})`} className={cn(moving && styles.halo)} />

      {/* Fixed dial: an outer hairline, a crosshair and 24 tick marks. */}
      {compact ? null : (
        <>
          <circle cx="60" cy="60" r="55" fill="none" stroke="rgba(195,202,226,0.1)" strokeWidth="1" />
          <g stroke="rgba(195,202,226,0.16)" strokeWidth="0.7">
            <line x1="60" y1="4" x2="60" y2="10" />
            <line x1="60" y1="110" x2="60" y2="116" />
            <line x1="4" y1="60" x2="10" y2="60" />
            <line x1="110" y1="60" x2="116" y2="60" />
          </g>
          <g className={cn(moving && styles.tickRing)}>
            {TICKS.map((index) => {
              const angle = (index / TICKS.length) * Math.PI * 2 - Math.PI / 2;
              const major = index % 6 === 0;
              const inner = major ? 44.5 : 46.5;
              const outer = 49.5;
              return (
                <line
                  key={index}
                  x1={60 + inner * Math.cos(angle)}
                  y1={60 + inner * Math.sin(angle)}
                  x2={60 + outer * Math.cos(angle)}
                  y2={60 + outer * Math.sin(angle)}
                  stroke={major ? colours.from : "rgba(195,202,226,0.28)"}
                  strokeOpacity={major ? 0.55 : 1}
                  strokeWidth={major ? 1.1 : 0.6}
                  strokeLinecap="round"
                />
              );
            })}
          </g>
        </>
      )}

      {/* Outer orbit: the state arc, with a satellite node that travels with it. */}
      <g className={cn("jv-spin-origin", outerMotion)}>
        <circle
          cx="60"
          cy="60"
          r="50"
          fill="none"
          stroke={`url(#${ringGradientId})`}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={state === "analysing" ? "96 218" : "70 244"}
        />
        <circle cx="110" cy="60" r="2.2" fill={colours.dot} opacity="0.9" />
      </g>

      {/* Inner counter-orbit: a fine dashed ring with its own node. */}
      <g className={cn("jv-spin-origin", innerMotion)}>
        <circle cx="60" cy="60" r="39" fill="none" stroke={colours.from} strokeOpacity="0.4" strokeWidth="1" strokeDasharray="2 7" />
        <circle cx="60" cy="21" r="1.5" fill={colours.from} opacity="0.8" />
      </g>

      {/* Orbital rings behind the sphere, tilted like the mockup core. */}
      <g strokeLinecap="round">
        <ellipse cx="60" cy="60" rx="54" ry="17" fill="none" stroke={`url(#${ringGradientId})`} strokeWidth="2.2" opacity="0.85" transform="rotate(-18 60 60)" />
        <ellipse cx="60" cy="60" rx="49" ry="12" fill="none" stroke={colours.to} strokeOpacity="0.45" strokeWidth="1.1" transform="rotate(14 60 60)" />
      </g>

      {/* The core itself: bloom, the lit sphere and the BROKA monogram. */}
      <circle cx="60" cy="60" r="28" fill={`url(#${coreGradientId})`} />
      <circle cx="60" cy="60" r="26" fill={`url(#${sphereGradientId})`} stroke={colours.from} strokeOpacity="0.5" strokeWidth="0.8" />
      {compact ? null : (
        <circle cx="60" cy="60" r="30" fill="none" stroke={colours.from} strokeOpacity="0.24" strokeWidth="0.8" strokeDasharray="1 4" />
      )}
      <path
        d="M52 46 V74 M52 46 H61 a7 7 0 0 1 0 14 H52 M52 60 H63.5 a7 7 0 0 1 0 14 H52"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.92"
        strokeWidth={compact ? 6 : 4.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn(dotMotion)}
        style={{ transformOrigin: "60px 60px" }}
      />

      {/* Front arcs: the same rings redrawn over the sphere's lower half. */}
      <g clipPath={`url(#${frontClipId})`} strokeLinecap="round" aria-hidden="true">
        <ellipse cx="60" cy="60" rx="54" ry="17" fill="none" stroke={`url(#${ringGradientId})`} strokeWidth="2.2" opacity="0.9" transform="rotate(-18 60 60)" />
        <ellipse cx="60" cy="60" rx="49" ry="12" fill="none" stroke={colours.to} strokeOpacity="0.5" strokeWidth="1.1" transform="rotate(14 60 60)" />
      </g>
    </svg>
  );
}
