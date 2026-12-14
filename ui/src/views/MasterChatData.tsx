/**
 * MasterChatData — Kontextanzeige, Komprimierung und Modellkosten im Master Chat.
 *
 * Quellen:
 *   GET  /api/chat/sessions                                  → { sessions: [...] }
 *   GET  /api/chat/context-status?session_id=<id>             → Kontextauslastung
 *   POST /api/chat/compact-session                            → Komprimierung anstoßen
 *   GET  /api/guardian/stats?timeframe=all                    → Kosten/Tokens
 *
 * Ehrlichkeit: /api/chat/context-status antwortet im laufenden Container mit
 * {"error":"auth_unavailable"} — dann steht das im Panel, statt einen
 * erfundenen Füllstand zu zeichnen.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Ctx = {
  used_tokens?: number;
  max_tokens?: number;
  used?: number;
  limit?: number;
  percent?: number;
  usage_pct?: number;
  message_count?: number;
  compacted?: boolean;
  error?: string;
  detail?: string;
};

async function hole<T>(url: string, ms = 8000): Promise<{ status: number; data: T | null }> {
  const ctl = new AbortController();
  const to = window.setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/json" } });
    if (!r.ok) return { status: r.status, data: null };
    return { status: r.status, data: (await r.json()) as T };
  } catch {
    return { status: 0, data: null };
  } finally {
    window.clearTimeout(to);
  }
}

export function MasterChatData({ viewId }: { viewId: string }) {
  const [label, setLabel] = useState<HTMLElement | null>(null);
  const [meter, setMeter] = useState<HTMLElement | null>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const [cost, setCost] = useState<HTMLElement | null>(null);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [kosten, setKosten] = useState<number | null>(null);
  const [tokens, setTokens] = useState<number | null>(null);
  const [meldung, setMeldung] = useState<string | null>(null);
  const [sessId, setSessId] = useState<string | null>(null);

  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    const find = () => {
      const l = document.getElementById("master-chat-context-label");
      const m = document.getElementById("master-chat-context-meter");
      const pa = document.getElementById("master-chat-context-panel");
      const c = document.getElementById("master-chat-model-cost");
      if (!alive) return false;
      if (l) setLabel(l);
      if (m) setMeter(m);
      if (pa) setPanel(pa);
      if (c) setCost(c);
      return !!l;
    };
    if (!find()) {
      const iv = window.setInterval(() => { if (find()) window.clearInterval(iv); }, 250);
      window.setTimeout(() => window.clearInterval(iv), 8000);
    }
    return () => { alive = false; };
  }, [viewId]);

  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    const laden = async () => {
      const [sitzungen, stats] = await Promise.all([
        hole<{ sessions?: { id?: string; session_id?: string }[] }>("/api/chat/sessions"),
        hole<{ grand_total_cost?: number; grand_total_tokens?: number }>("/api/guardian/stats?timeframe=all", 12000),
      ]);
      if (!alive) return;
      setKosten(typeof stats.data?.grand_total_cost === "number" ? stats.data.grand_total_cost : null);
      setTokens(typeof stats.data?.grand_total_tokens === "number" ? stats.data.grand_total_tokens : null);

      const erste = (sitzungen.data?.sessions || [])[0];
      const sid = erste?.id || erste?.session_id;
      setSessId(sid ?? null);
      if (!sid) {
        setCtx({ error: "keine_sitzung" });
        return;
      }
      const c = await hole<Ctx>(`/api/chat/context-status?session_id=${encodeURIComponent(sid)}`);
      if (!alive) return;
      setCtx(c.data ?? { error: `HTTP ${c.status}` });
    };
    laden();
    const iv = window.setInterval(laden, 20000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [viewId]);

  if (viewId !== "operations") return null;

  const prozent =
    ctx?.percent ?? ctx?.usage_pct ??
    (ctx && ctx.used_tokens != null && ctx.max_tokens ? Math.round((ctx.used_tokens / ctx.max_tokens) * 100) : null);
  const ctxText = ctx?.error === "keine_sitzung"
    ? "Keine aktive Sitzung"
    : ctx?.error
      ? `Kontext nicht verfügbar (${ctx.error})`
      : ctx
        ? `Kontext ${prozent ?? "?"} %${ctx.message_count != null ? ` · ${ctx.message_count} Nachrichten` : ""}`
        : "Kontext wird geladen …";

  return (
    <>
      {label && createPortal(<span>{ctxText}</span>, label)}
      {meter &&
        createPortal(
          <div
            title={ctxText}
            style={{
              width: "100%",
              height: 6,
              borderRadius: 999,
              background: "var(--border)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${Math.min(100, Math.max(0, prozent ?? 0))}%`,
                height: "100%",
                background: prozent != null && prozent > 80 ? "#dc2626" : "var(--accent)",
                transition: "width .3s",
              }}
            />
          </div>,
          meter,
        )}
      {panel &&
        createPortal(
          <div style={{ fontSize: 11, color: "var(--muted-foreground)" }}>
            <div>{ctxText}</div>
            {ctx?.used_tokens != null && (
              <div>
                {(ctx.used_tokens || 0).toLocaleString("de-DE")} von {(ctx.max_tokens || 0).toLocaleString("de-DE")} Tokens
              </div>
            )}
            <div>
              Gesamtkosten: {kosten === null ? "nicht verfügbar" : `${kosten.toFixed(4)} €`}
              {tokens != null ? ` · ${tokens.toLocaleString("de-DE")} Tokens` : ""}
            </div>
            {meldung && <div style={{ marginTop: 4 }}>{meldung}</div>}
          </div>,
          panel,
        )}
      {cost &&
        createPortal(
          <span>{kosten === null ? "Kosten: –" : `${kosten.toFixed(4)} €`}</span>,
          cost,
        )}
      {panel &&
        createPortal(
          <button
            type="button"
            onClick={async () => {
              // Paket 4a: Backend verlangt {session_id} (Pflicht) — leerer Body = 422.
              if (!sessId) {
                setMeldung("Komprimierung nicht möglich: keine aktive Sitzung.");
                return;
              }
              setMeldung("Komprimiere …");
              const r = await fetch("/api/chat/compact-session", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ session_id: sessId }),
              });
              setMeldung(r.ok ? `Komprimierung angestoßen (${r.status})` : `Komprimierung fehlgeschlagen (${r.status})`);
            }}
            style={{
              marginTop: 6,
              padding: "3px 9px",
              borderRadius: 6,
              border: "1px solid var(--border)",
              background: "transparent",
              color: "inherit",
              fontSize: 11,
              cursor: "pointer",
            }}
          >
            Kontext komprimieren
          </button>,
          panel,
        )}
    </>
  );
}
