import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { clipUrl, type ForYouGate, type UploadMeta } from "@/lib/api/forYou";
import { NICHT_ANGEGEBEN, type MobilWaitingItem } from "@/lib/mobil/aktionen";

interface VideoAbnahmeScreenProps {
  item: MobilWaitingItem;
  gate: ForYouGate | null;
  loadingGate: boolean;
  offline: boolean;
  busy: boolean;
  errorMsg: string | null;
  onBack: () => void;
  onApprove: (uploadMeta: UploadMeta | null) => void;
  onRequestChanges: (reason: string) => void;
}

export function VideoAbnahmeScreen({
  item,
  gate,
  loadingGate,
  offline,
  busy,
  errorMsg,
  onBack,
  onApprove,
  onRequestChanges,
}: VideoAbnahmeScreenProps) {
  const [uploadMeta, setUploadMeta] = useState<UploadMeta | null>(gate?.upload ?? null);
  const [changeOpen, setChangeOpen] = useState(false);
  const [changeNote, setChangeNote] = useState("");

  useEffect(() => {
    setUploadMeta((prev) => prev ?? gate?.upload ?? null);
  }, [gate]);

  const videoUrl = gate?.video ? clipUrl(item.taskId || item.id, gate.video) : "";
  const stepText =
    item.stepsTotal > 0 ? `Abnehmen · Haltepunkt ${item.step} von ${item.stepsTotal}` : "Abnehmen · Video";
  const hashtags = uploadMeta?.hashtags?.trim() || "";
  const ytEnabled = uploadMeta?.enabled ?? false;

  return (
    <>
      <div
        style={{
          flex: "none",
          height: 56,
          padding: "0 8px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <button
          type="button"
          onClick={onBack}
          aria-label="Zurück"
          style={{
            width: 48,
            height: 48,
            background: "none",
            border: 0,
            display: "grid",
            placeItems: "center",
          }}
        >
          <ChevronLeft size={24} aria-hidden="true" />
        </button>
        <span style={{ paddingRight: 12, color: "var(--mobil-mute)", fontSize: 14 }}>{stepText}</span>
      </div>

      <main
        className="archon-mobil-scroll"
        style={{ padding: "4px 20px 24px", display: "flex", flexDirection: "column", gap: 20 }}
      >
        {loadingGate ? (
          <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 15 }}>Lade Videodaten …</p>
        ) : videoUrl ? (
          <video
            key={videoUrl}
            src={videoUrl}
            controls
            playsInline
            preload="metadata"
            aria-label="Fertiges Video"
            style={{
              alignSelf: "center",
              width: 196,
              height: 348,
              borderRadius: 16,
              background: "#000000",
              objectFit: "cover",
            }}
          />
        ) : (
          <div
            style={{
              alignSelf: "center",
              width: "100%",
              padding: "24px 16px",
              borderRadius: 16,
              background: "var(--mobil-soft)",
              color: "var(--mobil-mid)",
              textAlign: "center",
              fontSize: 15,
            }}
          >
            Zu diesem Lauf gibt es noch kein fertiges Video.
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h1 style={{ margin: 0, fontSize: 22, lineHeight: 1.25, fontWeight: 700 }}>
            {uploadMeta?.title || item.title}
          </h1>
          <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 15 }}>
            {hashtags || item.why || NICHT_ANGEGEBEN}
          </p>
        </div>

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

        {uploadMeta && (
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              minHeight: 48,
              padding: "14px 0",
              borderTop: "1px solid var(--mobil-line)",
              borderBottom: "1px solid var(--mobil-line)",
            }}
          >
            <input
              type="checkbox"
              checked={ytEnabled}
              disabled={offline || busy}
              onChange={(e) => setUploadMeta({ ...uploadMeta, enabled: e.target.checked })}
              style={{ width: 22, height: 22, accentColor: "var(--mobil-red)" }}
            />
            <span style={{ fontWeight: 500 }}>Danach zu YouTube hochladen</span>
          </label>
        )}

        <dl style={{ margin: 0, borderTop: "1px solid var(--mobil-line)" }}>
          {[
            { k: "Wer", v: item.who || NICHT_ANGEGEBEN },
            { k: "Wofür", v: item.why || NICHT_ANGEGEBEN },
            { k: "Wo", v: item.where || NICHT_ANGEGEBEN },
            { k: "Kosten", v: item.cost || NICHT_ANGEGEBEN },
            { k: "Rückgängig", v: item.reversible || NICHT_ANGEGEBEN },
          ].map((f) => (
            <div
              key={f.k}
              style={{
                display: "grid",
                gridTemplateColumns: "112px minmax(0, 1fr)",
                gap: 12,
                padding: "10px 0",
                borderBottom: "1px solid var(--mobil-line)",
                fontSize: 14,
              }}
            >
              <dt style={{ color: "var(--mobil-mute)" }}>{f.k}</dt>
              <dd style={{ margin: 0, fontWeight: 500 }}>{f.v}</dd>
            </div>
          ))}
        </dl>

        {changeOpen && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
              padding: 14,
              borderRadius: 12,
              background: "var(--mobil-soft)",
            }}
          >
            <label style={{ fontSize: 14, fontWeight: 600 }}>Änderungswunsch (beendet diesen Lauf)</label>
            <textarea
              rows={2}
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              placeholder="Was soll geändert werden?"
              style={{
                boxSizing: "border-box",
                width: "100%",
                borderRadius: 10,
                border: "1px solid var(--mobil-line)",
                background: "var(--mobil-bg)",
                padding: "10px 12px",
                fontSize: 15,
              }}
            />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
              <button
                type="button"
                disabled={offline || busy}
                onClick={() => onRequestChanges(changeNote || "Änderung gewünscht (Mobil-App)")}
                style={{
                  height: 48,
                  borderRadius: 12,
                  border: 0,
                  background: "var(--mobil-danger)",
                  color: "#ffffff",
                  fontSize: 15,
                  fontWeight: 600,
                }}
              >
                Lauf ablehnen
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setChangeOpen(false)}
                style={{
                  height: 48,
                  borderRadius: 12,
                  border: "1px solid var(--mobil-line)",
                  background: "none",
                  fontSize: 15,
                  fontWeight: 500,
                }}
              >
                Abbrechen
              </button>
            </div>
          </div>
        )}
      </main>

      <div
        style={{
          flex: "none",
          padding: "14px 20px 22px",
          borderTop: "1px solid var(--mobil-line)",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <button
          type="button"
          disabled={offline || busy || loadingGate}
          onClick={() => onApprove(uploadMeta)}
          style={{
            height: 56,
            border: 0,
            borderRadius: 14,
            background: "var(--mobil-btn)",
            color: "var(--mobil-btnfg)",
            fontSize: 17,
            fontWeight: 600,
          }}
        >
          {busy ? "Wird übernommen …" : "Video abnehmen"}
        </button>
        <button
          type="button"
          disabled={offline || busy}
          onClick={() => setChangeOpen((v) => !v)}
          style={{
            height: 48,
            border: "1px solid var(--mobil-line)",
            borderRadius: 14,
            background: "none",
            fontSize: 16,
            fontWeight: 500,
          }}
        >
          Änderung wünschen
        </button>
      </div>
    </>
  );
}
