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
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChatCore, type ChatContext, type ChatMessage, type ChatProfile, type ChatSession } from "./ChatCore";
import { getChatProfiles } from "./chatProfiles";

type Ctx = {
  percent?: number;
  fill_pct?: number;
  usage_pct?: number;
  used_tokens?: number;
  max_tokens?: number;
  max_context_tokens?: number;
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

/**
 * Provider-Ableitung aus der Modell-ID — dieselbe Logik, die das Backend beim
 * Senden anwendet (api_provider.infer_provider_from_model). Damit zeigt der
 * Footer den Provider zum GEWÄHLTEN Modell statt eines festen Werts.
 */
function inferProviderFromModel(model: string): string {
  const m = (model || "").toLowerCase();
  if (m.startsWith("auto/") || m.startsWith("strict-free") || m.startsWith("free-tier")) return "omniroute";
  // OmniRoute-IDs sind provider-präfixiert: openrouter/…, gemini/…, nvidia/…
  if (m.includes("/")) return m.split("/")[0] || "omniroute";
  return "omniroute";
}

/** Preis-Eintrag auch bei OmniRoute-Präfixen finden; Sentinel-Werte verwerfen. */
function lookupPrice(map: Record<string, { prompt_1m?: number; completion_1m?: number }>, model: string) {
  if (!model) return undefined;
  const found = map[model] ?? (() => {
    const bare = model.replace(/^[^/]+\//, "");
    return Object.entries(map).find(([k]) => k === bare || k.endsWith("/" + bare))?.[1];
  })();
  if (!found) return undefined;
  const clean = (v?: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1000 ? v : undefined);
  return { prompt_1m: clean(found.prompt_1m), completion_1m: clean(found.completion_1m) };
}

/** Profil-Cache lebt jetzt in chatProfiles.ts (geteilt mit AgentChatCore). */

// Modulweiter Kurzzeit-Cache verhindert Refetch-Stürme (inkl. 429) bei domEpoch-Remounts.
const _MCC_TTL_MS = 30_000;
let _cachedProviders: { ts: number; data: string[] } | null = null;
let _cachedPrices: { ts: number; data: Record<string, { prompt_1m?: number; completion_1m?: number }> } | null = null;
let _cachedModels: { ts: number; data: string[] } | null = null;
let _cachedQuarantine: { ts: number; data: Record<string, boolean> } | null = null;

export function MasterChatCore({ viewId }: { viewId: string }) {
  const [ziel, setZiel] = useState<HTMLElement | null>(null);
  const [profile, setProfile] = useState<ChatProfile[]>([]);
  const [profilAktiv, setProfilAktiv] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [sessionAktiv, setSessionAktiv] = useState<string | null>(null);
  const [ctx, setCtx] = useState<ChatContext | null>({ error: "Kontext wird geladen …" });
  const [verlauf, setVerlauf] = useState<ChatMessage[] | null>(null);
  const [streamt, setStreamt] = useState(false);
  const [modus, setModus] = useState<"direct" | "mission">("direct");
  const [reasoning, setReasoning] = useState<string>("mittel");
  const [quarantine, setQuarantine] = useState<Record<string, boolean>>({});
  const [anhaenge, setAnhaenge] = useState<string[]>([]);
  const [preise, setPreise] = useState<{ input?: number; output?: number }>({});
  const [preisMap, setPreisMap] = useState<Record<string, { prompt_1m?: number; completion_1m?: number }>>({});
  const [modelle, setModelle] = useState<string[]>([]);
  const [providers, setProviders] = useState<string[]>([]);
  const [providerOverride, setProviderOverride] = useState<string | null>(null);
  const [modelOverride, setModelOverride] = useState<string | null>(null);
  const [soulOverride, setSoulOverride] = useState<string | null>(null);

  useEffect(() => {
    const onModelSelected = (ev: Event) => {
      const model = (ev as CustomEvent<{ model?: string }>).detail?.model || "";
      if (!model) return;
      setModelOverride(model);
      const eintrag = lookupPrice(preisMap, model);
      setPreise(eintrag ? { input: eintrag.prompt_1m, output: eintrag.completion_1m } : {});
      setVerlauf((alt) => [...(alt || []), { role: "system", text: `Modell gewählt: ${model}` }]);
    };
    window.addEventListener("archon:model-selected", onModelSelected);
    return () => window.removeEventListener("archon:model-selected", onModelSelected);
  }, [preisMap]);

  useEffect(() => {
    setSoulOverride(null);
    setModelOverride(null);
    setProviderOverride(null);
  }, [profilAktiv]);

  // Provider mit echten Keys/Connections (nur Namen, keine Secrets).
  useEffect(() => {
    if (viewId !== "operations") return;
    if (_cachedProviders && Date.now() - _cachedProviders.ts < _MCC_TTL_MS) {
      setProviders(_cachedProviders.data);
      return;
    }
    let alive = true;
    hole<{ providers?: string[] }>("/api/llm-providers/available", 9000).then((r) => {
      if (alive && r.data?.providers) {
        _cachedProviders = { ts: Date.now(), data: r.data.providers };
        setProviders(r.data.providers);
      }
    });
    return () => { alive = false; };
  }, [viewId]);

  // Modellliste + Preisliste aus der Preisliste (SSOT backend/llm_prices) —
  // wie im Original-Footer eine echte Auswahl statt einer Dummy-Option.
  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    if (_cachedPrices && Date.now() - _cachedPrices.ts < _MCC_TTL_MS) {
      setPreisMap(_cachedPrices.data);
    } else {
      hole<{ prices?: Record<string, { prompt_1m?: number; completion_1m?: number }> }>("/api/llm-providers/prices", 9000).then((r) => {
        if (alive && r.data?.prices) {
          _cachedPrices = { ts: Date.now(), data: r.data.prices };
          setPreisMap(r.data.prices);
        }
      });
    }
    if (_cachedModels && Date.now() - _cachedModels.ts < _MCC_TTL_MS) {
      setModelle(_cachedModels.data);
    } else {
      hole<{ models?: string[] }>("/api/llm-providers/models", 15000).then((r) => {
        if (alive && r.data?.models) {
          _cachedModels = { ts: Date.now(), data: r.data.models };
          setModelle(r.data.models);
        }
      });
    }
    return () => { alive = false; };
  }, [viewId]);

  // Nach Mutations den Server-Stand nachladen (SSOT), damit UI und Backend
  // nicht auseinanderlaufen (SOUL-Befund: Klicks kamen an, UI blieb auf FULL).
  const ladeProfileVonApi = async () => {
    const r = await hole<ChatProfile[]>("/api/hermes/profiles", 9000);
    if (r.data && Array.isArray(r.data)) setProfile(r.data);
  };

  // SOUL-/Modell-Wechsel in EINER Instanz aktualisiert alle Instanzen.
  useEffect(() => {
    const onChanged = () => { void ladeProfileVonApi(); };
    window.addEventListener("archon:profiles-changed", onChanged);
    return () => window.removeEventListener("archon:profiles-changed", onChanged);
  }, []);

  // Quarantäne-Status des Backends laden (dieselbe Quelle, die der Stream sperrt).
  useEffect(() => {
    if (viewId !== "operations") return;
    if (_cachedQuarantine && Date.now() - _cachedQuarantine.ts < _MCC_TTL_MS) {
      setQuarantine(_cachedQuarantine.data);
      return;
    }
    let alive = true;
    hole<{ quarantine?: Record<string, boolean> }>("/api/chat/quarantine").then((r) => {
      if (alive && r.data?.quarantine) {
        _cachedQuarantine = { ts: Date.now(), data: r.data.quarantine };
        setQuarantine(r.data.quarantine);
      }
    });
    return () => { alive = false; };
  }, [viewId]);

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
    const anhangZeilen = anhaenge.map((pfad) => `[Datei angehängt: ${pfad}]`).join("\n");
    const payloadText = anhangZeilen ? `${text}\n${anhangZeilen}` : text;
    setVerlauf((alt) => [...(alt || []), nutzer, agent]);
    setStreamt(true);
    try {
      const r = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ agent_id: agentId, message: payloadText, session_id: sessionAktiv || undefined, mode: modus, reasoning_level: reasoning || undefined, provider: providerOverride || profile.find((x) => x.id === agentId)?.provider || undefined, model: modelOverride || profile.find((x) => x.id === agentId)?.model || undefined }),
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
      setAnhaenge([]);
      setStreamt(false);
    }
  };

  // Inbox-Analyze (P5b): "In Konsole" aus der Inbox übergibt Nachrichtentext
  // per Event; der Intent kann vor dem Mount feuern, daher zusätzlich
  // sessionStorage-Pending beim Betreten der Operations-Ansicht konsumieren.
  const sendenRef = useRef(senden);
  sendenRef.current = senden;
  useEffect(() => {
    const handler = (ev: Event) => {
      const content = (ev as CustomEvent<{ content?: string }>).detail?.content || "";
      if (content.trim()) void sendenRef.current(content);
    };
    window.addEventListener("archon:inbox-to-chat", handler as EventListener);
    return () => window.removeEventListener("archon:inbox-to-chat", handler as EventListener);
  }, []);
  useEffect(() => {
    if (viewId !== "operations") return;
    let pending: string | null = null;
    try {
      pending = sessionStorage.getItem("archon:inbox-analyze-pending");
      if (pending) sessionStorage.removeItem("archon:inbox-analyze-pending");
    } catch {
      /* ignore */
    }
    if (!pending) return;
    const to = window.setTimeout(() => void sendenRef.current(pending as string), 900);
    return () => window.clearTimeout(to);
  }, [viewId]);

  // Ziel-Container: existiert erst im Chat-Substate (nach Tab-Klick + Lazy-Chunk).
  useEffect(() => {
    if (viewId !== "operations") return;
    let alive = true;
    const find = () => {
      const pane = document.getElementById("ops-view-chat");
      const frozen = document.getElementById("view-master-chat");
      if (!pane) return false;
      if (!alive) return true;
      // Frozen-Hülle existiert nicht mehr in den generierten Views; falls eine
      // Altdatei sie noch enthält, bleibt sie verdeckt.
      if (frozen) frozen.style.display = "none";
      // Kein data-mcc-ready-Guard mehr: nach einem DOM-Tausch kann der alte
      // Portal-Knoten detached sein; der aktuelle Pane muss erneut angedockt
      // werden, sonst bleibt die Chat-Fläche leer.
      setZiel(pane);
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
      const maxTok = d.max_context_tokens ?? d.max_tokens;
      const pct = d.fill_pct ?? d.percent ?? d.usage_pct ?? (
        typeof d.used_tokens === "number" && typeof maxTok === "number" && maxTok > 0
          ? Math.round((d.used_tokens / maxTok) * 100)
          : null
      );
      setCtx({
        percent: pct,
        usedTokens: d.used_tokens,
        maxTokens: maxTok,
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
  const aktuellesSoul = soulOverride ?? (p?.soul_mode === "full" ? "full" : p?.soul_mode === "pro" ? "pro" : "standard");
  const gefilterteModelle = providerOverride
    ? modelle.filter((m) => inferProviderFromModel(m) === providerOverride)
    : modelle;
  return createPortal(
    <ChatCore
      profile={p ? { ...p, provider: providerOverride ?? p.provider, model: modelOverride ?? p.model } : p}
      profiles={profile}
      sessions={sessions}
      activeSessionId={sessionAktiv}
      messages={verlauf}
      context={ctx}
      prices={preise}
      models={gefilterteModelle}
      providers={providers}
      onSelectProvider={(prov) => {
        // Session-lokal: der Standard-Provider im Profil bleibt unverändert.
        setProviderOverride(prov);
        const passend = modelle.find((m) => inferProviderFromModel(m) === prov);
        if (passend) {
          setModelOverride(passend);
          const eintrag = lookupPrice(preisMap, passend);
          setPreise(eintrag ? { input: eintrag.prompt_1m, output: eintrag.completion_1m } : {});
        }
        setVerlauf((alt) => [...(alt || []), { role: "system", text: `Provider für diese Session: ${prov}${passend ? ` · Modell: ${passend}` : ""} (Standard im Profil bleibt ${p?.provider ?? "?"})` }]);
      }}
      onSelectModel={async (m) => {
        if (!m) return;
        // Session-lokal — kein Schreiben ins Profil (dort steht nur der Standard).
        setModelOverride(m);
        const eintrag = lookupPrice(preisMap, m);
        setPreise(eintrag ? { input: eintrag.prompt_1m, output: eintrag.completion_1m } : {});
        setVerlauf((alt) => [...(alt || []), { role: "system", text: `Modell für diese Session: ${providerOverride ?? p?.provider ?? "?"}/${m} (Standard im Profil bleibt ${p?.model ?? "?"})` }]);
      }}
      soulMode={aktuellesSoul}
      quarantined={Boolean(p && quarantine[p.id])}
      mode={modus}
      reasoning={reasoning}
      onSend={senden}
      onSelectProfile={(id) => setProfilAktiv(id)}
      onSelectSession={(id) => setSessionAktiv(id)}
      onNewSession={() => { setSessionAktiv(null); setVerlauf([]); }}
      onSelectSoul={async (id) => {
        if (!p?.id) return;
        const gespeichert = id === "standard" ? "compact" : id;
        // Optimistisch sofort umschalten — getrennt vom Profil-Array, damit kein
        // zwischenzeitlicher Reload die alte Pill wieder aktiviert.
        setSoulOverride(id);
        setProfile((alt) => alt.map((x) => (x.id === p.id ? { ...x, soul_mode: gespeichert } : x)));
        try {
          const r = await fetch(`/api/hermes/profiles/${encodeURIComponent(p.id)}/soul-mode`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ soul_mode: id }),
          });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          await ladeProfileVonApi();
          // Mehrere ChatCore-Instanzen portalen in denselben Ziel-Container:
          // alle laden den Server-Stand nach, damit keine alte Kopie "FULL" zeigt.
          window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
        } catch (e) {
          setVerlauf((alt) => [...(alt || []), { role: "system", text: `SOUL-Modus nicht gespeichert: ${e instanceof Error ? e.message : "?"}` }]);
        }
      }}
      onToggleMode={(m) => setModus(m)}
      onSelectReasoning={(v) => setReasoning(v)}
      onAttach={async (f) => {
        const body = new FormData();
        body.append("file", f, f.name);
        try {
          const r = await fetch("/api/chat/upload", { method: "POST", body });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const d = (await r.json()) as { path?: string; filename?: string; size?: number };
          if (!d.path) throw new Error("Kein Pfad vom Upload-Endpunkt erhalten.");
          setAnhaenge((alt) => [...alt, d.path as string]);
          setVerlauf((alt) => [...(alt || []), { role: "system", text: `Anhang hochgeladen: ${d.filename || f.name} (${Math.ceil((d.size || f.size) / 1024)} KB) — wird mit der nächsten Nachricht gesendet.` }]);
        } catch (e) {
          setVerlauf((alt) => [...(alt || []), { role: "system", text: `Upload fehlgeschlagen: ${e instanceof Error ? e.message : "?"}` }]);
        }
      }}
      onPromptStudio={() => {
        // Wie im Original: der Sure-Prompts-Dialog der Dialog-Registry.
        // (fetch+eval des Legacy-Skripts war der Placeholder-Weg und öffnete
        // im React-Build nie sichtbar — der DialogHost ist der echte Pfad.)
        window.dispatchEvent(
          new CustomEvent("archon:open-dialog", { detail: { name: "openSurePromptsModal" } }),
        );
      }}
      onOpenPriceCatalog={() => {
        window.dispatchEvent(
          new CustomEvent("archon:open-dialog", { detail: { name: "openLlmPriceCatalogModal" } }),
        );
      }}
      onOptimizePrompt={async (text) => {
        try {
          const r = await fetch("/api/help/ask", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ view_id: "prompt_studio", question: `Optimiere diesen Prompt präzise und knapp, behalte die Sprache:\n\n${text}` }),
          });
          if (!r.ok) return text;
          const d = await r.json() as { answer?: string; status?: string };
          return d.answer || text;
        } catch {
          return text;
        }
      }}
      onQuarantine={async () => {
        if (!p?.id) return;
        const next = !Boolean(quarantine[p.id]);
        try {
          const r = await fetch("/api/chat/quarantine", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ agent_id: p.id, quarantined: next }),
          });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          setQuarantine((alt) => ({ ...alt, [p.id]: next }));
          setVerlauf((alt) => [...(alt || []), { role: "system", text: next ? `${p.id} in Quarantäne gestellt — der Stream blockiert diesen Agenten.` : `${p.id} aus der Quarantäne zurückgeholt.` }]);
        } catch (e) {
          setVerlauf((alt) => [...(alt || []), { role: "system", text: `Quarantäne nicht gespeichert: ${e instanceof Error ? e.message : "?"}` }]);
        }
      }}
      onRefreshCosts={async () => {
        const model = modelOverride ?? p?.model ?? "";
        try {
          const r = await hole<{ prices?: Record<string, { prompt_1m?: number; completion_1m?: number }> }>("/api/llm-providers/prices?refresh=1", 8000);
          if (r.data?.prices) setPreisMap(r.data.prices);
          const eintrag = lookupPrice(r.data?.prices ?? {}, model);
          if (eintrag) {
            setPreise({ input: eintrag.prompt_1m, output: eintrag.completion_1m });
            setVerlauf((alt) => [...(alt || []), { role: "system", text: `Preise für '${model}' aktualisiert.` }]);
          } else {
            setPreise({});
            setVerlauf((alt) => [...(alt || []), { role: "system", text: `Kein Preiseintrag für '${model || "?"}' — Anzeige bleibt bei „–“.` }]);
          }
        } catch (e) {
          setVerlauf((alt) => [...(alt || []), { role: "system", text: `Preise nicht ladbar: ${e instanceof Error ? e.message : "?"}` }]);
        }
      }}
      onCompactContext={async () => {
        // Paket 4a: Backend verlangt {session_id} (Pflicht) — leerer Body = 422.
        if (!sessionAktiv) {
          setVerlauf((alt) => [...(alt || []), { role: "system", text: "Komprimierung nicht möglich: keine aktive Sitzung." }]);
          return;
        }
        const r = await fetch("/api/chat/compact-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: sessionAktiv }),
        });
        setVerlauf((alt) => [
          ...(alt || []),
          {
            role: "system",
            text: r.ok ? "Kontext-Komprimierung angestoßen." : `Komprimierung fehlgeschlagen (HTTP ${r.status}).`,
          },
        ]);
        if (!r.ok) console.warn("[MasterChatCore] Komprimierung fehlgeschlagen:", r.status);
      }}
    />,
    ziel,
  );
}
