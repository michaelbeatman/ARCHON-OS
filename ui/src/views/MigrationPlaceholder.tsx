interface MigrationPlaceholderProps {
  title: string;
  subtitle: string;
}

/**
 * Platzhalter fuer noch nicht migrierte Views.
 * Zeigt ausschliesslich Titel, Untertitel und den Migrationshinweis —
 * keine Beispieldaten, keine Attrappen von Business-Oberflaechen.
 */
export function MigrationPlaceholder({ title, subtitle }: MigrationPlaceholderProps) {
  return (
    <div
      style={{
        minHeight: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "40px 24px",
      }}
    >
      <div
        style={{
          maxWidth: 420,
          width: "100%",
          textAlign: "center",
          padding: "28px 24px",
          borderRadius: "var(--radius-xl)",
          border: "1px dashed var(--border-strong)",
          background: "var(--surface-card)",
        }}
      >
        <div
          style={{
            fontSize: 18,
            fontWeight: 600,
            lineHeight: 1.2,
            color: "var(--text-primary)",
          }}
        >
          {title}
        </div>
        <div
          style={{
            marginTop: 4,
            fontSize: 12,
            lineHeight: 1.3,
            color: "var(--text-muted)",
          }}
        >
          {subtitle}
        </div>
        <div
          style={{
            marginTop: 14,
            display: "inline-block",
            padding: "4px 10px",
            borderRadius: "var(--radius-lg)",
            border: "1px solid var(--border)",
            background: "var(--surface-muted)",
            fontFamily: "var(--font-mono font-sans!)",
            fontSize: "var(--fs-xs)",
            letterSpacing: "0.04em",
            textTransform: "uppercase",
            color: "var(--text-muted)",
          }}
        >
          Noch nicht migriert
        </div>
      </div>
    </div>
  );
}
