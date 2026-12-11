"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceLanguage = "english" | "swahili";

export function useJarvisVoice(options?: { onTranscript?: (text: string) => void }) {
  const onTranscriptRef = useRef(options?.onTranscript);
  useEffect(() => {
    onTranscriptRef.current = options?.onTranscript;
  }, [options?.onTranscript]);

  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [language, setLanguageState] = useState<VoiceLanguage>("english");
  const [autoSpeak, setAutoSpeakState] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speakAbortRef = useRef<AbortController | null>(null);

  const setAutoSpeak = useCallback((next: boolean) => {
    setAutoSpeakState(next);
  }, []);

  const setLanguage = useCallback((next: VoiceLanguage) => {
    setLanguageState(next);
  }, []);

  const stopAudioPlayback = useCallback(() => {
    speakAbortRef.current?.abort();
    speakAbortRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
    setLoadingAudioId(null);
  }, []);

  const stopMediaStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAudioPlayback();
      stopMediaStream();
    };
  }, [stopAudioPlayback, stopMediaStream]);

  const transcribeBlob = useCallback(
    async (blob: Blob) => {
      setTranscribing(true);
      setVoiceError(null);
      try {
        const formData = new FormData();
        const ext = blob.type.includes("ogg") ? "ogg" : blob.type.includes("mp4") ? "m4a" : "webm";
        formData.append("file", blob, `jarvis-voice.${ext}`);
        formData.append("language", language);

        const response = await fetch("/api/broka/admin/zeno/stt", {
          method: "POST",
          credentials: "same-origin",
          body: formData,
        });
        const payload = (await response.json().catch(() => ({}))) as { text?: string; message?: string };
        if (!response.ok) {
          throw new Error(payload.message ?? "Could not transcribe voice input.");
        }
        const transcript = (payload.text ?? "").trim();
        if (!transcript) {
          setVoiceError("No speech was detected in the recording.");
          return;
        }
        onTranscriptRef.current?.(transcript);
      } catch (err) {
        setVoiceError(err instanceof Error ? err.message : "Voice transcription failed.");
      } finally {
        setTranscribing(false);
      }
    },
    [language],
  );

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
    setRecording(false);
  }, []);

  const startRecording = useCallback(async () => {
    setVoiceError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("Voice recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const recordedType = recorder.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: recordedType });
        chunksRef.current = [];
        stopMediaStream();
        if (blob.size > 0) {
          void transcribeBlob(blob);
        }
      };

      recorder.start();
      setRecording(true);
    } catch (err) {
      stopMediaStream();
      setRecording(false);
      setVoiceError(
        err instanceof Error && err.name === "NotAllowedError"
          ? "Microphone access was denied."
          : "Unable to access the microphone.",
      );
    }
  }, [stopMediaStream, transcribeBlob]);

  const toggleRecording = useCallback(() => {
    if (recording) {
      stopRecording();
    } else if (!transcribing) {
      void startRecording();
    }
  }, [recording, transcribing, startRecording, stopRecording]);

  const speakWithBrowserFallback = useCallback((text: string, id: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return false;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = language === "swahili" ? "sw-KE" : "en-US";
      utterance.onend = () => setSpeakingId((current) => (current === id ? null : current));
      utterance.onerror = () => setSpeakingId((current) => (current === id ? null : current));
      setSpeakingId(id);
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }, [language]);

  const speak = useCallback(
    async (text: string, id = "default") => {
      const cleaned = text.trim();
      if (!cleaned) return;

      if (speakingId === id || loadingAudioId === id) {
        stopAudioPlayback();
        return;
      }

      stopAudioPlayback();
      setVoiceError(null);
      setLoadingAudioId(id);

      const controller = new AbortController();
      speakAbortRef.current = controller;

      try {
        const response = await fetch("/api/broka/admin/zeno/tts", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: cleaned.slice(0, 2000), language }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const errPayload = (await response.json().catch(() => ({}))) as { message?: string };
          if ((response.status === 503 || response.status === 502) && speakWithBrowserFallback(cleaned, id)) {
            setLoadingAudioId(null);
            return;
          }
          throw new Error(errPayload.message ?? "Unable to synthesize speech.");
        }

        const audioBlob = await response.blob();
        if (controller.signal.aborted) return;

        const url = URL.createObjectURL(audioBlob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;

        audio.onended = () => {
          if (audioUrlRef.current === url) {
            URL.revokeObjectURL(url);
            audioUrlRef.current = null;
          }
          setSpeakingId((current) => (current === id ? null : current));
        };
        audio.onerror = () => {
          setSpeakingId((current) => (current === id ? null : current));
          setVoiceError("Audio playback failed.");
        };

        setLoadingAudioId(null);
        setSpeakingId(id);
        await audio.play();
      } catch (err) {
        if (controller.signal.aborted) return;
        setLoadingAudioId(null);
        setSpeakingId(null);
        if (!speakWithBrowserFallback(cleaned, id)) {
          setVoiceError(err instanceof Error ? err.message : "Voice playback failed.");
        }
      }
    },
    [language, loadingAudioId, speakWithBrowserFallback, speakingId, stopAudioPlayback],
  );

  return {
    recording,
    transcribing,
    speakingId,
    loadingAudioId,
    voiceError,
    dismissVoiceError: () => setVoiceError(null),
    language,
    setLanguage,
    autoSpeak,
    setAutoSpeak,
    toggleRecording,
    startRecording,
    stopRecording,
    speak,
    stopSpeaking: stopAudioPlayback,
  };
}
