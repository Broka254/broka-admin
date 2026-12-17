import { Compass, Home, LogIn } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="nx-app flex min-h-screen items-center justify-center px-4 py-12 text-slate-100">
      <section className="nx-panel w-full max-w-lg p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#8b75ff]/35 bg-[#8b75ff]/15 text-[#ded8ff]">
            <Compass size={20} aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#a895ff]">
              HTTP 404 · Route Not Found
            </p>
            <h1 className="mt-1 font-display text-xl font-bold text-white">
              This BROKA Admin route does not exist
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-300">
              The address may have been retired or typed incorrectly. Use the
              Command Center or sign in to browse active operational surfaces.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/"
                className="deck-button focus-ring inline-flex items-center gap-2 px-4 py-2 text-xs"
              >
                <Home size={14} aria-hidden="true" />
                Command Center
              </Link>
              <Link
                href="/login"
                className="focus-ring inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-[#8b75ff]/40 hover:text-white"
              >
                <LogIn size={14} aria-hidden="true" />
                Admin Sign In
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
