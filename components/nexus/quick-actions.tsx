"use client";

import {
  ArrowUpRight,
  FileText,
  Gauge,
  MessageSquareWarning,
  Radar,
  Store,
  Users,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { JarvisOrbBadge } from "@/components/jarvis/jarvis-orb-badge";

const ACTIONS = [
  {
    href: "/intelligence",
    label: "Investigate",
    hint: "Founder signals",
    icon: Radar,
    tileBg: "hover:border-[#7C3AED]/55 hover:shadow-[0_12px_28px_-10px_rgba(124,58,237,0.5)]",
    iconBg: "border-[#947bff]/45 bg-[linear-gradient(145deg,rgba(124,58,237,0.42),rgba(124,58,237,0.16))] text-[#ece7ff] shadow-[0_6px_18px_-6px_rgba(124,58,237,0.6)]",
  },
  {
    href: "/market",
    label: "Marketplace",
    hint: "Stores & demand",
    icon: Store,
    tileBg: "hover:border-[#00D4FF]/55 hover:shadow-[0_12px_28px_-10px_rgba(0,212,255,0.42)]",
    iconBg: "border-[#00D4FF]/45 bg-[linear-gradient(145deg,rgba(0,212,255,0.38),rgba(0,212,255,0.12))] text-[#dcf9ff] shadow-[0_6px_18px_-6px_rgba(0,212,255,0.55)]",
  },
  {
    href: "/reports",
    label: "Reports",
    hint: "Generated briefs",
    icon: FileText,
    tileBg: "hover:border-sky-400/55 hover:shadow-[0_12px_28px_-10px_rgba(56,189,248,0.45)]",
    iconBg: "border-sky-400/45 bg-[linear-gradient(145deg,rgba(56,189,248,0.38),rgba(56,189,248,0.14))] text-sky-100 shadow-[0_6px_18px_-6px_rgba(56,189,248,0.55)]",
  },
  {
    href: "/complaints",
    label: "Complaints",
    hint: "Reply deadlines",
    icon: MessageSquareWarning,
    tileBg: "hover:border-[#F59E0B]/55 hover:shadow-[0_12px_28px_-10px_rgba(245,158,11,0.42)]",
    iconBg: "border-amber-300/45 bg-[linear-gradient(145deg,rgba(245,158,11,0.38),rgba(245,158,11,0.14))] text-amber-100 shadow-[0_6px_18px_-6px_rgba(245,158,11,0.55)]",
  },
  {
    href: "/service-health",
    label: "System health",
    hint: "Live probes",
    icon: Gauge,
    tileBg: "hover:border-[#22C55E]/55 hover:shadow-[0_12px_28px_-10px_rgba(34,197,94,0.42)]",
    iconBg: "border-emerald-300/45 bg-[linear-gradient(145deg,rgba(34,197,94,0.38),rgba(34,197,94,0.14))] text-emerald-100 shadow-[0_6px_18px_-6px_rgba(34,197,94,0.55)]",
  },
  {
    href: "/users",
    label: "Manage users",
    hint: "Accounts & trust",
    icon: Users,
    tileBg: "hover:border-[#947bff]/55 hover:shadow-[0_12px_28px_-10px_rgba(148,123,255,0.48)]",
    iconBg: "border-[#947bff]/45 bg-[linear-gradient(145deg,rgba(148,123,255,0.38),rgba(99,102,241,0.14))] text-[#ece7ff] shadow-[0_6px_18px_-6px_rgba(148,123,255,0.55)]",
  },
] as const;

/** Every tile is a route into an existing, authorized workspace. */
export function NexusQuickActions({ className }: { className?: string }) {
  return (
    <section className={className} aria-labelledby="nexus-quick-title">
      <div className="nx-panel relative overflow-hidden p-4">
        <div className="relative flex items-center justify-between gap-2">
          <h2 id="nexus-quick-title" className="flex items-center gap-2 font-display text-[13.5px] font-bold text-white">
            <Zap size={13} className="text-amber-200" aria-hidden="true" /> Quick actions
          </h2>
          <Link href="/intelligence" className="focus-ring text-[11px] font-semibold text-[#9ceeff] transition hover:text-white">
            View all →
          </Link>
        </div>
        <div className="deck-stagger relative mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-2">
          {ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <Link key={action.href} href={action.href} className={`nx-quick focus-ring items-center text-center ${action.tileBg}`}>
                <span className={`grid h-9 w-9 place-items-center rounded-xl border ${action.iconBg}`} aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span className="leading-tight text-white">{action.label}</span>
                <span className="text-[10px] font-medium text-slate-400">{action.hint}</span>
              </Link>
            );
          })}
        </div>
        <Link
          href="/assistant"
          className="focus-ring mt-3 flex w-full items-center gap-2.5 rounded-xl border border-[#7C3AED]/45 bg-[linear-gradient(105deg,rgba(124,58,237,0.28),rgba(0,212,255,0.14))] px-3 py-2.5 text-[12px] font-semibold text-white shadow-[0_0_24px_-8px_rgba(124,58,237,0.55)] transition hover:-translate-y-px hover:border-[#00D4FF]/60"
        >
          <JarvisOrbBadge size={20} />
          <span>Open JARVIS workspace</span>
          <ArrowUpRight size={13} className="ml-auto text-[#8fe6f5]" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
