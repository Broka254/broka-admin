"use client";

import { cn } from "@/lib/utils";

export type JarvisOrbTone = "idle" | "live" | "checking" | "analysing" | "attention" | "unavailable" | "disabled";

/**
 * Custom holographic JARVIS orb identity rendered from our generated BROKA
 * intelligence core assets, replacing generic robot icons across the shell.
 */
export function JarvisOrbBadge({
  size = 24,
  tone = "idle",
  className,
}: {
  size?: number;
  tone?: JarvisOrbTone;
  className?: string;
}) {
  const src = size > 48 ? "/jarvis/jarvis-core.webp" : "/jarvis/jarvis-orb-sm.webp";
  const ringClass =
    tone === "unavailable" || tone === "disabled"
      ? "border-slate-500/35 opacity-60 grayscale-[45%]"
      : tone === "attention"
        ? "border-amber-300/60 shadow-[0_0_16px_rgba(231,189,104,0.45)]"
        : tone === "analysing" || tone === "checking"
          ? "border-[#55ddf2]/75 shadow-[0_0_18px_rgba(85,221,242,0.55)]"
          : tone === "live"
            ? "border-emerald-400/60 shadow-[0_0_16px_rgba(56,217,165,0.4)]"
            : "border-[#947bff]/60 shadow-[0_0_16px_rgba(148,123,255,0.45)]";

  return (
    <span
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full border bg-[#060917]",
        ringClass,
        className,
      )}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        className="h-full w-full scale-110 object-cover"
      />
    </span>
  );
}

/** Compact nav-compatible icon wrapper for Zeno / Jarvis sidebar entries. */
export function JarvisNavIcon({ size = 15 }: { size?: number; strokeWidth?: number }) {
  return <JarvisOrbBadge size={Math.max(16, size + 2)} tone="idle" />;
}
