import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Link2, Mic, Pause, Play, Square, Type, Upload, Video, X, Check, Search } from "lucide-react";
import {
  abortChunkedUpload,
  formatBytesDe,
  loadSendTargets,
  MOBIL_MAX_UPLOAD_BYTES,
  MobilOfflineError,
  sendMobilMaterial,
  transcribeMobilVoice,
  uploadFileChunkedResumable,
  type MobilDecisionReceipt,
  type MobilSendKind,
  type MobilSendTarget,
  type MobilUploadProgress,
  type MobilUploadResult,
} from "@/lib/mobil/aktionen";
import type { SharedHandoffPayload } from "@/lib/mobil/shareHandoff";

interface SendenScreenProps {
  offline: boolean;
  initialShared: SharedHandoffPayload | null;
  onConsumeShared: () => void;
  onSent: (receipt: MobilDecisionReceipt) => void;
}

const DEFAULT_TARGET: MobilSendTarget = { key: "eingang", type: "eingang", id: "", label: "Eingang" };
const LAST_TARGET_KEY = "archon:mobil-last-target";

function lastTargetKey(): string {
  try {
    return window.localStorage.getItem(LAST_TARGET_KEY) || "";
  } catch {
    return "";
  }
}

const KIND_OPTIONS: Array<{ id: MobilSendKind; label: string; icon: typeof Camera }> = [
  { id: "photo", label: "Foto", icon: Camera },
  { id: "video", label: "Video", icon: Video },
  { id: "link", label: "Link", icon: Link2 },
  { id: "prompt", label: "Text", icon: Type },
];

function detectKindFromFile(file: File): MobilSendKind {
  if (file.type.startsWith("video/") || /\.(mp4|mov|webm|m4v)$/i.test(file.name)) {
    return "video";
  }
  return "photo";
}

function pickRecorderMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

