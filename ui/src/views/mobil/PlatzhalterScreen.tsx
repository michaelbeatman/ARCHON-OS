import { Mic, Plus } from "lucide-react";

interface PlatzhalterScreenProps {
  kind: "jarvis" | "senden";
  onBackToJetzt: () => void;
}

export function PlatzhalterScreen({ kind, onBackToJetzt }: PlatzhalterScreenProps) {
  const isJarvis = kind === "jarvis";
  const Icon = isJarvis ? Mic : Plus;

  return (
    <main
      className="archon-mobil-scroll"
      style={{
        padding: "48px 20px 24px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 20,
      }}
    >
      <div
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          background: "var(--mobil-soft)",
          display: "grid",
          placeItems: "center",
          color: "var(--mobil-ink)",
        }}
      >
        <Icon size={28} aria-hidden="true" />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.15, fontWeight: 700, letterSpacing: "-0.02em" }}>
          {isJarvis ? "Jarvis" : "An Archon senden"}
        </h1>
        <p style={{ margin: 0, fontSize: 17, color: "var(--mobil-mid)" }}>
          Kommt mit dem nächsten Paket
        </p>
        <p style={{ margin: 0, fontSize: 15, color: "var(--mobil-mute)" }}>
          {isJarvis
            ? "Sprachfragen und schnelle Aufträge über die Mobil-Aktionen folgen in Paket 5."
            : "Teilen von Fotos, Videos, Links und Prompts direkt vom Handy folgt in Paket 4."}
        </p>
      </div>
      <button
        type="button"
        onClick={onBackToJetzt}
        style={{
          alignSelf: "flex-start",
          height: 48,
          padding: "0 20px",
          borderRadius: 14,
          border: "1px solid var(--mobil-line)",
          background: "none",
          fontSize: 15,
          fontWeight: 500,
        }}
      >
        Zurück zu Jetzt
      </button>
    </main>
  );
}
