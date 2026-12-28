import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Keyboard, Mic, RotateCcw, Square, Volume2, VolumeX } from "lucide-react";
import {
  MobilOfflineError,
  sendJarvisTurn,
  type JarvisStatusResponse,
  type JarvisSuggestedAction,
  type JarvisTurnResponse,
} from "@/lib/mobil/aktionen";

type JarvisPhase = "bereit" | "hoert" | "denkt" | "antwort";

const BAR_COUNT = 36;
const IDLE_BARS = Array.from({ length: BAR_COUNT }, () => 3);

const QUICK_ASKS = [
  "Was wartet auf mich?",
  "Welche Agenten sind aktiv?",
  "Was läuft gerade in Archon?",
];

interface JarvisScreenProps {
  offline: boolean;
  jarvisStatus: JarvisStatusResponse | null;
  onExecuteAction: (action: JarvisSuggestedAction) => Promise<void> | void;
  onToggleTts: (enabled: boolean) => Promise<void> | void;
  onBudgetUpdated: () => void;
}

function pickRecorderMime(): { mime: string; ext: string } {
  if (typeof MediaRecorder === "undefined") return { mime: "", ext: "webm" };
  const candidates = [
    { mime: "audio/webm;codecs=opus", ext: "webm" },
    { mime: "audio/webm", ext: "webm" },
    { mime: "audio/ogg;codecs=opus", ext: "ogg" },
    { mime: "audio/mp4", ext: "m4a" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mime)) return c;
  }
  return { mime: "", ext: "webm" };
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function base64ToBlob(b64: string, mime: string): Blob {
  const raw = window.atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime || "audio/wav" });
}