export function SendenScreen({ offline, initialShared, onConsumeShared, onSent }: SendenScreenProps) {
  const [kind, setKind] = useState<MobilSendKind>("video");
  const [file, setFile] = useState<File | null>(null);
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [uploadResult, setUploadResult] = useState<MobilUploadResult | null>(null);
  const [progress, setProgress] = useState<MobilUploadProgress | null>(null);
  const [uploadState, setUploadState] = useState<"idle" | "uploading" | "paused" | "done" | "error">("idle");

  const [sharedUrl, setSharedUrl] = useState("");
  const [sharedTitle, setSharedTitle] = useState("");
  const [sharedText, setSharedText] = useState("");
  const [prompt, setPrompt] = useState("");

  const [targets, setTargets] = useState<MobilSendTarget[]>([DEFAULT_TARGET]);
  const [selectedTarget, setSelectedTarget] = useState<MobilSendTarget>(DEFAULT_TARGET);

  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [lastKey, setLastKey] = useState(lastTargetKey);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");

  const chooseTarget = (target: MobilSendTarget) => {
    setSelectedTarget(target);
    setSearchOpen(false);
    setQuery("");
    if (target.type === "eingang") return;
    setLastKey(target.key);
    try {
      window.localStorage.setItem(LAST_TARGET_KEY, target.key);
    } catch {
      /* Merken ist nur eine Bequemlichkeit */
    }
  };

  // Reale Ziele (Eingang, Agenten, Projekte) laden
  useEffect(() => {
    let active = true;
    void loadSendTargets().then((list) => {
      if (!active) return;
      setTargets(list);
      setSelectedTarget((prev) => list.find((t) => t.key === prev.key) || list[0] || DEFAULT_TARGET);
    });
    return () => {
      active = false;
    };
  }, []);

  // Geteilten Inhalt aus dem Share Target einmalig uebernehmen (nie automatisch ausloesen!)
  useEffect(() => {
    if (!initialShared) return;
    const firstFile = initialShared.files[0];
    if (firstFile) {
      setFile(firstFile);
      setKind(detectKindFromFile(firstFile));
      setUploadId(null);
      setUploadResult(null);
      setProgress(null);
      setUploadState("idle");
    } else if (initialShared.url) {
      setKind("link");
      setSharedUrl(initialShared.url);
    } else if (initialShared.text || initialShared.title) {
      setKind("link");
    }
    if (initialShared.title) setSharedTitle(initialShared.title);
    if (initialShared.text) setSharedText(initialShared.text);
    setPrompt("");
    onConsumeShared();
  }, [initialShared, onConsumeShared]);

  // Mikrofon und laufenden Upload beim Verlassen sauber beenden
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const resetFileState = useCallback(() => {
    abortRef.current?.abort();
    setFile(null);
    setUploadId(null);
    setUploadResult(null);
    setProgress(null);
    setUploadState("idle");
    setErrorMsg(null);
  }, []);

  const startOrResumeUpload = useCallback(
    async (targetFile: File, existingId: string | null): Promise<MobilUploadResult | null> => {
      if (targetFile.size > MOBIL_MAX_UPLOAD_BYTES) {
        setUploadState("error");
        setErrorMsg("Die Datei ist größer als 300 MB.");
        return null;
      }
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setUploadState("uploading");
      setErrorMsg(null);
      try {
        const res = await uploadFileChunkedResumable(targetFile, {
          target: selectedTarget,
          existingUploadId: existingId,
          signal: ctrl.signal,
          onUploadId: (id) => setUploadId(id),
          onProgress: (p) => setProgress(p),
        });
        setUploadResult(res);
        setUploadState("done");
        return res;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          setUploadState("paused");
          return null;
        }
        if (err instanceof MobilOfflineError) {
          setUploadState("paused");
          setErrorMsg(err.message);
          return null;
        }
        setUploadState("error");
        setErrorMsg(err instanceof Error ? err.message : "Hochladen fehlgeschlagen.");
        return null;
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
      }
    },
    [selectedTarget],
  );

  // Bei zurueckgekehrter Verbindung pausierten Upload automatisch fortsetzen
  useEffect(() => {
    if (!offline && uploadState === "paused" && file && uploadId) {
      void startOrResumeUpload(file, uploadId);
    }
  }, [offline, uploadState, file, uploadId, startOrResumeUpload]);

  const handleFileChosen = (chosen: File | null) => {
    if (!chosen) return;
    if (uploadId && uploadState !== "done") {
      void abortChunkedUpload(uploadId).catch(() => {});
    }
    setErrorMsg(null);
    if (chosen.size > MOBIL_MAX_UPLOAD_BYTES) {
      setFile(null);
      setUploadState("error");
      setErrorMsg("Die Datei ist größer als 300 MB.");
      return;
    }
    setFile(chosen);
    setKind(detectKindFromFile(chosen));
    setUploadId(null);
    setUploadResult(null);
    setProgress({
      uploadId: "",
      uploadedBytes: 0,
      totalBytes: chosen.size,
      uploadedChunks: 0,
      totalChunks: Math.max(1, Math.ceil(chosen.size / (8 * 1024 * 1024))),
      percent: 0,
    });
    setUploadState("idle");
  };

  const handlePauseUpload = () => {
    abortRef.current?.abort();
    setUploadState("paused");
  };

  const handleAbortUpload = async () => {
    abortRef.current?.abort();
    const idToDelete = uploadId;
    resetFileState();
    if (idToDelete) {
      try {
        await abortChunkedUpload(idToDelete);
      } catch {
        /* Bereinigung erfolgt spaetestens nach 24h auf dem Server */
      }
    }
  };

  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  }, []);

  const handleToggleDictation = async () => {
    if (recording) {
      stopRecording();
      return;
    }
    if (offline || transcribing) return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setErrorMsg("Sprachaufnahme wird auf diesem Gerät nicht unterstützt.");
      return;
    }
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = pickRecorderMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setRecording(false);
        const type = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        if (blob.size === 0) return;
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        setTranscribing(true);
        void transcribeMobilVoice(blob, `prompt.${ext}`)
          .then((text) => {
            if (text) {
              setPrompt((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
            }
          })
          .catch((err) => {
            setErrorMsg(err instanceof Error ? err.message : "Spracherkennung fehlgeschlagen.");
          })
          .finally(() => setTranscribing(false));
      };
      recorder.start();
      setRecording(true);
    } catch (err) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setRecording(false);
      setErrorMsg(err instanceof Error ? err.message : "Mikrofon-Zugriff nicht erlaubt.");
    }
  };

  const handleSend = async () => {
    if (offline || sending || uploadState === "uploading") return;
    setErrorMsg(null);

    const isMedia = kind === "photo" || kind === "video";
    let finalUploadId = uploadResult?.uploadId || "";

    if (isMedia && file && !finalUploadId) {
      const done = await startOrResumeUpload(file, uploadId);
      if (!done) return;
      finalUploadId = done.uploadId;
    }

    const cleanPrompt = prompt.trim();
    const cleanUrl = sharedUrl.trim();
    const cleanText = sharedText.trim();
    if (!finalUploadId && !cleanUrl && !cleanText && !cleanPrompt) {
      setErrorMsg(
        kind === "prompt"
          ? "Bitte schreib oder diktiere deinen Text."
          : kind === "link"
            ? "Bitte gib einen Link an oder schreib einen Text."
            : "Bitte wähle eine Datei aus.",
      );
      return;
    }

    setSending(true);
    try {
      const receipt = await sendMobilMaterial({
        kind,
        target: selectedTarget,
        uploadId: finalUploadId || undefined,
        sharedUrl: cleanUrl || undefined,
        sharedTitle: sharedTitle.trim() || undefined,
        sharedText: cleanText || undefined,
        prompt: cleanPrompt || undefined,
      });
      resetFileState();
      setSharedUrl("");
      setSharedTitle("");
      setSharedText("");
      setPrompt("");
      onSent(receipt);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Senden fehlgeschlagen.");
    } finally {
      setSending(false);
    }
  };

  const isMedia = kind === "photo" || kind === "video";
  const hasSharedMeta = Boolean(sharedTitle.trim() || sharedText.trim());
  const pct = uploadState === "done" ? 100 : progress?.percent ?? 0;
  const noteLabel = kind === "prompt" ? "Dein Text" : "Was soll damit passieren?";
  const notePlaceholder =
    kind === "prompt" ? "Schreib oder diktiere deinen Auftrag" : "Zum Beispiel: Als Szene 3 verwenden";

  const fileNote =
    uploadState === "done"
      ? "Fertig übertragen"
      : uploadState === "uploading"
        ? `Übertrage (${pct} %) · Stück ${progress?.uploadedChunks ?? 0} von ${progress?.totalChunks ?? 1}`
        : uploadState === "paused"
          ? `Pausiert bei ${pct} %. Bricht das Netz ab, geht es hier weiter.`
          : uploadState === "error"
            ? "Hochladen unterbrochen."
            : "Direkt zu deinem Archon. Bricht das Netz ab, geht es hier weiter.";

  const canSubmit =
    !offline &&
    !sending &&
    uploadState !== "uploading" &&
    Boolean(file || uploadResult || sharedUrl.trim() || sharedText.trim() || prompt.trim());

  return (
    <main
      className="archon-mobil-scroll"
      style={{ padding: "28px 20px 24px", display: "flex", flexDirection: "column", gap: 22 }}
    >
      <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.15, fontWeight: 700, letterSpacing: "-0.02em" }}>
        An Archon senden
      </h1>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
        {KIND_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = kind === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setKind(opt.id);
                setErrorMsg(null);
              }}
              style={{
                height: 76,
                borderRadius: 14,
                border: active ? "1px solid var(--mobil-btn)" : "1px solid var(--mobil-line)",
                background: active ? "var(--mobil-btn)" : "transparent",
                color: active ? "var(--mobil-btnfg)" : "var(--mobil-ink)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                fontSize: 14,
                fontWeight: 500,
              }}
            >
              <Icon size={24} aria-hidden="true" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {isMedia && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            padding: "14px 0",
            borderTop: "1px solid var(--mobil-line)",
            borderBottom: "1px solid var(--mobil-line)",
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={kind === "video" ? "video/*" : "image/*"}
            style={{ display: "none" }}
            onChange={(e) => {
              handleFileChosen(e.target.files?.[0] || null);
              e.target.value = "";
            }}
          />

          {!file ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                height: 52,
                borderRadius: 12,
                border: "1px dashed var(--mobil-line)",
                background: "var(--mobil-soft)",
                fontSize: 15,
                fontWeight: 500,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <Upload size={18} aria-hidden="true" />
              <span>{kind === "video" ? "Video auswählen (max. 300 MB)" : "Foto auswählen"}</span>
            </button>
          ) : (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <span style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{file.name}</span>
                <span style={{ color: "var(--mobil-mute)", fontSize: 14, whiteSpace: "nowrap" }}>
                  {formatBytesDe(file.size)}
                </span>
              </div>
              <div style={{ height: 4, borderRadius: 2, background: "var(--mobil-line)", overflow: "hidden" }}>
                <div
                  style={{
                    height: 4,
                    borderRadius: 2,
                    background: "var(--mobil-ok)",
                    width: `${Math.max(uploadState === "uploading" ? 3 : 0, pct)}%`,
                    transition: "width 180ms ease",
                  }}
                />
              </div>
              <span style={{ color: "var(--mobil-mute)", fontSize: 14 }}>{fileNote}</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {uploadState === "uploading" && (
                  <button
                    type="button"
                    onClick={handlePauseUpload}
                    style={{
                      height: 36,
                      padding: "0 12px",
                      borderRadius: 10,
                      border: "1px solid var(--mobil-line)",
                      background: "none",
                      fontSize: 14,
                      fontWeight: 500,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <Pause size={15} aria-hidden="true" />
                    Pausieren
                  </button>
                )}
                {(uploadState === "paused" || uploadState === "error") && (
                  <button
                    type="button"
                    disabled={offline}
                    onClick={() => void startOrResumeUpload(file, uploadId)}
                    style={{
                      height: 36,
                      padding: "0 12px",
                      borderRadius: 10,
                      border: "1px solid var(--mobil-btn)",
                      background: "var(--mobil-btn)",
                      color: "var(--mobil-btnfg)",
                      fontSize: 14,
                      fontWeight: 500,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <Play size={15} aria-hidden="true" />
                    Fortsetzen
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleAbortUpload()}
                  style={{
                    height: 36,
                    padding: "0 12px",
                    borderRadius: 10,
                    border: "1px solid var(--mobil-line)",
                    background: "none",
                    fontSize: 14,
                    fontWeight: 500,
                    color: "var(--mobil-mute)",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <X size={15} aria-hidden="true" />
                  {uploadState === "done" ? "Entfernen" : "Abbrechen"}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {kind === "link" && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            padding: "14px 0",
            borderTop: "1px solid var(--mobil-line)",
            borderBottom: "1px solid var(--mobil-line)",
          }}
        >
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 15, fontWeight: 600 }}>
            Link
            <input
              type="url"
              inputMode="url"
              value={sharedUrl}
              onChange={(e) => setSharedUrl(e.target.value)}
              placeholder="https://…"
              style={{
                boxSizing: "border-box",
                width: "100%",
                height: 46,
                border: "1px solid var(--mobil-line)",
                borderRadius: 12,
                background: "var(--mobil-bg)",
                padding: "0 14px",
                fontSize: 15,
                fontWeight: 400,
              }}
            />
          </label>
          {hasSharedMeta && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--mobil-soft)",
                fontSize: 14,
                color: "var(--mobil-mid)",
                display: "flex",
                flexDirection: "column",
                gap: 4,
              }}
            >
              {sharedTitle && <strong style={{ color: "var(--mobil-ink)" }}>{sharedTitle}</strong>}
              {sharedText && <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{sharedText}</span>}
            </div>
          )}
          <span style={{ color: "var(--mobil-mute)", fontSize: 13 }}>
            Fremder Inhalt wird nur als Material abgelegt und löst allein keine Aktion aus.
          </span>
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <label htmlFor="mobil-send-prompt" style={{ fontSize: 15, fontWeight: 600 }}>
            {noteLabel}
          </label>
          <button
            type="button"
            disabled={offline || transcribing}
            onClick={() => void handleToggleDictation()}
            style={{
              height: 36,
              padding: "0 12px",
              borderRadius: 18,
              border: recording ? "1px solid var(--mobil-red)" : "1px solid var(--mobil-line)",
              background: recording ? "var(--mobil-red)" : "none",
              color: recording ? "#ffffff" : "var(--mobil-ink)",
              fontSize: 13,
              fontWeight: 500,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {recording ? <Square size={14} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
            <span>{recording ? "Stopp" : transcribing ? "Erkenne …" : "Diktieren"}</span>
          </button>
        </div>
        <textarea
          id="mobil-send-prompt"
          rows={4}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={notePlaceholder}
          style={{
            boxSizing: "border-box",
            width: "100%",
            resize: "none",
            border: "1px solid var(--mobil-line)",
            borderRadius: 12,
            background: "var(--mobil-bg)",
            padding: "12px 14px",
            fontSize: 16,
            fontWeight: 400,
            lineHeight: 1.45,
          }}
        />
        {kind !== "prompt" && !prompt.trim() && (
          <span style={{ color: "var(--mobil-mute)", fontSize: 13 }}>
            Nur was du hier selbst schreibst oder diktierst, wird als Auftrag gesendet.
          </span>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Für wen?</h2>
        {targets
          .filter((t) => t.type === "eingang" || t.key === selectedTarget.key || t.key === lastKey)
          .map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={selectedTarget.key === t.key}
              onClick={() => chooseTarget(t)}
              className="archon-mobil-ziel"
            >
              <span style={{ flex: 1, textAlign: "left" }}>
                <span style={{ display: "block", fontWeight: 600 }}>{t.label}</span>
                {t.type === "eingang" ? <span style={{ display: "block", fontSize: 14, color: "var(--mobil-mute)" }}>Archon sucht den Passenden</span> : null}
              </span>
              {selectedTarget.key === t.key ? <Check size={20} aria-hidden="true" /> : t.key === lastKey ? <span style={{ fontSize: 13, color: "var(--mobil-mute)" }}>zuletzt</span> : null}
            </button>
          ))}
        <button type="button" aria-expanded={searchOpen} onClick={() => setSearchOpen(!searchOpen)} className="archon-mobil-ziel">
          <Search size={20} aria-hidden="true" />
          <span style={{ flex: 1, textAlign: "left" }}>Anderen Empfänger suchen</span>
        </button>
        {searchOpen ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name eingeben"
              aria-label="Empfänger suchen"
              style={{ height: 44, borderRadius: 12, border: "1px solid var(--mobil-line)", background: "none", padding: "0 12px", fontSize: 16 }}
            />
            {targets
              .filter((t) => t.type !== "eingang" && t.label.toLowerCase().includes(query.trim().toLowerCase()))
              .slice(0, 30)
              .map((t) => (
                <button key={t.key} type="button" onClick={() => chooseTarget(t)} className="archon-mobil-ziel">
                  <span style={{ flex: 1, textAlign: "left" }}>{t.label}</span>
                </button>
              ))}
          </div>
        ) : null}
      </div>

      <div className="archon-mobil-fest">
      {errorMsg && (
        <div
          role="alert"
          style={{
            padding: "12px 14px",
            borderRadius: 12,
            background: "var(--mobil-soft)",
            color: "var(--mobil-danger)",
            fontSize: 14,
            fontWeight: 500,
          }}
        >
          {errorMsg}
        </div>
      )}

      <button
        type="button"
        disabled={!canSubmit}
        onClick={() => void handleSend()}
        style={{
          flex: "none",
          height: 56,
          border: 0,
          borderRadius: 14,
          background: "var(--mobil-btn)",
          color: "var(--mobil-btnfg)",
          fontSize: 17,
          fontWeight: 600,
        }}
      >
        {sending
          ? "Sende …"
          : uploadState === "uploading"
            ? `Lädt hoch (${pct} %) …`
            : "Senden"}
      </button>
      </div>
    </main>
  );
}
