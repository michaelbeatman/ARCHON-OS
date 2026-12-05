/**
 * MasterChatCore — ersetzt die frozen Master-Chat-Hülle durch das neue
 * ChatCore-Modul (Kopf mit Profil- UND Sessions-Pulldown, Chat-Blasen,
 * Kontext-Zone, Eingabeleiste, Fußzeile).
 *
 * Daten: /api/hermes/profiles (Profil-Pulldown), /api/chat/sessions
 * (Sessions-Pulldown), /api/chat/context-status (Kontext-Zone),
 * POST /api/chat/compact-session (Komprimierung). Senden folgt, sobald der
 * Chat-Engine-Endpunkt angebunden ist (Wrapper übergibt onSend noch nicht).
 *
 * Ehrlichkeit: context-status antwortet mit auth-Fehlern — ChatCore zeigt den
 * Fehlertext unverfälscht. Frozen-Altern (`#view-master-chat` inkl. rechter
 * Sessions-Balken) werden verdeckt, nicht gelöscht.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChatCore, type ChatContext, type ChatMessage, type ChatProfile, type ChatSession } from "./ChatCore";
import { getChatProfiles } from "./chatProfiles";

type Ctx = {
  percent?: number;
  usage_pct?: number;
  used_tokens?: number;
  max_tokens?: number;
  message_count?: number;
  error?: string;
};

async function hole<T>(url: string, ms = 9000): Promise<{ status: number; data: T | null }> {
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

/** Profil-Cache lebt jetzt in chatProfiles.ts (geteilt mit AgentChatCore). */

