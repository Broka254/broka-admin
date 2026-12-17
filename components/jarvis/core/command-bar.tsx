"use client";

import { ArrowUpRight, Loader2, Mic, Send, Sparkles, Square, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { ZenoCore, coreStateFor } from "@/components/jarvis/core/zeno-core";
import { useJarvis } from "@/components/jarvis/provider";
import { useJarvisVoice } from "@/hooks/use-jarvis-voice";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { ERROR_COPY } from "@/lib/jarvis/presentation";
import { sectionForPath } from "@/lib/jarvis/sections";
import { cn } from "@/lib/utils";

export const COMMAND_INPUT_ID = "zeno-command-input";

function shorten(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

const AVAILABILITY_LINE: Record<string, string> = {
  checking: "Checking readiness",
  ready: "Answers come from verified figures, with their evidence",
  "model-not-ready": "The model gateway is not ready. Briefings still work.",
  disabled: "Zeno is not enabled on this deployment",
  unavailable: "Zeno could not be reached. You can still try a question.",
};

/**
 * Zeno / JARVIS command bar present across every assistant workspace.
 * Shows honest readiness, in-flight investigation timer, optional STT/TTS voice
 * controls, and contextual suggestions. Never fabricates listening or progress.
 */
export function ZenoCommandBar() {
  const pathname = usePathname();
  const section = sectionForPath(pathname);
  const jarvis = useJarvis();
  const reduced = useReducedMotion();
  const voice = useJarvisVoice({
    onTranscript: (text) => {
      jarvis.setDraft(text.slice(0, 2000));
      window.setTimeout(() => document.getElementById(COMMAND_INPUT_ID)?.focus(), 0);
    },
  });
  const pending = jarvis.activity.pendingQuestion;
  const lastSpokenHeadlineRef = useRef<string | null>(null);
  useEffect(() => {
    const last = jarvis.activity.lastAnswer;
    if (!voice.autoSpeak || !last) return;
    const key = `${last.headline}`;
    if (lastSpokenHeadlineRef.current === key) return;
    lastSpokenHeadlineRef.current = key;
    void voice.speak(last.headline, "command-bar-last");
  }, [jarvis.activity.lastAnswer, voice]);
  const analysing = pending !== null;
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!analysing) return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [analysing]);

  const prefillHandled = useRef(false);
  useEffect(() => {
    if (prefillHandled.current) return;
    const incoming = new URLSearchParams(window.location.search).get("ask");
    if (!incoming) return;
    prefillHandled.current = true;
    jarvis.setDraft(incoming.slice(0, 2000));
    const url = new URL(window.location.href);
    url.searchParams.delete("ask");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    window.setTimeout(() => document.getElementById(COMMAND_INPUT_ID)?.focus(), 0);
  }, [jarvis]);

  const core = coreStateFor({ availability: jarvis.availability, investigating: analysing });
  const elapsed = analysing && jarvis.activity.startedAt !== null ? Math.max(0, Math.floor((now - jarvis.activity.startedAt) / 1000)) : 0;
  const inputDisabled = !jarvis.canAsk || analysing;
  const placeholder = jarvis.availability === "disabled" ? "Zeno unavailable on this deployment" : section.placeholder;
  const voiceActive = voice.recording || voice.speakingId !== null;

  let statusLine: string;
  if (voice.recording) {
    statusLine = "Listening via microphone… click Stop when finished";
  } else if (voice.transcribing) {
    statusLine = "Transcribing voice input…";
  } else if (analysing) {
    statusLine = `Investigating “${shorten(pending ?? "", 64)}” · ${elapsed}s`;
  } else if (jarvis.activity.lastAnswer) {
    statusLine = `Last answer: ${shorten(jarvis.activity.lastAnswer.headline, 80)}`;
  } else {
    statusLine = AVAILABILITY_LINE[jarvis.availability] ?? "";
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!inputDisabled && jarvis.draft.trim()) void jarvis.submitDraft();
  }

  return (
    <section
      aria-label="Zeno command bar"
      className="jv-glass-raised sticky top-[3.9rem] z-20 overflow-hidden rounded-2xl border border-[#947bff]/25 shadow-[0_22px_60px_rgba(0,0,0,0.5)] lg:top-[4.4rem]"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#947bff]/65 via-50% to-transparent"
      />
      <div className="relative flex flex-col gap-3 px-3.5 py-3 sm:px-4 md:flex-row md:items-center">
        <div className="flex min-w-0 items-center gap-3 md:flex-1">
          <ZenoCore state={core} size="sm" voiceActive={voiceActive} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#a895ff]">JARVIS · {section.label}</p>
              {voiceActive ? (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#55ddf2]" aria-hidden="true">
                  <span className="jv-voice-bar h-2" />
                  <span className="jv-voice-bar h-3.5" />
                  <span className="jv-voice-bar h-2.5" />
                </span>
              ) : null}
            </div>
            <p className="truncate font-mono text-[11px] text-slate-400" aria-live="polite">
              {statusLine}
            </p>
          </div>
          {section.key === "studio" ? null : (
            <Link
              href="/assistant/studio"
              className="focus-ring inline-flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 transition hover:border-[#947bff]/40 hover:text-white md:hidden"
            >
              Studio <ArrowUpRight size={11} aria-hidden="true" />
            </Link>
          )}
        </div>

        <form onSubmit={submit} className="flex min-w-0 flex-1 items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#04060f]/90 p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] focus-within:border-[#947bff]/60 focus-within:shadow-[0_0_26px_rgba(148,123,255,0.22)] md:max-w-xl">
          <Sparkles size={15} className="ml-2 shrink-0 text-[#55ddf2]" aria-hidden="true" />
          <label htmlFor={COMMAND_INPUT_ID} className="sr-only">
            Ask Zeno
          </label>
          <input
            id={COMMAND_INPUT_ID}
            value={jarvis.draft}
            onChange={(event) => jarvis.setDraft(event.target.value)}
            disabled={inputDisabled}
            maxLength={2000}
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-sm text-slate-100 outline-none placeholder:text-slate-500 disabled:opacity-50"
          />
          <button
            type="button"
            onClick={voice.toggleRecording}
            disabled={inputDisabled || voice.transcribing}
            aria-label={voice.recording ? "Stop voice recording" : "Speak question (STT)"}
            title={voice.recording ? "Stop recording" : "Speak question"}
            className={cn(
              "focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition disabled:cursor-not-allowed disabled:opacity-45",
              voice.recording
                ? "border-rose-400/55 bg-rose-500/20 text-rose-100 animate-pulse"
                : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-[#947bff]/40 hover:text-white",
            )}
          >
            {voice.transcribing ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : voice.recording ? (
              <Square size={12} aria-hidden="true" />
            ) : (
              <Mic size={14} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              if (voice.speakingId) voice.stopSpeaking();
              voice.setAutoSpeak(!voice.autoSpeak);
            }}
            aria-pressed={voice.autoSpeak}
            aria-label={voice.autoSpeak ? "Disable auto-speak (TTS)" : "Enable auto-speak (TTS)"}
            title={voice.autoSpeak ? "Auto-speak enabled" : "Auto-speak disabled"}
            className={cn(
              "focus-ring inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition",
              voice.autoSpeak
                ? "border-[#55ddf2]/45 bg-[#55ddf2]/15 text-[#b6f4fc]"
                : "border-white/10 bg-white/[0.04] text-slate-400 hover:border-white/25 hover:text-slate-200",
            )}
          >
            {voice.autoSpeak ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
          </button>
          <button
            type="submit"
            disabled={inputDisabled || jarvis.draft.trim() === ""}
            className="focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-r from-[#8b75ff] to-[#6366f1] px-3.5 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(139,117,255,0.35)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
          >
            {analysing ? "Working" : (
              <>
                <span className="hidden sm:inline">Ask</span>
                <Send size={13} aria-hidden="true" />
              </>
            )}
          </button>
        </form>

        {section.key === "studio" ? null : (
          <Link
            href="/assistant/studio"
            className="focus-ring hidden shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-[#947bff]/40 hover:text-white md:inline-flex"
          >
            Studio <ArrowUpRight size={12} aria-hidden="true" />
          </Link>
        )}
      </div>

      {section.suggestions.length > 0 && !analysing && jarvis.canAsk ? (
        <div className="relative hidden flex-wrap gap-2 border-t border-white/[0.06] px-4 py-2 md:flex">
          {section.suggestions.map((question) => (
            <button
              key={question}
              type="button"
              onClick={() => {
                jarvis.setDraft(question);
                document.getElementById(COMMAND_INPUT_ID)?.focus();
              }}
              className="focus-ring rounded-full border border-white/10 bg-white/[0.02] px-3 py-1 text-left text-xs text-slate-400 transition hover:-translate-y-px hover:border-[#947bff]/40 hover:bg-[#947bff]/[0.09] hover:text-slate-100"
            >
              {question}
            </button>
          ))}
        </div>
      ) : null}

      {voice.voiceError ? (
        <p role="alert" className="relative border-t border-amber-400/20 bg-amber-400/[0.06] px-4 py-2 text-xs text-amber-100">
          {voice.voiceError}
          <button type="button" onClick={voice.dismissVoiceError} className="focus-ring ml-2 rounded-md font-semibold underline-offset-2 hover:underline">
            Dismiss
          </button>
        </p>
      ) : null}

      {jarvis.notice ? (
        <p role="alert" className="relative border-t border-rose-400/20 bg-rose-400/[0.06] px-4 py-2 text-xs text-rose-100">
          {ERROR_COPY[jarvis.notice.kind].title}.
          <button type="button" onClick={jarvis.dismissNotice} className="focus-ring ml-2 rounded-md font-semibold underline-offset-2 hover:underline">
            Dismiss
          </button>
        </p>
      ) : null}

      {analysing ? (
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-px overflow-hidden">
          <span className={cn("block h-full w-1/3 bg-gradient-to-r from-transparent via-[#947bff] to-[#55ddf2]", reduced ? "w-full opacity-30" : "jv-sweep")} />
        </span>
      ) : null}
    </section>
  );
}
