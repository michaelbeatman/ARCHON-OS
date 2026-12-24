import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  FolderOutput,
  Mic,
  Music,
  Plus,
  Save,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { Modal } from "@/components/ui";
import { saveWorkspaceDraft } from "@/lib/workspacePersistence";

export interface VoiceTake {
  id: string;
  index: number;
  text: string;
  audio_file: string;
  duration_sec: number;
  trim_start_sec: number;
  trim_end_sec: number;
  pause_after_ms: number;
  recorded_at: string;
}

export interface VoiceMusicTrack {
  file: string;
  filename: string;
  volume_db: number;
  ducking: boolean;
  duration_sec: number;
}

export interface VoiceSfxItem {
  id: string;
  file: string;
  filename: string;
  at_take_index: number;
  offset_sec: number;
  volume_db: number;
  duration_sec: number;
}

export interface VoiceOverSession {
  session_id: string;
  task_id: string;
  title: string;
  project_slug: string;
  mastering: {
    enabled: boolean;
    highpass_hz: number;
    denoise_nr: number;
    normalize_lufs: number;
  };
  takes: VoiceTake[];
  music: VoiceMusicTrack | null;
  sfx: VoiceSfxItem[];
  exports: {
    voice_raw?: string;
    voice_master?: string;
    full_mix?: string;
    timeline?: string;
    total_duration_sec?: number;
    rendered_at?: string;
    inbox_dir?: string;
    exported_at?: string;
  };
  updated_at?: string;
}

export interface VoiceOverStudioModalProps {
  open: boolean;
  sessionId: string;
  taskId?: string;
  title?: string;
  initialScript?: string;
  /** Clip je Take-Nummer; läuft beim Aufnehmen stumm mit. */
  clipUrls?: Record<number, string>;
  onClose: () => void;
  onExported?: (inboxDir: string, session: VoiceOverSession) => void;
}

function fileUrl(sessionId: string, filename: string, bust: number): string {
  return `/api/voice/studio/sessions/${encodeURIComponent(sessionId)}/files/${encodeURIComponent(filename)}?v=${bust}`;
}

