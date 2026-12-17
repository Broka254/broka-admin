"use client";

import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Application error:", error);
  }, [error]);

  return (
    <main className="nx-app flex min-h-screen items-center justify-center px-4 py-12 text-slate-100">
      <section role="alert" className="nx-panel w-full max-w-lg p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-rose-400/30 bg-rose-400/10 text-rose-200">
            <AlertTriangle size={20} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-rose-300">
              Application Error
            </p>
            <h1 className="mt-1 font-display text-xl font-bold text-white">
              Unable to load this page
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              An unexpected error interrupted rendering. You can retry the request
              or return to the Command Center.
            </p>
            {error.digest ? (
              <p className="mt-3 font-mono text-xs text-slate-400">
                Reference: {error.digest}
              </p>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={reset}
                className="deck-button focus-ring inline-flex items-center gap-2 px-4 py-2 text-xs"
              >
                <RotateCcw size={14} aria-hidden="true" />
                Try again
              </button>
              <Link
                href="/"
                className="focus-ring inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-[#8b75ff]/40 hover:text-white"
              >
                <Home size={14} aria-hidden="true" />
                Command Center
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
