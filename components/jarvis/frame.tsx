"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { COMMAND_INPUT_ID, ZenoCommandBar } from "@/components/jarvis/core/command-bar";
import { JARVIS_SECTIONS, sectionForPath } from "@/lib/jarvis/sections";
import { cn } from "@/lib/utils";

/**
 * The shell every Jarvis section shares: Zeno's command bar on top, a compact
 * section strip on narrow screens (the sidebar carries the same list on desktop),
 * and a short entrance on each section change.
 */
export function JarvisFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const active = sectionForPath(pathname);

  // "/" focuses Zeno's input from anywhere outside a field, a common command-centre gesture.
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

  const activeIndex = JARVIS_SECTIONS.findIndex((section) => section.key === active.key);

  return (
    <div className="mx-auto w-full max-w-[1720px] space-y-6 pb-12">
      <ZenoCommandBar />

      <nav aria-label="Jarvis sections" className="scroll-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] lg:hidden">
        {JARVIS_SECTIONS.map((section, index) => {
          const current = section.key === active.key;
          return (
            <Link
              key={section.key}
              href={section.href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "focus-ring shrink-0 rounded-full border px-3 py-1.5 text-xs! font-semibold transition",
                current
                  ? "border-[#8b75ff]/45 bg-gradient-to-r from-[#8b75ff]/20 to-[#54d7e9]/10 text-[#ded8ff] shadow-[0_0_20px_rgba(139,117,255,0.22)]"
                  : "border-white/10 text-slate-400 hover:-translate-y-px hover:border-white/20 hover:text-slate-100",
              )}
            >
              <span aria-hidden="true" className="mr-1.5 font-mono text-[9px] opacity-60">
                {String(index + 1).padStart(2, "0")}
              </span>
              {section.label}
            </Link>
          );
        })}
      </nav>

      <div aria-hidden="true" className="flex items-center gap-3 px-1">
        <span className="serial shrink-0">{`SECTOR ${String(activeIndex + 1).padStart(2, "0")}/${String(JARVIS_SECTIONS.length).padStart(2, "0")} · ${active.key.toUpperCase()}`}</span>
        <span className="coord-ticks min-w-0 flex-1" />
        <span className="serial hidden shrink-0 sm:inline">AURORA DECK</span>
      </div>

      <div key={pathname} className="deck-enter">
        {children}
      </div>
    </div>
  );
}