export function VoiceOverStudioModal({
  open,
  sessionId,
  taskId = "",
  title = "",
  initialScript = "",
  clipUrls = {},
  onClose,
  onExported,
}: VoiceOverStudioModalProps) {
  const [session, setSession] = useState<VoiceOverSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recordingTakeId, setRecordingTakeId] = useState<string | null>(null);
  const [recSeconds, setRecSeconds] = useState(0);
  const [audioBust, setAudioBust] = useState(() => Date.now());
  const [sfxTargetTake, setSfxTargetTake] = useState(1);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const clipRefs = useRef<Record<string, HTMLVideoElement | null>>({});

  useEffect(() => {
    if (!open || !sessionId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotice(null);
    fetch("/api/voice/studio/sessions/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        session_id: sessionId,
        task_id: taskId,
        title: title || `VoiceOver ${sessionId}`,
        script: initialScript,
      }),
    })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
        return d.session as VoiceOverSession;
      })
      .then((s) => {
        if (!cancelled) {
          setSession(s);
          saveWorkspaceDraft("last_voiceover_session", { sessionId: s.session_id, title: s.title });
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Session konnte nicht geladen werden.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      stopRecordingCleanup();
    };
  }, [open, sessionId, taskId, title, initialScript]);

  const stopRecordingCleanup = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
  };

  const persistMeta = async (next: VoiceOverSession, quiet = true) => {
    setSession(next);
    try {
      const r = await fetch(`/api/voice/studio/sessions/${encodeURIComponent(next.session_id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: next.title,
          project_slug: next.project_slug,
          mastering: next.mastering,
          takes: next.takes,
          music: next.music ? { volume_db: next.music.volume_db, ducking: next.music.ducking } : undefined,
          sfx: next.sfx,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
      if (d.session) setSession(d.session as VoiceOverSession);
      if (!quiet) setNotice("Änderungen dauerhaft gespeichert.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen.");
    }
  };

  const startRecording = async (takeId: string) => {
    if (!session) return;
    setError(null);
    setNotice(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false },
      });
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const rec = new MediaRecorder(stream, { mimeType });
      recorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      rec.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: mimeType });
        stopRecordingCleanup();
        setRecordingTakeId(null);
        setRecSeconds(0);
        if (blob.size < 200) {
          setError("Aufnahme war zu kurz oder leer.");
          return;
        }
        setBusy(true);
        try {
          const fd = new FormData();
          fd.append("file", blob, `${takeId}.webm`);
          const r = await fetch(
            `/api/voice/studio/sessions/${encodeURIComponent(session.session_id)}/takes/${encodeURIComponent(takeId)}/audio`,
            { method: "POST", body: fd },
          );
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
          setSession(d.session as VoiceOverSession);
          setAudioBust(Date.now());
          setNotice(`Take ${takeId} dauerhaft auf Disk gespeichert.`);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Aufnahme konnte nicht gespeichert werden.");
        } finally {
          setBusy(false);
        }
      };

      rec.start(250);
      const clip = clipRefs.current[takeId];
      if (clip) {
        clip.muted = true;
        clip.currentTime = 0;
        void clip.play().catch(() => undefined);
      }
      setRecordingTakeId(takeId);
      setRecSeconds(0);
      timerRef.current = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch (e) {
      setError(
        e instanceof Error
          ? `Mikrofon-Zugriff fehlgeschlagen: ${e.message}`
          : "Mikrofon konnte nicht geöffnet werden.",
      );
    }
  };

  const stopRecording = () => {
    if (recordingTakeId) clipRefs.current[recordingTakeId]?.pause();
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const uploadTrack = async (trackType: "music" | "sfx", file: File) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("at_take_index", String(sfxTargetTake));
      fd.append("volume_db", trackType === "music" ? "-18" : "-10");
      const r = await fetch(
        `/api/voice/studio/sessions/${encodeURIComponent(session.session_id)}/tracks/${trackType}`,
        { method: "POST", body: fd },
      );
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
      setSession(d.session as VoiceOverSession);
      setAudioBust(Date.now());
      setNotice(trackType === "music" ? "Hintergrundmusik gespeichert." : `Soundeffekt „${file.name}“ hinzugefügt.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Audio-Upload fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const deleteItem = async (kind: "take" | "music" | "sfx", itemId: string) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(
        `/api/voice/studio/sessions/${encodeURIComponent(session.session_id)}/items/${kind}/${encodeURIComponent(itemId)}`,
        { method: "DELETE" },
      );
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
      setSession(d.session as VoiceOverSession);
      setAudioBust(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Löschen fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const addTake = () => {
    if (!session) return;
    const nextIdx = session.takes.length + 1;
    const nextTake: VoiceTake = {
      id: `take_${String(nextIdx).padStart(2, "0")}_${Date.now().toString(36).slice(-3)}`,
      index: nextIdx,
      text: "",
      audio_file: "",
      duration_sec: 0,
      trim_start_sec: 0,
      trim_end_sec: 0,
      pause_after_ms: 300,
      recorded_at: "",
    };
    void persistMeta({ ...session, takes: [...session.takes, nextTake] }, true);
  };

  const renderMix = async (exportToInbox: boolean) => {
    if (!session) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await persistMeta(session, true);
      const r = await fetch(
        `/api/voice/studio/sessions/${encodeURIComponent(session.session_id)}/render`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ export_to_inbox: exportToInbox }),
        },
      );
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
      const updated = d.session as VoiceOverSession;
      setSession(updated);
      setAudioBust(Date.now());
      if (exportToInbox && updated.exports.inbox_dir) {
        setNotice(`Exportiert nach ${updated.exports.inbox_dir} (voice_master.wav, full_mix.wav, timeline.json).`);
        onExported?.(updated.exports.inbox_dir, updated);
      } else {
        setNotice("Studio-Mastering & 3-Spur-Mix berechnet — du kannst unten Vorher/Nachher abhören.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Rendering fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const recordedCount = session ? session.takes.filter((t) => Boolean(t.audio_file)).length : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={
        <div className="flex flex-wrap items-center gap-2 pr-6">
          <Mic className="h-4 w-4 text-[var(--ds-danger)]" />
          <span className="text-sm font-bold text-[var(--ds-text-primary)]">
            VoiceOver-Studio (3-Spur Mini-DAW)
          </span>
          {session && (
            <span className="rounded-md bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-semibold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
              Auto-Save aktiv · {recordedCount}/{session.takes.length} Takes
            </span>
          )}
        </div>
      }
    >
      <div className="max-h-[78vh] space-y-4 overflow-y-auto pr-1" data-testid="voiceover-studio-modal">
        {error && (
          <div className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
            {error}
          </div>
        )}
        {notice && (
          <div className="flex items-center gap-2 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-success)] dark:text-[var(--ds-success)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {loading || !session ? (
          <p className="py-8 text-center text-xs text-[var(--ds-text-muted)]">
            Lade persistente VoiceOver-Session …
          </p>
        ) : (
          <>
            {/* Projekt-Kopf & Studio-Mastering */}
            <div className="grid gap-3 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/40 p-3 md:grid-cols-3">
              <label className="space-y-1">
                <span className="block font-mono font-sans! text-xs font-bold uppercase text-[var(--ds-text-muted)]">
                  Projekt-Ordner (data/inbox/shorts/…)
                </span>
                <input
                  type="text"
                  value={session.project_slug}
                  onChange={(e) => setSession({ ...session, project_slug: e.target.value })}
                  onBlur={() => void persistMeta(session, true)}
                  className="w-full rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 font-mono font-sans! text-xs text-[var(--ds-text-primary)]"
                />
              </label>

              <div className="space-y-1 md:col-span-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 font-mono font-sans! text-xs font-bold uppercase text-[var(--ds-text-muted)]">
                    <Sliders className="h-3 w-3" /> Studio-Mastering (ffmpeg)
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--ds-text-primary)]">
                    <input
                      type="checkbox"
                      checked={session.mastering.enabled}
                      onChange={(e) =>
                        void persistMeta({
                          ...session,
                          mastering: { ...session.mastering, enabled: e.target.checked },
                        })
                      }
                    />
                    Entrauschen + EQ + Kompressor + -14 LUFS
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <label className="flex items-center justify-between rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1">
                    <span className="text-[var(--ds-text-muted)]">Highpass</span>
                    <span className="font-mono font-sans! font-semibold">{session.mastering.highpass_hz} Hz</span>
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1">
                    <span className="text-[var(--ds-text-muted)]">Rauschfilter</span>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={session.mastering.denoise_nr}
                      onChange={(e) =>
                        setSession({
                          ...session,
                          mastering: { ...session.mastering, denoise_nr: Number(e.target.value) || 0 },
                        })
                      }
                      onBlur={() => void persistMeta(session, true)}
                      className="w-12 bg-transparent text-right font-mono font-sans! font-semibold outline-none"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1">
                    <span className="text-[var(--ds-text-muted)]">Ziel-LUFS</span>
                    <span className="font-mono font-sans! font-semibold">{session.mastering.normalize_lufs}</span>
                  </label>
                </div>
              </div>
            </div>

            {/* SPUR 1: STIMME (TELEPROMPTER & TAKES) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]">
                  <Mic className="h-3.5 w-3.5 text-[var(--ds-danger)]" /> Spur 1 — Stimme (Take-für-Take Teleprompter)
                </h4>
                <button
                  type="button"
                  onClick={addTake}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ds-text-primary)] hover:bg-[var(--ds-bg-subtle)]"
                >
                  <Plus className="h-3 w-3" /> Take hinzufügen
                </button>
              </div>

              <div className="space-y-2">
                {session.takes.map((take, idx) => {
                  const isRec = recordingTakeId === take.id;
                  const hasAudio = Boolean(take.audio_file);
                  return (
                    <div
                      key={take.id}
                      className={`rounded-xl border p-3 transition ${
                        isRec
                          ? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]"
                          : hasAudio
                            ? "border-[var(--ds-border)] bg-[var(--ds-bg-surface)]"
                            : "border-[var(--ds-border)] bg-[var(--ds-bg-surface)]"
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <span className="rounded bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-xs font-bold text-[var(--ds-text-secondary)]">
                          Take #{idx + 1} {hasAudio ? `· ${take.duration_sec.toFixed(1)}s` : "· offen"}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isRec ? (
                            <button
                              type="button"
                              onClick={stopRecording}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                            >
                              <Square className="h-3 w-3 fill-current" /> Stopp ({recSeconds}s)
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy || recordingTakeId !== null}
                              onClick={() => void startRecording(take.id)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-40"
                            >
                              <Mic className="h-3 w-3" /> {hasAudio ? "Neu aufnehmen" : "Aufnehmen"}
                            </button>
                          )}
                          {hasAudio && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void deleteItem("take", take.id)}
                              title="Aufnahme löschen (Text bleibt erhalten)"
                              className="inline-flex cursor-pointer items-center rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-1.5 text-[var(--ds-danger)] hover:bg-[var(--ds-bg-subtle)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 flex items-start gap-3">
                        {clipUrls[take.index] && (
                          <video
                            ref={(el) => {
                              clipRefs.current[take.id] = el;
                            }}
                            src={clipUrls[take.index]}
                            muted
                            playsInline
                            controls
                            preload="metadata"
                            className="h-52 max-w-[40%] shrink-0 rounded-lg bg-black"
                            aria-label={`Clip zu Take ${idx + 1}`}
                          />
                        )}
                        <textarea
                          rows={clipUrls[take.index] ? 6 : 2}
                          value={take.text}
                          placeholder="Sprechertext für diesen Take eingeben …"
                          onChange={(e) => {
                            const takes = session.takes.map((t) =>
                              t.id === take.id ? { ...t, text: e.target.value } : t,
                            );
                            setSession({ ...session, takes });
                          }}
                          onBlur={() => void persistMeta(session, true)}
                          className="min-w-0 flex-1 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/30 px-3 py-2 text-sm leading-relaxed font-medium text-[var(--ds-text-primary)] focus:outline-none focus:ring-1 focus:ring-sky-500"
                        />
                      </div>

                      {hasAudio && (
                        <div className="mt-2 grid gap-2 rounded-lg bg-[var(--ds-bg-subtle)]/40 p-2 md:grid-cols-12 md:items-center">
                          <div className="md:col-span-5">
                            <audio
                              controls
                              preload="metadata"
                              src={fileUrl(session.session_id, take.audio_file, audioBust)}
                              className="h-8 w-full"
                            />
                          </div>
                          <label className="flex items-center gap-1 text-xs md:col-span-2">
                            <span className="text-[var(--ds-text-muted)]">Start:</span>
                            <input
                              type="number"
                              step="0.05"
                              min={0}
                              max={Math.max(0, take.duration_sec - 0.05)}
                              value={take.trim_start_sec}
                              onChange={(e) => {
                                const takes = session.takes.map((t) =>
                                  t.id === take.id ? { ...t, trim_start_sec: Number(e.target.value) || 0 } : t,
                                );
                                setSession({ ...session, takes });
                              }}
                              onBlur={() => void persistMeta(session, true)}
                              className="w-16 rounded border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-1.5 py-0.5 font-mono font-sans! text-xs"
                            />
                            <span className="text-[var(--ds-text-muted)]">s</span>
                          </label>
                          <label className="flex items-center gap-1 text-xs md:col-span-2">
                            <span className="text-[var(--ds-text-muted)]">Ende:</span>
                            <input
                              type="number"
                              step="0.05"
                              min={0.05}
                              max={take.duration_sec}
                              value={take.trim_end_sec}
                              onChange={(e) => {
                                const takes = session.takes.map((t) =>
                                  t.id === take.id ? { ...t, trim_end_sec: Number(e.target.value) || take.duration_sec } : t,
                                );
                                setSession({ ...session, takes });
                              }}
                              onBlur={() => void persistMeta(session, true)}
                              className="w-16 rounded border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-1.5 py-0.5 font-mono font-sans! text-xs"
                            />
                            <span className="text-[var(--ds-text-muted)]">s</span>
                          </label>
                          <label className="flex items-center gap-1 text-xs md:col-span-3">
                            <span className="text-[var(--ds-text-muted)]">Pause danach:</span>
                            <input
                              type="number"
                              step={50}
                              min={0}
                              max={3000}
                              value={take.pause_after_ms}
                              onChange={(e) => {
                                const takes = session.takes.map((t) =>
                                  t.id === take.id ? { ...t, pause_after_ms: Number(e.target.value) || 0 } : t,
                                );
                                setSession({ ...session, takes });
                              }}
                              onBlur={() => void persistMeta(session, true)}
                              className="w-16 rounded border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-1.5 py-0.5 font-mono font-sans! text-xs"
                            />
                            <span className="text-[var(--ds-text-muted)]">ms</span>
                          </label>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* SPUR 2 (MUSIK) & SPUR 3 (SFX) */}
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/30 p-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono font-sans! text-xs font-bold uppercase text-[var(--ds-text-primary)]">
                    <Music className="h-3.5 w-3.5 text-[var(--ds-text-secondary)]" /> Spur 2 — Hintergrundmusik (optional)
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--ds-bg-subtle)]">
                    <Upload className="h-3 w-3" /> MP3/WAV wählen
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void uploadTrack("music", f);
                        e.currentTarget.value = "";
                      }}
                    />
                  </label>
                </div>

                {session.music ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-mono font-sans! font-semibold">{session.music.filename}</span>
                      <button
                        type="button"
                        onClick={() => void deleteItem("music", "music")}
                        className="cursor-pointer text-[var(--ds-danger)] hover:underline"
                      >
                        Entfernen
                      </button>
                    </div>
                    <audio
                      controls
                      preload="metadata"
                      src={fileUrl(session.session_id, session.music.file, audioBust)}
                      className="h-8 w-full"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <label className="flex items-center gap-2">
                        <span>Pegel: {session.music.volume_db} dB</span>
                        <input
                          type="range"
                          min={-35}
                          max={0}
                          step={1}
                          value={session.music.volume_db}
                          onChange={(e) =>
                            setSession({
                              ...session,
                              music: session.music ? { ...session.music, volume_db: Number(e.target.value) } : null,
                            })
                          }
                          onMouseUp={() => void persistMeta(session, true)}
                        />
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium">
                        <input
                          type="checkbox"
                          checked={session.music.ducking}
                          onChange={(e) =>
                            void persistMeta({
                              ...session,
                              music: session.music ? { ...session.music, ducking: e.target.checked } : null,
                            })
                          }
                        />
                        Auto-Ducking unter Stimme
                      </label>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--ds-text-muted)]">
                    Noch keine Musik geladen (z. B. dein Google-Flow-Music-Track).
                  </p>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/30 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono font-sans! text-xs font-bold uppercase text-[var(--ds-text-primary)]">
                    <Volume2 className="h-3.5 w-3.5 text-[var(--ds-warning)]" /> Spur 3 — Soundeffekte (SFX)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={sfxTargetTake}
                      onChange={(e) => setSfxTargetTake(Number(e.target.value))}
                      className="rounded border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-1.5 py-1 font-mono font-sans! text-xs"
                    >
                      {session.takes.map((_, i) => (
                        <option key={i + 1} value={i + 1}>
                          bei Take #{i + 1}
                        </option>
                      ))}
                    </select>
                    <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--ds-bg-subtle)]">
                      <Upload className="h-3 w-3" /> SFX
                      <input
                        type="file"
                        accept="audio/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) void uploadTrack("sfx", f);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>

                {session.sfx.length === 0 ? (
                  <p className="text-xs text-[var(--ds-text-muted)]">
                    Optional kurze Effekte (Whoosh, Rascheln, Pling) an einzelne Takes hängen.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {session.sfx.map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate font-mono font-sans! font-semibold">{s.filename}</span>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 font-mono font-sans! text-xs">
                            Take #{s.at_take_index} · {s.volume_db} dB
                          </span>
                          <button
                            type="button"
                            onClick={() => void deleteItem("sfx", s.id)}
                            className="cursor-pointer text-[var(--ds-danger)] hover:underline"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* VORHER / NACHHER & EXPORT */}
            <div className="space-y-3 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-sans! text-xs font-bold uppercase text-[var(--ds-text-primary)]">
                  Mastering-Vorschau &amp; Projekt-Export
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || recordedCount === 0}
                    onClick={() => void persistMeta(session, false)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ds-text-primary)] hover:bg-[var(--ds-bg-subtle)] disabled:opacity-40"
                  >
                    <Save className="h-3.5 w-3.5" /> Stand sichern
                  </button>
                  <button
                    type="button"
                    disabled={busy || recordedCount === 0}
                    onClick={() => void renderMix(false)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> {busy ? "Rendere …" : "Studio-Mix berechnen"}
                  </button>
                  <button
                    type="button"
                    disabled={busy || recordedCount === 0}
                    onClick={() => void renderMix(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
                  >
                    <FolderOutput className="h-3.5 w-3.5" /> In Projekt-Inbox exportieren
                  </button>
                </div>
              </div>

              {session.exports?.full_mix && (
                <div className="grid gap-2 md:grid-cols-3">
                  {session.exports.voice_raw && (
                    <div className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2">
                      <div className="mb-1 font-mono font-sans! text-xs font-bold text-[var(--ds-text-muted)]">
                        VORHER (Roh-Stimme)
                      </div>
                      <audio
                        controls
                        preload="metadata"
                        src={fileUrl(session.session_id, session.exports.voice_raw, audioBust)}
                        className="h-8 w-full"
                      />
                    </div>
                  )}
                  {session.exports.voice_master && (
                    <div className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2">
                      <div className="mb-1 font-mono font-sans! text-xs font-bold text-[var(--ds-text-secondary)] dark:text-[var(--ds-text-secondary)]">
                        NACHHER (Studio-Stimme -14 LUFS)
                      </div>
                      <audio
                        controls
                        preload="metadata"
                        src={fileUrl(session.session_id, session.exports.voice_master, audioBust)}
                        className="h-8 w-full"
                      />
                    </div>
                  )}
                  <div className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2">
                    <div className="mb-1 font-mono font-sans! text-xs font-bold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                      KOMPLETT-MIX (Stimme + Musik + SFX)
                    </div>
                    <audio
                      controls
                      preload="metadata"
                      src={fileUrl(session.session_id, session.exports.full_mix, audioBust)}
                      className="h-8 w-full"
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
