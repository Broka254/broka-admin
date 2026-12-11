"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { COMMAND_INPUT_ID, ZenoCommandBar } from "@/components/jarvis/core/command-bar";
import { JARVIS_SECTIONS, sectionForPath } from "@/lib/jarvis/sections";
import { cn } from "@/lib/utils";

/**
 * The shell every Jarvis section shares: Zeno's command bar on top, a clean
 * non-clipping section switcher on narrow screens, and a smooth entrance.
 */
export function JarvisFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const active = sectionForPath(pathname);

  // "/" focuses Zeno's input from anywhere outside a field.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      const input = document.getElementById(COMMAND_INPUT_ID);
      if (input) {
        event.preventDefault();
        input.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="mx-auto w-full max-w-[1720px] space-y-5 pb-8">
      <ZenoCommandBar />

      {/* Mobile / tablet section switcher: compact wrap grid + select, never clips horizontally */}
      <nav aria-label="Jarvis sections" className="lg:hidden">
        <div className="sm:hidden">
          <label htmlFor="jarvis-mobile-section" className="sr-only">Switch Jarvis workspace</label>
          <select
            id="jarvis-mobile-section"
            value={active.href}
            onChange={(event) => router.push(event.target.value)}
            className="focus-ring w-full rounded-xl border border-[#947bff]/30 bg-[#0b1020] px-3.5 py-2.5 text-xs font-semibold text-white"
          >
            {JARVIS_SECTIONS.map((section, index) => (
              <option key={section.key} value={section.href}>
                {String(index + 1).padStart(2, "0")} · {section.label}
              </option>
            ))}
          </select>
        </div>
        <div className="hidden flex-wrap gap-1.5 sm:flex">
          {JARVIS_SECTIONS.map((section, index) => {
            const current = section.key === active.key;
            return (
              <Link
                key={section.key}
                href={section.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "focus-ring rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                  current
                    ? "border-[#947bff]/50 bg-gradient-to-r from-[#947bff]/25 to-[#55ddf2]/15 text-white shadow-[0_0_20px_rgba(148,123,255,0.22)]"
                    : "border-white/10 bg-white/[0.02] text-slate-400 hover:border-white/20 hover:text-slate-100",
                )}
              >
                <span aria-hidden="true" className="mr-1.5 font-mono text-[9px] opacity-60">
                  {String(index + 1).padStart(2, "0")}
                </span>
                {section.label}
              </Link>
            );
          })}
        </div>
      </nav>

      <div key={pathname} className="deck-enter">
        {children}
      </div>
    </div>
  );
}
