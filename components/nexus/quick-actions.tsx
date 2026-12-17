"use client";

import {
  BarChart3,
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
  { href: "/intelligence", label: "Investigate", hint: "Founder intelligence", icon: Radar, accent: "text-[#c9beff]", iconBg: "border-[#947bff]/35 bg-[#947bff]/15" },
  { href: "/reports", label: "Reports", hint: "Generated briefs", icon: FileText, accent: "text-[#8fe6f5]", iconBg: "border-[#55ddf2]/35 bg-[#55ddf2]/14" },
  { href: "/complaints", label: "Review complaints", hint: "First-reply deadlines", icon: MessageSquareWarning, accent: "text-amber-200", iconBg: "border-amber-300/35 bg-amber-300/12" },
  { href: "/market", label: "Marketplace", hint: "Rankings and demand", icon: Store, accent: "text-emerald-300", iconBg: "border-emerald-300/35 bg-emerald-400/12" },
  { href: "/users", label: "Manage users", hint: "Accounts and trust", icon: Users, accent: "text-[#c9beff]", iconBg: "border-[#947bff]/35 bg-[#947bff]/15" },
  { href: "/service-health", label: "Service health", hint: "Dependency probes", icon: Gauge, accent: "text-cyan-200", iconBg: "border-cyan-300/35 bg-cyan-300/12" },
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
          <Link href="/intelligence" className="focus-ring text-[11px] font-semibold text-slate-400 transition hover:text-white">
            View all →
          </Link>
        </div>
        <div className="deck-stagger relative mt-3 grid grid-cols-2 gap-2.5">
          {ACTIONS.map((action) => {
            const Icon = action.icon;
            return (
              <Link key={action.href} href={action.href} className="nx-quick focus-ring">
                <span className={`grid h-8 w-8 place-items-center rounded-lg border ${action.iconBg}`} aria-hidden="true">
                  <Icon size={15} className={action.accent} />
                </span>
                <span className="leading-tight text-slate-100">{action.label}</span>
                <span className="text-[10px] font-medium text-slate-500">{action.hint}</span>
              </Link>
            );
          })}
        </div>
        <Link href="/assistant" className="nx-jarvis-chip focus-ring mt-3 border-[#947bff]/30 bg-[#947bff]/[0.08]">
          <JarvisOrbBadge size={18} />
          <span className="font-semibold text-slate-100">Open JARVIS workspace</span>
          <BarChart3 size={11} className="ml-auto text-slate-500" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
