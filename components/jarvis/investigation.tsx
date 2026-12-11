import { History, Loader2, Mic, Plus, Square, Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent } from "react";

import { Panel } from "@/components/intelligence/visuals";
import { SkeletonPanel } from "@/components/ui/primitives";
import { JarvisRequestError } from "@/hooks/use-jarvis";
import { useJarvisVoice, type VoiceLanguage } from "@/hooks/use-jarvis-voice";
import {
  ZenoTurnMetadataSchema,
  type ZenoChatResponse,
  type ZenoConversationSummary,
  type ZenoInvestigation,
  type ZenoTurn,
} from "@/lib/api/jarvis-schemas";
import {
  formatUtc,
  jarvisErrorKind,
  questionSteps,
  splitStoredAnswer,
  STARTER_QUESTIONS,
} from "@/lib/jarvis/presentation";
import { relativeTime } from "@/lib/intelligence";
import { cn } from "@/lib/utils";

import { AnswerBlock, QuestionBubble } from "@/components/jarvis/answer";
import { JarvisNotice } from "@/components/jarvis/readiness";

export const QUESTION_INPUT_ID = "jarvis-question";
const MAX_QUESTION = 2000;

export type AskNotice = { kind: ReturnType<typeof jarvisErrorKind>; retryAfterSeconds: number | null };

export function noticeFrom(error: unknown): AskNotice {
  if (error instanceof JarvisRequestError) {
    return { kind: jarvisErrorKind(error.code, error.status), retryAfterSeconds: error.retryAfterSeconds };
  }
  return { kind: "error", retryAfterSeconds: null };
}

