import { useState } from "react";
import { ChevronLeft, Fingerprint } from "lucide-react";
import { type ForYouGate } from "@/lib/api/forYou";
import { NICHT_ANGEGEBEN, type MobilWaitingItem } from "@/lib/mobil/aktionen";

interface FreigabeScreenProps {
  item: MobilWaitingItem;
  gate: ForYouGate | null;
  offline: boolean;
  busy: boolean;
  errorMsg: string | null;
  onBack: () => void;
  onApprove: () => void;
  onReject: (reason: string) => void;
  onAskQuestion: (text: string) => Promise<void>;
}

export function FreigabeScreen({
  item,
  gate,
  offline,
  busy,
  errorMsg,
  onBack,
  onApprove,
  onReject,
  onAskQuestion,
}: FreigabeScreenProps) {
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [questionOpen, setQuestionOpen] = useState(false);
  const [questionText, setQuestionText] = useState("");
  const [questionNote, setQuestionNote] = useState<string | null>(null);

  const facts: Array<{ k: string; v: string }> = [
    { k: "Wer", v: item.who || NICHT_ANGEGEBEN },
    { k: "Wofür", v: item.why || NICHT_ANGEGEBEN },
    { k: "Wo", v: item.where || NICHT_ANGEGEBEN },
    { k: "Kosten", v: item.cost || NICHT_ANGEGEBEN },
    { k: "Rückgängig", v: item.reversible || NICHT_ANGEGEBEN },
    { k: "Gefragt um", v: item.createdAt || NICHT_ANGEGEBEN },
  ];

  const exactFromGate = (() => {
    if (!gate?.gate_context?.upstream) return "";
    const scriptNode = gate.gate_context.upstream.kv_script;
    if (scriptNode && typeof scriptNode.content === "string" && scriptNode.content.trim()) {
      return scriptNode.content.trim();
    }
    const pkgNode = gate.gate_context.upstream.kv_package;
    if (pkgNode && typeof pkgNode.content === "string" && pkgNode.content.trim()) {
      return pkgNode.content.trim();
    }
    return "";
  })();

  const displayedExact =
    item.exactText !== NICHT_ANGEGEBEN ? item.exactText : exactFromGate || NICHT_ANGEGEBEN;

  const submitQuestion = async () => {
    if (!questionText.trim()) return;
    setQuestionNote(null);
    try {
      await onAskQuestion(questionText);
      setQuestionText("");
      setQuestionOpen(false);
      setQuestionNote("Rückfrage wurde am Vorgang hinterlegt.");
    } catch (err) {
      setQuestionNote(err instanceof Error ? err.message : "Rückfrage fehlgeschlagen.");
    }
  };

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
        <span style={{ paddingRight: 12, color: "var(--mobil-mute)", fontSize: 14 }}>{item.metaLabel}</span>
      </div>

      <main
        className="archon-mobil-scroll"
        style={{ padding: "8px 20px 24px", display: "flex", flexDirection: "column", gap: 22 }}
      >
        <h1
          style={{
            margin: 0,
            fontSize: 28,
            lineHeight: 1.2,
            fontWeight: 700,
            letterSpacing: "-0.02em",
            textWrap: "balance",
          }}
        >
          {item.title}
        </h1>

        <p style={{ margin: 0, fontSize: 17, color: "var(--mobil-mid)" }}>{item.why}</p>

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

        {questionNote && (
          <div
            role="status"
            style={{
              padding: "12px 14px",
              borderRadius: 12,
              background: "var(--mobil-soft)",
              color: "var(--mobil-ok)",
              fontSize: 14,
              fontWeight: 500,
            }}
          >
            {questionNote}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{item.exactLabel}</h2>
          <div
            style={{
              background: "var(--mobil-soft)",
              borderRadius: 12,
              padding: "14px 16px",
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
              fontSize: 15,
              fontVariantLigatures: "none",
              fontFamily: item.exactIsCode ? "var(--font-mono)" : "inherit",
            }}
          >
            {displayedExact}
          </div>
        </div>

        <dl style={{ margin: 0, borderTop: "1px solid var(--mobil-line)" }}>
          {facts.map((f) => (
            <div
              key={f.k}
              style={{
                display: "grid",
                gridTemplateColumns: "112px minmax(0, 1fr)",
                gap: 12,
                padding: "12px 0",
                borderBottom: "1px solid var(--mobil-line)",
                fontSize: 15,
              }}
            >
              <dt style={{ color: "var(--mobil-mute)" }}>{f.k}</dt>
              <dd style={{ margin: 0, fontWeight: 500, overflowWrap: "anywhere" }}>{f.v}</dd>
            </div>
          ))}
        </dl>

        {rejectOpen && (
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
            <label style={{ fontSize: 14, fontWeight: 600 }}>
              Grund der Ablehnung (optional, bei Anträgen empfohlen)
            </label>
            <textarea
              rows={2}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Zum Beispiel: Zu teuer oder nicht benötigt"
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
                onClick={() => onReject(rejectReason || "Über Mobil-App abgelehnt")}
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
                Jetzt ablehnen
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRejectOpen(false)}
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

        {questionOpen && (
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
            <label style={{ fontSize: 14, fontWeight: 600 }}>Rückfrage an den Vorgang</label>
            <textarea
              rows={3}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Was möchtest du wissen?"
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
                disabled={offline || busy || !questionText.trim()}
                onClick={() => void submitQuestion()}
                style={{
                  height: 48,
                  borderRadius: 12,
                  border: 0,
                  background: "var(--mobil-btn)",
                  color: "var(--mobil-btnfg)",
                  fontSize: 15,
                  fontWeight: 600,
                }}
              >
                Senden
              </button>
              <button
                type="button"
                onClick={() => setQuestionOpen(false)}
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
          disabled={offline || busy}
          onClick={onApprove}
          style={{
            height: 56,
            border: 0,
            borderRadius: 14,
            background: "var(--mobil-btn)",
            color: "var(--mobil-btnfg)",
            fontSize: 17,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
          }}
        >
          {item.requiresPasskey && <Fingerprint size={22} aria-hidden="true" />}
          {busy ? "Wird geprüft …" : item.requiresPasskey ? "Mit Passkey freigeben" : "Freigeben"}
        </button>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <button
            type="button"
            disabled={offline || busy}
            onClick={() => setRejectOpen((v) => !v)}
            style={{
              height: 48,
              border: "1px solid var(--mobil-line)",
              borderRadius: 14,
              background: "none",
              fontSize: 16,
              fontWeight: 500,
            }}
          >
            Ablehnen
          </button>
          <button
            type="button"
            disabled={offline || busy}
            onClick={() => setQuestionOpen((v) => !v)}
            style={{
              height: 48,
              border: "1px solid var(--mobil-line)",
              borderRadius: 14,
              background: "none",
              fontSize: 16,
              fontWeight: 500,
            }}
          >
            Rückfragen
          </button>
        </div>
      </div>
    </>
  );
}
