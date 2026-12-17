import { BadgeCheck, ShieldCheck, Waypoints } from "lucide-react";

import { LoginForm } from "@/components/auth/login-form";

const REASONS: Record<string, string> = {
  restricted: "Sign in with an administrator account to continue.",
  session: "Your session ended. Sign in again to pick up where you left off.",
  forbidden: "That account does not have administrator access to BROKA.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const reasonKey = typeof params.reason === "string" ? params.reason : "";
  const reason = Object.hasOwn(REASONS, reasonKey) ? REASONS[reasonKey] : null;
  return (
    <main className="relative flex min-h-screen overflow-hidden bg-[#05060d] px-5 py-8 sm:px-8 lg:items-center lg:px-12">
      <div className="deck-grain" aria-hidden="true" />
      <div className="deck-vignette" aria-hidden="true" />
      <img src="/brand/nexus-aurora.webp" alt="" aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35 mix-blend-screen" />
      <div className="deck-floor opacity-50" aria-hidden="true" />
      <div className="absolute -left-28 top-12 h-96 w-96 rounded-full bg-[#947bff]/[0.14] blur-3xl" aria-hidden="true" />
      <div className="absolute bottom-0 right-0 h-[480px] w-[480px] rounded-full bg-[#55ddf2]/[0.09] blur-3xl" aria-hidden="true" />
      <div className="relative mx-auto grid w-full max-w-6xl gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(390px,0.75fr)] lg:items-center deck-stagger">
        <section className="max-w-xl pt-4 lg:pt-0">
          <div className="flex items-center gap-3.5">
            <div className="grid h-11 w-11 place-items-center overflow-hidden rounded-xl border border-[#947bff]/40 bg-[#040612] shadow-[0_0_24px_rgba(148,123,255,0.28)]">
              <img src="/assets/aistudio/ic_launcher_foreground_8cb57909.png" alt="BROKA NEXUS" className="h-full w-full scale-[1.38] object-cover" />
            </div>
            <div>
              <p className="font-display text-xl font-black tracking-[-0.04em] text-white">BROKA</p>
              <p className="mt-0.5 bg-gradient-to-r from-[#947bff] to-[#55ddf2] bg-clip-text text-[10px] font-extrabold tracking-[0.28em] text-transparent">NEXUS COMMAND PLATFORM</p>
            </div>
          </div>
          <p className="mt-10 text-[10px] font-bold uppercase tracking-[0.22em] text-[#55ddf2]">Intelligent Marketplace Operations</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.04] tracking-[-0.05em] text-white sm:text-5xl">Operational state, <span className="text-slate-400">without assumptions.</span></h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-slate-400">A restricted command centre for BROKA marketplace operations, financial controls, trust and safety, and JARVIS intelligence.</p>
          <div className="mt-9 grid gap-3 sm:grid-cols-3">
            {[[ShieldCheck, "Server verified", "Admin checks stay with the API"], [BadgeCheck, "Audit-aware", "Actions require backend evidence"], [Waypoints, "Contract-led", "No fabricated platform state"]].map(([Icon, title, body]) => {
              const IconComponent = Icon as typeof ShieldCheck;
              return (
                <div key={title as string} className="nx-inset rounded-xl p-4 transition hover:border-[#947bff]/35">
                  <IconComponent size={17} className="text-[#55ddf2]" aria-hidden="true" />
                  <p className="mt-3 text-xs font-semibold text-slate-100">{title as string}</p>
                  <p className="mt-1 text-[11px] leading-5 text-slate-400">{body as string}</p>
                </div>
              );
            })}
          </div>
        </section>
        <div className="w-full lg:justify-self-end">{reason ? <p role="status" className={`mb-4 max-w-md rounded-xl border px-4 py-3 text-xs leading-5 ${reasonKey === "forbidden" ? "border-rose-400/25 bg-rose-400/[0.08] text-rose-100" : "border-[#947bff]/30 bg-[#947bff]/[0.1] text-[#ded8ff]"}`}>{reason}</p> : null}<LoginForm /><p className="mt-4 max-w-md text-center text-[11px] leading-5 text-slate-500">This is a separate internal application. It does not connect directly to BROKA’s database and does not store access tokens in browser storage.</p></div>
      </div>
    </main>
  );
}
