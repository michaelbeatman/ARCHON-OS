/**
 * EntityListView — generische Listenansicht im Stil der klassischen UI.
 * Wird von CRM, Artikel, Vorgänge, Rechnungswesen und Plugins genutzt.
 *
 * Klassische Referenzwerte: Kopfzeile 9,5px Mono uppercase #94a3b8 auf #f8fafc,
 * Zeilen 32px, Trennlinien #e2e8f0, Text 12px #0f172a.
 * Keine erfundenen Daten: Ladezustand, Fehlerzustand und Leerzustand sind echt.
 */
import { useEffect, useMemo, useState } from "react";

export interface EntityColumn {
  key: string;
  label: string;
  width?: number;
}

export interface EntityListViewProps {
  endpoint: string;
  columns: EntityColumn[];
  /** Pfad im Antwort-JSON, unter dem das Array liegt (leer = Wurzel). */
  arrayKey?: string;
  emptyText?: string;
}

type Row = Record<string, unknown>;

function renderCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") {
    const o = value as Record<string, unknown>;
    const cand = o.name ?? o.title ?? o.label ?? o.id;
    return cand ? String(cand) : "—";
  }
  if (typeof value === "boolean") return value ? "ja" : "nein";
  return String(value);
}

export function EntityListView({ endpoint, columns, arrayKey, emptyText }: EntityListViewProps) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    setRows(null);
    setError(null);
    (async () => {
      try {
        const res = await fetch(endpoint);
        if (!res.ok) {
          if (alive) setError(res.status === 401 ? "Login erforderlich" : `Fehler ${res.status}`);
          return;
        }
        const data = await res.json();
        let arr: Row[] = [];
        if (Array.isArray(data)) arr = data as Row[];
        else if (arrayKey && Array.isArray((data as Record<string, unknown>)[arrayKey])) {
          arr = (data as Record<string, unknown>)[arrayKey] as Row[];
        } else if (Array.isArray((data as Record<string, unknown>).items)) {
          arr = (data as Record<string, unknown>).items as Row[];
        } else if (Array.isArray((data as Record<string, unknown>).results)) {
          arr = (data as Record<string, unknown>).results as Row[];
        }
        if (alive) setRows(arr);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Netzwerkfehler");
      }
    })();
    return () => {
      alive = false;
    };
  }, [endpoint, arrayKey]);

  const shown = useMemo(() => {
    if (!rows) return null;
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      columns.some((c) => renderCell(r[c.key]).toLowerCase().includes(q)),
    );
  }, [rows, query, columns]);

  return (
    <div style={{ padding: 10, height: "100%", minHeight: 0, display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: 10,
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "8px 10px", borderBottom: "1px solid #e2e8f0", display: "flex", alignItems: "center", gap: 10 }}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Suchen …"
            style={{
              flex: 1,
              maxWidth: 320,
              height: 28,
              padding: "0 8px",
              fontSize: 12,
              border: "1px solid #e2e8f0",
              borderRadius: 6,
              outline: "none",
              color: "#0f172a",
              background: "#fff",
            }}
          />
          <span style={{ fontSize: "var(--fs-xs)", fontFamily: "var(--font-mono font-sans!)", color: "#94a3b8" }}>
            {shown ? `${shown.length} Einträge` : "wird geladen …"}
          </span>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          {error ? (
            <div style={{ padding: 16, fontSize: 12, color: "#C15C53" }}>{error}</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c.key}
                      style={{
                        position: "sticky",
                        top: 0,
                        zIndex: 1,
                        background: "#f8fafc",
                        textAlign: "left",
                        padding: "6px 10px",
                        fontSize: "var(--fs-xs)",
                        fontFamily: "var(--font-mono font-sans!)",
                        fontWeight: 700,
                        letterSpacing: "0.475px",
                        textTransform: "uppercase",
                        color: "#94a3b8",
                        borderBottom: "1px solid #e2e8f0",
                        width: c.width,
                        whiteSpace: "nowrap",
                      }}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(shown ?? []).map((row, i) => (
                  <tr key={i} style={{ borderBottom: "1px solid #e2e8f0" }}>
                    {columns.map((c) => (
                      <td
                        key={c.key}
                        style={{
                          padding: "6px 10px",
                          fontSize: 12,
                          color: "#0f172a",
                          height: 32,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          maxWidth: 320,
                        }}
                      >
                        {renderCell(row[c.key])}
                      </td>
                    ))}
                  </tr>
                ))}
                {shown && shown.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length} style={{ padding: 20, fontSize: 12, color: "#94a3b8", textAlign: "center" }}>
                      {emptyText ?? "Keine Einträge"}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
