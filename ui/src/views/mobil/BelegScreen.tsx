import { CheckCircle2, XCircle } from "lucide-react";
import type { MobilDecisionReceipt } from "@/lib/mobil/aktionen";

interface BelegScreenProps {
  receipt: MobilDecisionReceipt;
  remainingCount: number;
  onDone: () => void;
}

export function BelegScreen({ receipt, remainingCount, onDone }: BelegScreenProps) {
  const isOk = receipt.outcome === "approved" || receipt.outcome === "sent";
  const isSent = receipt.outcome === "sent";

  return (
    <>
      <main
        className="archon-mobil-scroll"
        style={{ padding: "96px 20px 24px", display: "flex", flexDirection: "column", gap: 22 }}
      >
        {isOk ? (
          <CheckCircle2 size={56} color="var(--mobil-ok)" aria-hidden="true" />
        ) : (
          <XCircle size={56} color="var(--mobil-mute)" aria-hidden="true" />
        )}
        <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.15, fontWeight: 700, letterSpacing: "-0.02em" }}>
          {receipt.title}
        </h1>
        <p style={{ margin: 0, fontSize: 17, color: "var(--mobil-mid)" }}>{receipt.detail}</p>
        <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 15 }}>
          {receipt.footnote || "Der Beleg steht im Prüfprotokoll von Archon."}
        </p>
      </main>
      <div style={{ flex: "none", padding: "14px 20px 22px" }}>
        <button
          type="button"
          onClick={onDone}
          style={{
            width: "100%",
            height: 56,
            border: 0,
            borderRadius: 14,
            background: "var(--mobil-btn)",
            color: "var(--mobil-btnfg)",
            fontSize: 17,
            fontWeight: 600,
          }}
        >
          {!isSent && remainingCount > 0 ? "Weiter zum Nächsten" : "Fertig"}
        </button>
      </div>
    </>
  );
}
