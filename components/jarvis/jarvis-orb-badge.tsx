"use client";

import { cn } from "@/lib/utils";

export type JarvisOrbTone = "idle" | "live" | "checking" | "analysing" | "attention" | "unavailable" | "disabled";

const TONE_GLOW: Record<JarvisOrbTone, { aura: string; ring: string; border: string; shadow: string }> = {
  idle: {
    aura: "bg-[radial-gradient(circle,rgba(124,58,237,0.48)_0%,rgba(0,212,255,0.2)_45%,transparent_72%)]",
    ring: "border-[#00D4FF]/30",
    border: "border-[#947bff]/60",
    shadow: "shadow-[0_0_18px_rgba(124,58,237,0.5)]",
  },
  live: {
    aura: "bg-[radial-gradient(circle,rgba(0,212,255,0.46)_0%,rgba(124,58,237,0.34)_46%,transparent_72%)]",
    ring: "border-[#22C55E]/35",
    border: "border-[#38d9a5]/65",
    shadow: "shadow-[0_0_18px_rgba(34,197,94,0.45)]",
  },
  checking: {
    aura: "bg-[radial-gradient(circle,rgba(0,212,255,0.52)_0%,rgba(124,58,237,0.36)_48%,transparent_72%)]",
    ring: "border-[#00D4FF]/40",
    border: "border-[#55ddf2]/75",
    shadow: "shadow-[0_0_20px_rgba(0,212,255,0.55)]",
  },
  analysing: {
    aura: "bg-[radial-gradient(circle,rgba(124,58,237,0.62)_0%,rgba(0,212,255,0.38)_48%,transparent_72%)]",
    ring: "border-[#00D4FF]/48",
    border: "border-[#55ddf2]/80",
    shadow: "shadow-[0_0_24px_rgba(0,212,255,0.6)]",
  },
  attention: {
    aura: "bg-[radial-gradient(circle,rgba(245,158,11,0.42)_0%,rgba(124,58,237,0.2)_50%,transparent_72%)]",
    ring: "border-[#F59E0B]/35",
    border: "border-amber-300/65",
    shadow: "shadow-[0_0_18px_rgba(245,158,11,0.45)]",
  },
  unavailable: {
    aura: "bg-[radial-gradient(circle,rgba(100,116,139,0.24)_0%,transparent_70%)]",
    ring: "border-slate-500/20",
    border: "border-slate-500/35",
    shadow: "",
  },
  disabled: {
    aura: "bg-[radial-gradient(circle,rgba(71,85,105,0.2)_0%,transparent_70%)]",
    ring: "border-slate-600/20",
    border: "border-slate-500/30",
    shadow: "",
  },
};

/**
 * Custom holographic JARVIS orb identity rendered from our generated BROKA
 * intelligence core assets. Pass `seamless` on large dark cosmic showcases so
 * the black background melts directly into the ambient aura with zero hard
 * circle cutout edge.
 */
export function JarvisOrbBadge({
  size = 24,
  tone = "idle",
  seamless = false,
  className,
}: {
  size?: number;
  tone?: JarvisOrbTone;
  seamless?: boolean;
  className?: string;
}) {
  const src = size > 48 ? "/jarvis/jarvis-core.webp" : "/jarvis/jarvis-orb-sm.webp";
  const palette = TONE_GLOW[tone];
  const dimmed = tone === "unavailable" || tone === "disabled";

  if (seamless) {
    return (
      <span
        className={cn(
          "relative inline-grid shrink-0 place-items-center",
          dimmed && "opacity-60 grayscale-[55%]",
          className,
        )}
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <span
          className={cn(
            "pointer-events-none absolute -inset-5 rounded-full blur-2xl",
            palette.aura,
            (tone === "analysing" || tone === "checking") && "jv-core-pulse",
          )}
        />
        <span
          className={cn(
            "pointer-events-none absolute inset-1 rounded-full border border-dashed opacity-70",
            palette.ring,
            !dimmed && "jv-core-orbit",
          )}
        />
        <span
          className={cn(
            "pointer-events-none absolute inset-3 rounded-full border opacity-55",
            tone === "attention" ? "border-amber-300/30" : "border-[#7C3AED]/40",
            !dimmed && "jv-core-orbit-reverse",
          )}
        />
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          className="relative z-10 h-full w-full scale-[1.18] object-contain mix-blend-screen [mask-image:radial-gradient(circle,black_48%,transparent_76%)] [-webkit-mask-image:radial-gradient(circle,black_48%,transparent_76%)]"
        />
      </span>
    );
  }

  return (
    <span
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full border bg-[#060917]",
        dimmed ? "border-slate-500/35 opacity-60 grayscale-[45%]" : cn(palette.border, palette.shadow),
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
        className="h-full w-full scale-[1.2] object-cover"
      />
    </span>
  );
}

/** Compact nav-compatible icon wrapper for Zeno / Jarvis sidebar entries. */
export function JarvisNavIcon({ size = 15 }: { size?: number; strokeWidth?: number }) {
  return <JarvisOrbBadge size={Math.max(16, size + 2)} tone="idle" />;
}