export function MasterChatCore({ viewId }: { viewId: string }) {
  const [ziel, setZiel] = useState<HTMLElement | null>(null);
  const [profile, setProfile] = useState<ChatProfile[]>([]);
  const [profilAktiv, setProfilAktiv] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [sessionAktiv, setSessionAktiv] = useState<string | null>(null);
  const [ctx, setCtx] = useState<ChatContext | null>({ error: "Kontext wird geladen …" });
  const [verlauf, setVerlauf] = useState<ChatMessage[] | null>(null);
  const [streamt, setStreamt] = useState(false);

  // Verlauf laden, sobald eine Session aktiv ist.
  useEffect(() => {
    if (viewId !== "operations" || !sessionAktiv) {
      setVerlauf([]);
      return;
    }
    let alive = true;
    (async () => {
      const r = await hole<{ messages?: { role?: string; content?: string; text?: string; ts?: string }[] }>(
        `/api/chat/sessions/${encodeURIComponent(sessionAktiv)}/messages`,
      );
      if (!alive) return;
      const lst = (r.data?.messages || []).map((m, i) => ({
        id: i,
        role: (m.role === "user" ? "user" : m.role === "assistant" ? "agent" : "system") as ChatMessage["role"],
        text: m.content || m.text || "",
        ts: m.ts,
      }));
      setVerlauf(lst.filter((m) => m.text));
    })();
    return () => {
      alive = false;
    };
  }, [viewId, sessionAktiv]);

  // Senden: POST /api/chat/stream (SSE) — delta-Events in die Agenten-Blase,
  // done liefert die (ggf. neue) session_id.
  const senden = async (text: string) => {
    if (!text.trim() || streamt) return;
    const agentId = profilAktiv || "default";
    const nutzer: ChatMessage = { role: "user", text };
    const agent: ChatMessage = { role: "agent", text: "" };
    setVerlauf((alt) => [...(alt || []), nutzer, agent]);
    setStreamt(true);
    try {
      const r = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ agent_id: agentId, message: text, session_id: sessionAktiv || undefined, mode: "direct" }),
      });
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let puffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        puffer += dec.decode(value, { stream: true });
        const frames = puffer.split("\n\n");
        puffer = frames.pop() || "";
        for (const frame of frames) {
          const zeile = frame.split("\n").find((l) => l.startsWith("data: "));
          if (!zeile) continue;
          let ev: { type?: string; delta?: string; session_id?: string; error?: string };
          try { ev = JSON.parse(zeile.slice(6)); } catch { continue; }
          if (ev.type === "delta" && ev.delta) {
            setVerlauf((alt) => {
              const kopie = [...(alt || [])];
              kopie[kopie.length - 1] = { ...agent, text: (kopie[kopie.length - 1]?.text || "") + ev.delta };
              return kopie;
            });
          } else if (ev.type === "error") {
            setVerlauf((alt) => [...(alt || []).slice(0, -1), { role: "system", text: `Fehler: ${ev.error}` }]);
          } else if (ev.type === "done" && ev.session_id) {
            setSessionAktiv(ev.session_id);
            const se = await hole<{ sessions?: { id?: string; session_id?: string; title?: string }[] }>("/api/chat/sessions");
            const sl = (se.data?.sessions || []).map((s) => ({ id: s.id || s.session_id || "", title: s.title }));
            setSessions(sl);
          }
        }
      }
    } catch (e) {
      setVerlauf((alt) => [...(alt || []).slice(0, -1), { role: "system", text: `Senden fehlgeschlagen: ${e instanceof Error ? e.message : "?"}` }]);
    } finally {
      setStreamt(false);
    }
  };

  // Ziel-Container: existiert erst im Chat-Substate (nach Tab-Klick + Lazy-Chunk).
  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    const find = () => {
      const pane = document.getElementById("ops-view-chat");
      const frozen = document.getElementById("view-master-chat");
      if (!pane || !frozen) return false;
      if (!alive) return true;
      frozen.style.display = "none"; // Frozen-Hülle (inkl. rechter Sessions-Balken) verdecken
      if (!pane.hasAttribute("data-mcc-ready")) {
        pane.setAttribute("data-mcc-ready", "1");
        setZiel(pane);
      }
      return true;
    };
    if (find()) return;
    const iv = window.setInterval(find, 400);
    const to = window.setTimeout(() => window.clearInterval(iv), 30000);
    return () => {
      alive = false;
      window.clearInterval(iv);
      window.clearTimeout(to);
    };
  }, [viewId]);

  // Profile: EINMALIG laden (geteilter Modul-Cache in chatProfiles.ts) — die
  // Antwort ist groß (72 Profile mit vollem Prompt, bis ~25 s) und würde im
  // 20-s-Tick ständig die Verbindung blocken bzw. bei jedem Remount neu laufen.
  useEffect(() => {
    if (viewId !== "operations") return;
    const aliveRef = { alive: true };
    void getChatProfiles().then((pl) => {
      if (aliveRef.alive) setProfile(pl);
    });
    return () => {
      aliveRef.alive = false;
    };
  }, [viewId]);

  // Sessions + Kontext laden (20-s-Tick wie MasterChatData).
  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    const laden = async () => {
      const se = await hole<{ sessions?: { id?: string; session_id?: string; title?: string; updated_at?: string }[] }>("/api/chat/sessions");
      if (!alive) return;
      const sl = (se.data?.sessions || []).map((s) => ({ id: s.id || s.session_id || "", title: s.title, updated_at: s.updated_at }));
      setSessions(sl);
      setSessionAktiv((alt) => alt && sl.some((s) => s.id === alt) ? alt : sl[0]?.id ?? null);
      const sid = sl[0]?.id;
      if (!sid) {
        setCtx({ error: "Keine aktive Sitzung" });
        return;
      }
      const c = await hole<Ctx>(`/api/chat/context-status?session_id=${encodeURIComponent(sid)}`);
      if (!alive) return;
      const d = c.data;
      if (!d) {
        setCtx({ error: `Kontext nicht verfügbar (HTTP ${c.status})` });
        return;
      }
      setCtx({
        percent: d.percent ?? d.usage_pct ?? (d.used_tokens != null && d.max_tokens ? Math.round((d.used_tokens / d.max_tokens) * 100) : null),
        usedTokens: d.used_tokens,
        maxTokens: d.max_tokens,
        messageCount: d.message_count,
        error: d.error ? `Kontext nicht verfügbar (${d.error})` : null,
      });
    };
    laden();
    const iv = window.setInterval(laden, 20000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [viewId]);

  if (!ziel) return null;
  const p = profile.find((x) => x.id === profilAktiv) ?? profile[0] ?? null;
  return createPortal(
    <ChatCore
      profile={p}
      profiles={profile}
      sessions={sessions}
      activeSessionId={sessionAktiv}
      messages={verlauf}
      context={ctx}
      onSend={senden}
      onSelectProfile={(id) => setProfilAktiv(id)}
      onSelectSession={(id) => setSessionAktiv(id)}
      onNewSession={() => { setSessionAktiv(null); setVerlauf([]); }}
      onCompactContext={async () => {
        const r = await fetch("/api/chat/compact-session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({}) });
        if (!r.ok) console.warn("[MasterChatCore] Komprimierung fehlgeschlagen:", r.status);
      }}
    />,
    ziel,
  );
}