function StarterState({ onPick }: { onPick: (question: string) => void }) {
  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-sm leading-6 text-slate-300">
        Ask about any part of the business. Zeno plans which verified figures to read, then answers from those figures
        only. Every answer lists its evidence, and nothing is written back to BROKA.
      </p>
      <div className="deck-stagger grid gap-2 sm:grid-cols-2">
        {STARTER_QUESTIONS.map((item) => (
          <button
            key={item.question}
            type="button"
            onClick={() => onPick(item.question)}
            className="focus-ring group hud-frame hud-frame--dim relative rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 text-left transition duration-300 hover:-translate-y-0.5 hover:border-[#8b75ff]/35 hover:bg-[#8b75ff]/[0.05]"
          >
            <span className="block text-[10px] font-bold uppercase tracking-[0.14em] text-[#a895ff]">{item.area}</span>
            <span className="mt-1 block text-sm leading-5 text-slate-200 group-hover:text-white">{item.question}</span>
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-500">Choosing a question fills the box. You can edit it before sending.</p>
    </div>
  );
}

function StoredTurn({
  turn,
  latest,
  onSuggest,
  suggestionsDisabled,
  speakState,
  onToggleSpeak,
}: {
  turn: ZenoTurn;
  latest: ZenoChatResponse | null;
  onSuggest: (question: string) => void;
  suggestionsDisabled: boolean;
  speakState: "idle" | "loading" | "speaking";
  onToggleSpeak: () => void;
}) {
  const { headline, summary } = splitStoredAnswer(turn.content);
  const metadata = ZenoTurnMetadataSchema.safeParse(turn.metadata);
  const stored = metadata.success ? metadata.data : null;
  // The newest answer is kept in memory only so its structured parts (findings,
  // recommendations, suggestions) can show. The backend stores just the headline,
  // summary, evidence and limitations, so reopening an investigation shows those.
  const matchesLatest = latest !== null && turn.content === `${latest.answer.headline}\n\n${latest.answer.summary}`;
  const investigation: ZenoInvestigation | null = matchesLatest ? latest.investigation : stored?.investigation ?? null;
  return (
    <AnswerBlock
      headline={headline}
      summary={summary}
      evidence={turn.evidence}
      limitations={matchesLatest ? latest.limitations : stored?.limitations ?? []}
      findings={matchesLatest ? latest.findings : []}
      possibleCauses={matchesLatest ? latest.possible_causes : []}
      recommendations={matchesLatest ? latest.recommendations : []}
      relatedPages={matchesLatest ? latest.related_pages : []}
      suggestedQuestions={matchesLatest ? latest.suggested_questions : []}
      investigation={investigation}
      onSuggest={onSuggest}
      suggestionsDisabled={suggestionsDisabled}
      speakState={speakState}
      onToggleSpeak={onToggleSpeak}
    />
  );
}

export type InvestigationPanelProps = {
  active: ZenoConversationSummary | null;
  turns: ZenoTurn[];
  turnsLoading: boolean;
  turnsError: unknown;
  hasEarlierTurns: boolean;
  onLoadEarlier: () => void;
  latest: ZenoChatResponse | null;
  pendingQuestion: string | null;
  draft: string;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  onSuggest: (question: string) => void;
  onNew: () => void;
  onOpenHistory: () => void;
  historyCount: number;
  canAsk: boolean;
  composerNote: string | null;
  notice: AskNotice | null;
  onDismissNotice: () => void;
};

/** The conversation Zeno is in the middle of, and the box for the next question. */
export function InvestigationPanel({
  active,
  turns,
  turnsLoading,
  turnsError,
  hasEarlierTurns,
  onLoadEarlier,
  latest,
  pendingQuestion,
  draft,
  onDraftChange,
  onSubmit,
  onSuggest,
  onNew,
  onOpenHistory,
  historyCount,
  canAsk,
  composerNote,
  notice,
  onDismissNotice,
}: InvestigationPanelProps) {
  const logRef = useRef<HTMLDivElement | null>(null);
  const voice = useJarvisVoice({
    onTranscript: (text) => {
      const combined = draft.trim() ? `${draft.trim()} ${text}` : text;
      onDraftChange(combined.slice(0, MAX_QUESTION));
      window.setTimeout(() => document.getElementById(QUESTION_INPUT_ID)?.focus(), 0);
    },
  });
  const lastSpokenLatestRef = useRef<string | null>(null);
  useEffect(() => {
    if (!voice.autoSpeak || !latest) return;
    const text = `${latest.answer.headline}. ${latest.answer.summary}`.trim();
    if (!text || lastSpokenLatestRef.current === text) return;
    lastSpokenLatestRef.current = text;
    void voice.speak(text, "latest-answer");
  }, [latest, voice]);
  const busy = pendingQuestion !== null;
  const hasConversation = active !== null || latest !== null || pendingQuestion !== null;
  const latestMatchedTurn = latest
    ? turns.some((turn) => turn.role === "assistant" && turn.content === `${latest.answer.headline}\n\n${latest.answer.summary}`)
    : true;
  const steps = questionSteps(turns, !hasEarlierTurns);
  const askedCount = turns.filter((turn) => turn.role === "user").length;
  const pendingStep = !hasEarlierTurns && askedCount > 0 ? askedCount + 1 : undefined;

  // Keep the newest answer in view. On narrow screens the page itself scrolls,
  // so this only moves the transcript when it is its own scroll region.
  useEffect(() => {
    const element = logRef.current;
    if (element && (latest || pendingQuestion)) element.scrollTop = element.scrollHeight;
  }, [latest, pendingQuestion, turns.length]);

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (!busy && canAsk && draft.trim()) onSubmit();
    }
  }

  function handleNew() {
    onNew();
    window.setTimeout(() => document.getElementById(QUESTION_INPUT_ID)?.focus(), 0);
  }

  const remaining = MAX_QUESTION - draft.length;
  const title = active ? active.title : "Investigate with Zeno";
  const description = active
    ? `${active.turn_count} turn${active.turn_count === 1 ? "" : "s"} · last updated ${relativeTime(active.updated_at)} · kept until ${formatUtc(active.expires_at)}`
    : "Start a new investigation or continue one from the history.";

  return (
    <Panel
      id="jarvis-investigation"
      tag="JARVIS / INVESTIGATION"
      eyebrow="Conversational investigation"
      title={title}
      description={description}
      actions={
        <>
          <button
            type="button"
            onClick={onOpenHistory}
            className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.03] px-3 py-1.5 text-xs! font-semibold text-slate-200 hover:border-white/25 lg:hidden"
          >
            <History size={13} aria-hidden="true" />
            History ({historyCount})
          </button>
          <button
            type="button"
            onClick={handleNew}
            disabled={busy}
            className="focus-ring inline-flex items-center gap-1.5 rounded-lg border border-[#8b75ff]/35 bg-[#8b75ff]/12 px-3 py-1.5 text-xs! font-semibold text-[#ded8ff] hover:border-[#8b75ff]/60 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Plus size={13} aria-hidden="true" />
            New investigation
          </button>
        </>
      }
    >
      <div className="flex flex-col">
        <div
          ref={logRef}
          role="log"
          aria-label="Investigation transcript"
          aria-live="polite"
          className={cn(
            "deck-inset scroll-thin min-h-[10rem] space-y-6 p-3 pr-1 sm:p-4 sm:pr-1",
            hasConversation && "lg:max-h-[min(62vh,44rem)] lg:overflow-y-auto",
          )}
        >
          {!hasConversation ? (
            <StarterState onPick={onSuggest} />
          ) : (
            <>
              {hasEarlierTurns ? (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={onLoadEarlier}
                    disabled={turnsLoading}
                    className="focus-ring rounded-lg border border-white/10 px-3 py-1.5 text-xs! font-semibold text-slate-300 transition hover:border-white/25 hover:text-white disabled:opacity-50"
                  >
                    Load earlier messages
                  </button>
                </div>
              ) : null}

              {turnsError ? (
                <JarvisNotice
                  kind={
                    turnsError instanceof JarvisRequestError
                      ? jarvisErrorKind(turnsError.code, turnsError.status)
                      : "error"
                  }
                />
              ) : null}

              {turnsLoading && turns.length === 0 ? (
                <div aria-busy="true">
                  <p className="sr-only" role="status">
                    Loading this investigation
                  </p>
                  <SkeletonPanel rows={1} />
                </div>
              ) : null}

              {turns.map((turn) =>
                turn.role === "user" ? (
                  <QuestionBubble key={turn.id} text={turn.content} step={steps.get(turn.id)} />
                ) : (
                  <StoredTurn
                    key={turn.id}
                    turn={turn}
                    latest={latest}
                    onSuggest={onSuggest}
                    suggestionsDisabled={busy}
                    speakState={voice.loadingAudioId === turn.id ? "loading" : voice.speakingId === turn.id ? "speaking" : "idle"}
                    onToggleSpeak={() => void voice.speak(turn.content, turn.id)}
                  />
                ),
              )}

              {pendingQuestion !== null ? (
                <div className="space-y-3">
                  <QuestionBubble text={pendingQuestion} pending step={pendingStep} />
                  <p role="status" className="flex items-center gap-2 pl-1 text-xs text-slate-400">
                    <span className="jv-breathe h-1.5 w-1.5 rounded-full bg-[#54d7e9] shadow-[0_0_10px_rgba(84,215,233,0.8)]" aria-hidden="true" />
                    Zeno is reading the verified figures for this question.
                  </p>
                </div>
              ) : null}

              {latest && !latestMatchedTurn ? (
                <AnswerBlock
                  headline={latest.answer.headline}
                  summary={latest.answer.summary}
                  evidence={latest.evidence}
                  limitations={latest.limitations}
                  findings={latest.findings}
                  possibleCauses={latest.possible_causes}
                  recommendations={latest.recommendations}
                  relatedPages={latest.related_pages}
                  suggestedQuestions={latest.suggested_questions}
                  investigation={latest.investigation}
                  onSuggest={onSuggest}
                  suggestionsDisabled={busy}
                  speakState={voice.loadingAudioId === "latest-answer" ? "loading" : voice.speakingId === "latest-answer" ? "speaking" : "idle"}
                  onToggleSpeak={() => void voice.speak(`${latest.answer.headline}. ${latest.answer.summary}`, "latest-answer")}
                />
              ) : null}
            </>
          )}
        </div>

        {notice ? (
          <div className="mt-5">
            <JarvisNotice
              kind={notice.kind}
              retryAfterSeconds={notice.retryAfterSeconds}
              onDismiss={onDismissNotice}
            />
          </div>
        ) : null}

        <form
          className="mt-5 space-y-2 border-t border-white/[0.07] pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy && canAsk && draft.trim()) onSubmit();
          }}
        >
          <label htmlFor={QUESTION_INPUT_ID} className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <span className="hud-sigil" aria-hidden="true" />
            Question for Zeno
          </label>
          <textarea
            id={QUESTION_INPUT_ID}
            rows={2}
            maxLength={MAX_QUESTION}
            value={draft}
            onChange={(event) => onDraftChange(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about revenue, supply, trust, operations, finance or growth"
            aria-describedby="jarvis-question-hint"
            aria-busy={busy}
            className="focus-ring w-full resize-y rounded-xl border border-white/12 bg-[#05060d]/80 px-4 py-3 text-sm leading-6 text-slate-100 transition placeholder:text-slate-600 focus:border-[#8b75ff]/50 focus:shadow-[0_0_0_1px_rgba(139,117,255,0.2),0_0_28px_rgba(139,117,255,0.14)]"
          />
          {voice.voiceError ? (
            <p role="alert" className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-3 py-1.5 text-xs text-amber-100">
              {voice.voiceError}
              <button type="button" onClick={voice.dismissVoiceError} className="focus-ring ml-2 font-semibold underline-offset-2 hover:underline">
                Dismiss
              </button>
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p id="jarvis-question-hint" className="text-[11px] leading-4 text-slate-500">
              {composerNote ?? "Enter sends. Shift+Enter adds a line."}
              {remaining <= 200 ? ` ${remaining} characters left.` : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Voice language"
                value={voice.language}
                onChange={(event) => voice.setLanguage(event.target.value as VoiceLanguage)}
                className="focus-ring rounded-xl border border-white/12 bg-[#05060d]/80 px-2.5 py-2 text-xs font-semibold text-slate-300 [&>option]:bg-[#0b0e1a]"
              >
                <option value="english">English</option>
                <option value="swahili">Swahili</option>
              </select>
              <button
                type="button"
                onClick={voice.toggleRecording}
                disabled={busy || !canAsk || voice.transcribing}
                aria-label={voice.recording ? "Stop voice recording" : "Speak question (STT)"}
                className={`focus-ring inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  voice.recording
                    ? "border-rose-400/50 bg-rose-500/20 text-rose-100 animate-pulse"
                    : "border-white/12 bg-white/[0.04] text-slate-200 hover:border-[#8b75ff]/40 hover:text-white"
                }`}
              >
                {voice.transcribing ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : voice.recording ? (
                  <Square size={13} aria-hidden="true" />
                ) : (
                  <Mic size={14} aria-hidden="true" />
                )}
                {voice.transcribing ? "Transcribing…" : voice.recording ? "Stop" : "Voice"}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (voice.speakingId) voice.stopSpeaking();
                  voice.setAutoSpeak(!voice.autoSpeak);
                }}
                aria-pressed={voice.autoSpeak}
                className={`focus-ring inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  voice.autoSpeak
                    ? "border-[#54d7e9]/40 bg-[#54d7e9]/15 text-[#b6f4fc]"
                    : "border-white/12 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {voice.autoSpeak ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
                {voice.autoSpeak ? "Auto-speak on" : "Auto-speak"}
              </button>
              <button
                type="submit"
                disabled={busy || !canAsk || draft.trim() === ""}
                className="focus-ring inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8b75ff] to-[#6366f1] px-4 py-2 text-sm! font-semibold text-white shadow-[0_8px_24px_rgba(139,117,255,0.25)] transition hover:-translate-y-px hover:brightness-110 hover:shadow-[0_12px_30px_rgba(139,117,255,0.35)] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
              >
                {busy ? "Investigating…" : "Ask Zeno"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </Panel>
  );
}