export function JarvisScreen({
  offline,
  jarvisStatus,
  onExecuteAction,
  onToggleTts,
  onBudgetUpdated,
}: JarvisScreenProps) {
  const [phase, setPhase] = useState<JarvisPhase>("bereit");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [suggestedAction, setSuggestedAction] = useState<JarvisSuggestedAction | null>(null);
  const [bars, setBars] = useState<number[]>(IDLE_BARS);
  const [speaking, setSpeaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [typeOpen, setTypeOpen] = useState(false);
  const [typedText, setTypedText] = useState("");
  const [localTtsEnabled, setLocalTtsEnabled] = useState<boolean>(
    () => jarvisStatus?.config?.tts_enabled ?? true,
  );
  const [actionBusy, setActionBusy] = useState(false);

  const sessionIdRef = useRef<string>("mobil");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordExtRef = useRef<string>("webm");
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);
  const meterRafRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof jarvisStatus?.config?.tts_enabled === "boolean") {
      setLocalTtsEnabled(jarvisStatus.config.tts_enabled);
    }
  }, [jarvisStatus?.config?.tts_enabled]);

  const stopMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      window.cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (meterCtxRef.current) {
      void meterCtxRef.current.close().catch(() => null);
      meterCtxRef.current = null;
    }
    setBars(IDLE_BARS);
  }, []);

  const stopPlayback = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
    stopMeter();
  }, [stopMeter]);

  const stopRecordingTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      stopRecordingTracks();
      stopPlayback();
    };
  }, [stopPlayback, stopRecordingTracks]);

  const startAnalyserLoop = useCallback(
    (analyser: AnalyserNode) => {
      if (prefersReducedMotion()) {
        setBars(IDLE_BARS);
        return;
      }
      const bins = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(bins);
        const next: number[] = [];
        const step = Math.max(1, Math.floor(bins.length / BAR_COUNT));
        for (let i = 0; i < BAR_COUNT; i += 1) {
          const val = bins[Math.min(bins.length - 1, i * step)] || 0;
          const h = Math.max(3, Math.min(52, Math.round(3 + (val / 255) * 49)));
          next.push(h);
        }
        setBars(next);
        meterRafRef.current = window.requestAnimationFrame(tick);
      };
      meterRafRef.current = window.requestAnimationFrame(tick);
    },
    [],
  );

  const startStreamMeter = useCallback(
    (stream: MediaStream) => {
      stopMeter();
      if (prefersReducedMotion()) return;
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      try {
        const ctx = new Ctx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        src.connect(analyser);
        meterCtxRef.current = ctx;
        startAnalyserLoop(analyser);
      } catch {
        setBars(IDLE_BARS);
      }
    },
    [startAnalyserLoop, stopMeter],
  );

  const speakWithBrowserFallback = useCallback(
    (textToRead: string) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || !textToRead.trim()) {
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(textToRead);
      utter.lang = "de-DE";
      utter.onstart = () => setSpeaking(true);
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utter);
    },
    [],
  );

  const playServerAudio = useCallback(
    (res: JarvisTurnResponse) => {
      if (!localTtsEnabled) return;
      if (res.audio_b64 && res.audio_mime) {
        try {
          const blob = base64ToBlob(res.audio_b64, res.audio_mime);
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audioElRef.current = audio;
          audioUrlRef.current = url;
          setSpeaking(true);

          if (!prefersReducedMotion()) {
            const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (Ctx) {
              try {
                const ctx = new Ctx();
                const src = ctx.createMediaElementSource(audio);
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 128;
                src.connect(analyser);
                analyser.connect(ctx.destination);
                meterCtxRef.current = ctx;
                startAnalyserLoop(analyser);
              } catch {
                /* Audio direkt ohne Analyser abspielen */
              }
            }
          }

          audio.onended = () => {
            stopPlayback();
          };
          audio.onerror = () => {
            stopPlayback();
            speakWithBrowserFallback(res.answer);
          };
          void audio.play().catch(() => {
            stopPlayback();
            speakWithBrowserFallback(res.answer);
          });
          return;
        } catch {
          speakWithBrowserFallback(res.answer);
          return;
        }
      }
      if (res.tts_status === "fallback_client") {
        speakWithBrowserFallback(res.answer);
      }
    },
    [localTtsEnabled, speakWithBrowserFallback, startAnalyserLoop, stopPlayback],
  );

  const submitTurn = useCallback(
    async (payload: { text?: string; audioBlob?: Blob; audioFilename?: string }) => {
      stopPlayback();
      setErrorMsg(null);
      if (payload.text) {
        setQuestion(payload.text);
      } else {
        setQuestion("Sprachaufnahme …");
      }
      setPhase("denkt");
      try {
        const res = await sendJarvisTurn({
          text: payload.text,
          audioBlob: payload.audioBlob,
          audioFilename: payload.audioFilename,
          sessionId: sessionIdRef.current,
          ttsEnabled: localTtsEnabled,
          language: "de",
        });
        setQuestion(res.transcript || payload.text || "");
        setAnswer(res.answer);
        setSuggestedAction(res.suggested_action);
        setPhase("antwort");
        onBudgetUpdated();
        playServerAudio(res);
      } catch (err) {
        setPhase("bereit");
        if (err instanceof MobilOfflineError) {
          setErrorMsg(err.message);
        } else {
          setErrorMsg(err instanceof Error ? err.message : "Jarvis konnte nicht antworten.");
        }
      }
    },
    [localTtsEnabled, onBudgetUpdated, playServerAudio, stopPlayback],
  );

  const startListening = useCallback(async () => {
    stopPlayback();
    setErrorMsg(null);
    if (offline) {
      setErrorMsg("Ohne Verbindung kann Jarvis nicht zuhören.");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setTypeOpen(true);
      setErrorMsg("Mikrofon ist hier nicht verfügbar. Du kannst deine Frage einfach eintippen.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { mime, ext } = pickRecorderMime();
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recordExtRef.current = ext;
      streamRef.current = stream;
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = () => {
        stopRecordingTracks();
        stopMeter();
        const blob = new Blob(chunksRef.current, { type: mime || "audio/webm" });
        chunksRef.current = [];
        if (blob.size <= 0) {
          setPhase("bereit");
          return;
        }
        void submitTurn({ audioBlob: blob, audioFilename: `jarvis.${recordExtRef.current}` });
      };

      setQuestion("");
      setAnswer("");
      setSuggestedAction(null);
      setPhase("hoert");
      startStreamMeter(stream);
      recorder.start();
    } catch {
      stopRecordingTracks();
      stopMeter();
      setPhase("bereit");
      setErrorMsg("Mikrofon-Zugriff wurde nicht erlaubt.");
    }
  }, [offline, startStreamMeter, stopMeter, stopPlayback, stopRecordingTracks, submitTurn]);

  const stopListening = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    } else {
      stopRecordingTracks();
      stopMeter();
      setPhase("bereit");
    }
  }, [stopMeter, stopRecordingTracks]);

  const handleMicTap = useCallback(() => {
    stopPlayback(); // Barge-In: beim Tippen sofort aufhoeren zu reden
    if (phase === "hoert") {
      stopListening();
    } else if (phase === "bereit") {
      void startListening();
    } else if (phase === "antwort") {
      setPhase("bereit");
      setQuestion("");
      setAnswer("");
      setSuggestedAction(null);
      setErrorMsg(null);
    }
  }, [phase, startListening, stopListening, stopPlayback]);

  const handleQuickAsk = useCallback(
    (q: string) => {
      stopPlayback();
      setTypeOpen(false);
      void submitTurn({ text: q });
    },
    [stopPlayback, submitTurn],
  );

  const handleTypedSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const clean = typedText.trim();
      if (!clean) return;
      stopPlayback();
      setTypedText("");
      setTypeOpen(false);
      void submitTurn({ text: clean });
    },
    [stopPlayback, submitTurn, typedText],
  );

  const handleSuggestedActionTap = useCallback(async () => {
    if (!suggestedAction || actionBusy) return;
    stopPlayback();
    setActionBusy(true);
    try {
      await onExecuteAction(suggestedAction);
    } finally {
      setActionBusy(false);
    }
  }, [actionBusy, onExecuteAction, stopPlayback, suggestedAction]);

  const handleToggleTts = useCallback(() => {
    const next = !localTtsEnabled;
    if (!next) {
      stopPlayback();
    }
    setLocalTtsEnabled(next);
    void onToggleTts(next);
  }, [localTtsEnabled, onToggleTts, stopPlayback]);

  const hintText =
    phase === "hoert"
      ? "Ich höre zu. Tippen, wenn du fertig bist."
      : phase === "denkt"
        ? "Ich sehe nach …"
        : phase === "antwort"
          ? "Neue Frage"
          : "Tippen und sprechen";

  const micLabel =
    phase === "hoert"
      ? "Fertig gesprochen"
      : phase === "antwort"
        ? "Neue Frage"
        : "Mit Jarvis sprechen";

  const budgetExhausted = Boolean(jarvisStatus?.budget?.exhausted);
  const privacyStrict = Boolean(jarvisStatus?.zero_egress_strict);

  return (
    <>
      <main
        className="archon-mobil-scroll"
        style={{ padding: "28px 20px 12px", display: "flex", flexDirection: "column", gap: 20 }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          {phase === "bereit" ? (
            <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.15, fontWeight: 700, letterSpacing: "-0.02em" }}>
              Was brauchst du?
            </h1>
          ) : (
            <p style={{ margin: 0, fontSize: 17, color: "var(--mobil-mute)", overflowWrap: "anywhere" }}>
              {question ? `„${question}“` : "„Ich höre zu…“"}
            </p>
          )}

          <button
            type="button"
            onClick={handleToggleTts}
            aria-pressed={localTtsEnabled}
            aria-label={localTtsEnabled ? "Sprachausgabe ausschalten" : "Sprachausgabe einschalten"}
            style={{
              flex: "none",
              minHeight: 36,
              padding: "0 12px",
              borderRadius: 18,
              border: "1px solid var(--mobil-line)",
              background: "none",
              color: localTtsEnabled ? "var(--mobil-ink)" : "var(--mobil-mute)",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            {localTtsEnabled ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
            <span>{localTtsEnabled ? "Stimme an" : "Stimme aus"}</span>
          </button>
        </div>

        {privacyStrict && phase === "bereit" && (
          <p style={{ margin: 0, fontSize: 14, color: "var(--mobil-mute)" }}>
            Strenger Datenschutz aktiv: OpenRouter-Sprache ist aus.
          </p>
        )}

        {budgetExhausted && phase === "bereit" && (
          <p style={{ margin: 0, fontSize: 14, color: "var(--mobil-warn)" }}>
            Tageslimit für Jarvis ist erreicht. Antworten gibt es heute nur noch schriftlich.
          </p>
        )}

        {errorMsg && (
          <div
            role="alert"
            style={{
              padding: "12px 14px",
              borderRadius: 12,
              background: "var(--mobil-soft)",
              color: "var(--mobil-danger)",
              fontSize: 14,
            }}
          >
            {errorMsg}
          </div>
        )}

        {phase === "bereit" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ borderTop: "1px solid var(--mobil-line)" }}>
              {QUICK_ASKS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={offline}
                  onClick={() => handleQuickAsk(q)}
                  style={{
                    display: "block",
                    width: "100%",
                    minHeight: 56,
                    padding: "14px 0",
                    border: 0,
                    borderBottom: "1px solid var(--mobil-line)",
                    background: "none",
                    textAlign: "left",
                    fontSize: 17,
                    fontWeight: 500,
                  }}
                >
                  {q}
                </button>
              ))}
            </div>

            {!typeOpen ? (
              <button
                type="button"
                onClick={() => setTypeOpen(true)}
                style={{
                  alignSelf: "flex-start",
                  border: 0,
                  background: "none",
                  padding: "6px 0",
                  color: "var(--mobil-mute)",
                  fontSize: 14,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Keyboard size={16} aria-hidden="true" />
                <span>Oder Frage eintippen</span>
              </button>
            ) : (
              <form onSubmit={handleTypedSubmit} style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  value={typedText}
                  onChange={(e) => setTypedText(e.target.value)}
                  placeholder="Frage an Jarvis"
                  aria-label="Frage an Jarvis"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 46,
                    borderRadius: 23,
                    border: "1px solid var(--mobil-line)",
                    background: "var(--mobil-bg)",
                    padding: "0 16px",
                    fontSize: 16,
                  }}
                />
                <button
                  type="submit"
                  disabled={offline || !typedText.trim()}
                  aria-label="Frage senden"
                  style={{
                    flex: "none",
                    width: 46,
                    height: 46,
                    borderRadius: 23,
                    border: 0,
                    background: "var(--mobil-btn)",
                    color: "var(--mobil-btnfg)",
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  <ArrowUp size={20} aria-hidden="true" />
                </button>
              </form>
            )}
          </div>
        )}

        {phase === "antwort" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <h1
              style={{
                margin: 0,
                fontSize: 26,
                lineHeight: 1.3,
                fontWeight: 600,
                letterSpacing: "-0.01em",
                overflowWrap: "anywhere",
              }}
            >
              {answer}
            </h1>

            {suggestedAction && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {suggestedAction.action === "commission_agent" && (
                  <div
                    data-testid="jarvis-commission-preview"
                    style={{
                      padding: "12px 14px",
                      borderRadius: 12,
                      border: "1px solid var(--mobil-line)",
                      background: "var(--mobil-soft)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--mobil-mute)" }}>
                      Agent: <span style={{ color: "var(--mobil-ink)" }}>{suggestedAction.params.agent_id || "orchestrator"}</span>
                    </div>
                    <div style={{ fontSize: 15, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                      {suggestedAction.params.message || "Kein Auftragstext angegeben"}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  disabled={
                    offline ||
                    actionBusy ||
                    (suggestedAction.action === "commission_agent" && !(suggestedAction.params.message || "").trim())
                  }
                  onClick={() => void handleSuggestedActionTap()}
                  style={{
                    alignSelf: "flex-start",
                    minHeight: 48,
                    padding: "0 20px",
                    border: 0,
                    borderRadius: 14,
                    background: "var(--mobil-btn)",
                    color: "var(--mobil-btnfg)",
                    fontSize: 16,
                    fontWeight: 600,
                  }}
                >
                  {suggestedAction.action === "commission_agent" ? "Agent beauftragen" : suggestedAction.label}
                </button>
                {suggestedAction.note && (
                  <p style={{ margin: 0, fontSize: 14, color: "var(--mobil-mute)" }}>
                    {suggestedAction.note}
                  </p>
                )}
              </div>
            )}

            {speaking && (
              <button
                type="button"
                onClick={stopPlayback}
                style={{
                  alignSelf: "flex-start",
                  border: "1px solid var(--mobil-line)",
                  borderRadius: 12,
                  background: "none",
                  padding: "6px 12px",
                  fontSize: 13,
                  color: "var(--mobil-mute)",
                }}
              >
                Vorlesen stoppen
              </button>
            )}
          </div>
        )}
      </main>

      <div
        style={{
          flex: "none",
          padding: "8px 20px 20px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
        }}
      >
        <div
          aria-hidden="true"
          data-testid="jarvis-waveform"
          style={{
            width: "100%",
            height: 56,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          {bars.map((h, idx) => (
            <span
              key={idx}
              style={{
                width: 3,
                borderRadius: 2,
                background: "var(--mobil-red)",
                height: `${h}px`,
              }}
            />
          ))}
        </div>

        <button
          type="button"
          disabled={phase === "denkt" || (phase === "bereit" && offline)}
          onClick={handleMicTap}
          aria-label={micLabel}
          style={{
            width: 88,
            height: 88,
            borderRadius: 44,
            border: 0,
            background: phase === "hoert" ? "var(--mobil-red)" : "var(--mobil-btn)",
            color: phase === "hoert" ? "#ffffff" : "var(--mobil-btnfg)",
            display: "grid",
            placeItems: "center",
          }}
        >
          {phase === "hoert" ? (
            <Square size={30} fill="currentColor" aria-hidden="true" />
          ) : phase === "antwort" ? (
            <RotateCcw size={34} aria-hidden="true" />
          ) : (
            <Mic size={36} aria-hidden="true" />
          )}
        </button>

        <p aria-live="polite" style={{ margin: 0, fontSize: 15, color: "var(--mobil-mute)" }}>
          {hintText}
        </p>
      </div>
    </>
  );
}
