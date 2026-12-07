// Live-Audit-Tabelle für die Log-Stream-Ansicht.
// Die klassische UI füllt #audit-log-table-body per loadAuditLogEntries()
// aus static/index.html (Z. 8687). Hier wird dieselbe Quelle
// (/api/operations/governance/audit-log) mit demselben Zeilenmarkup
// gerendert — als echte React-Komponente per Portal in das bestehende tbody.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface Entry {
  id: number | string;
  timestamp?: string;
  category?: string;
  action?: string;
  event_type?: string;
  agent_id?: string;
  hash?: string;
  current_hash?: string;
  payload_json?: string;
  payload?: unknown;
  provider?: string;
  model?: string;
  target_host?: string;
  target_endpoint?: string;
}

const CAT_COLORS: Record<string, string> = {
  llm_dispatch: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/20",
  security: "bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20",
  config: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20",
  api_keys: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20",
  agents: "bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20",
  finance: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20",
  email: "bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20",
  kanban: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20",
  system: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20",
  operations: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/20",
  recovery: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20",
};

const API = "/api/operations/governance/audit-log?limit=100";

export function AuditLogTable({ viewId }: { viewId: string }) {
  const [tbody, setTbody] = useState<HTMLElement | null>(null);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (viewId !== "log-stream") return;
    let alive = true;
    const find = () => {
      const el = document.getElementById("audit-log-table-body");
      if (el && alive) {
        setTbody(el);
        return true;
      }
      return false;
    };
    if (find()) return () => { alive = false; };
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 250);
    window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [viewId]);

  useEffect(() => {
    if (!tbody) return;
    let alive = true;
    let ctl = new AbortController();
    const load = async () => {
      ctl.abort();
      ctl = new AbortController();
      try {
        const res = await fetch(API, { headers: { Accept: "application/json" }, signal: ctl.signal });
        if (!res.ok) {
          if (alive) setError(res.status === 401 ? "Login erforderlich" : `Fehler ${res.status}`);
          return;
        }
        const data = await res.json();
        if (alive) {
          // Capture-Gerüst einmalig entfernen — nie die eigenen Portal-Zeilen.
          [...tbody.children].forEach((child) => {
            if (!child.hasAttribute("data-archon-audit")) child.remove();
          });
          setEntries(Array.isArray(data.entries) ? data.entries : []);
          setError(null);
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (alive) setError(e instanceof Error ? e.message : "Netzwerkfehler");
      }
    };
    load();
    const iv = window.setInterval(load, 15000);
    return () => {
      alive = false;
      ctl.abort();
      window.clearInterval(iv);
    };
  }, [tbody]);

  if (viewId !== "log-stream" || !tbody) return null;

  if (error) {
    return createPortal(
      <tr>
        <td colSpan={6} className="py-6 text-center text-[var(--muted-foreground)] italic font-mono">
          {error}
        </td>
      </tr>,
      tbody,
    );
  }

  if (!entries) {
    return createPortal(
      <tr data-archon-audit="1">
        <td colSpan={6} className="py-6 text-center text-[var(--muted-foreground)] italic font-mono">
          Lade neueste Audit-Einträge...
        </td>
      </tr>,
      tbody,
    );
  }

  if (!entries.length) {
    return createPortal(
      <tr>
        <td colSpan={6} className="py-8 text-center text-[var(--muted-foreground)] italic font-mono">
          Keine passenden Audit-Transaktionen gefunden.
        </td>
      </tr>,
      tbody,
    );
  }

  return createPortal(
    <>
      {entries.map((e) => {
        const rawPayload =
          typeof e.payload_json === "string" ? e.payload_json : JSON.stringify(e.payload ?? {});
        let payloadShort = rawPayload.length > 50 ? rawPayload.slice(0, 50) + "..." : rawPayload;
        if ((e.category || "").toLowerCase() === "llm_dispatch") {
          payloadShort = `${e.provider || "?"} / ${e.model || "?"} → ${e.target_host || "?"}${
            e.target_endpoint ? " (" + e.target_endpoint + ")" : ""
          }`;
        }
        const hash = e.hash || e.current_hash || "";
        const hashShort = hash ? hash.slice(0, 16) + "..." : "GENESIS";
        const cat = (e.category || "system").toLowerCase();
        return (
          <tr
            key={String(e.id)}
            data-archon-audit="1"
            className="hover:bg-[var(--secondary)]/80 transition border-b border-[var(--border)] cursor-pointer group"
            title="Klicken für vollständigen GoBD-Revisionsnachweis"
          >
            <td className="py-2.5 px-3 font-bold text-[var(--foreground)] group-hover:text-sky-500 transition">
              #{e.id}
            </td>
            <td className="py-2.5 px-3 text-[11px] text-[var(--muted-foreground)] whitespace-nowrap">
              {e.timestamp ? e.timestamp.replace("T", " ").substring(0, 19) : ""}
            </td>
            <td className="py-2.5 px-3">
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${CAT_COLORS[cat] || CAT_COLORS.system}`}>
                {e.category || "system"}
              </span>
            </td>
            <td className="py-2.5 px-3 font-bold text-sky-600 dark:text-sky-400">{e.agent_id || "system"}</td>
            <td className="py-2.5 px-3 text-[var(--foreground)]">
              <span className="px-1.5 py-0.5 rounded bg-[var(--secondary)] font-bold text-[10px]">
                {e.action || e.event_type || ""}
              </span>
              <div className="text-[10.5px] text-[var(--muted-foreground)] truncate max-w-[26rem]">
                {payloadShort}
              </div>
            </td>
            <td className="py-2.5 px-3 text-[10.5px] font-mono text-[var(--muted-foreground)]">{hashShort}</td>
          </tr>
        );
      })}
    </>,
    tbody,
  );
}
