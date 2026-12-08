import React from "react";

interface ErrorBoundaryProps {
  resetKey?: string;
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error): void {
    const msg = error?.message || String(error);
    const isChunkMismatch =
      /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError/i.test(msg);
    if (isChunkMismatch) {
      try {
        const key = "archon_chunk_reload_once";
        const last = Number(sessionStorage.getItem(key) || "0");
        if (Date.now() - last > 15_000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      } catch {
        /* ignore */
      }
    }
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <div
          role="alert"
          style={{
            margin: 24,
            padding: 20,
            borderRadius: 12,
            border: "1px solid rgba(239, 68, 68, 0.35)",
            background: "rgba(239, 68, 68, 0.08)",
            color: "var(--foreground, #0f172a)",
            fontFamily: "system-ui, sans-serif",
            maxWidth: 640,
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 6 }}>
            Ansicht konnte nicht gerendert werden
          </div>
          <div
            style={{
              fontSize: 12,
              fontFamily: "monospace",
              opacity: 0.85,
              marginBottom: 14,
              wordBreak: "break-word",
            }}
          >
            {this.state.error.message || String(this.state.error)}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              style={{
                padding: "6px 12px",
                borderRadius: 8,
                border: "1px solid var(--border, #cbd5e1)",
                background: "var(--card, #ffffff)",
                color: "var(--foreground, #0f172a)",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Erneut versuchen
            </button>
            <a
              href="/"
              style={{
                padding: "6px 12px",
                borderRadius: 8,
                border: "1px solid var(--border, #cbd5e1)",
                background: "transparent",
                color: "var(--foreground, #0f172a)",
                fontSize: 12,
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              Klassisches UI öffnen
            </a>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
