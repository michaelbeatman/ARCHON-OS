/**
 * AgentProfilesSubData — echte API-Daten für die Sub-Tabs der Agentenkader-Ansicht.
 *
 * Warum: `generated/AgentProfilesView.tsx` ist eine Markup-Kopie aus
 * static/index.html. Die Sub-Tabs (Fähigkeiten, SOUL, Personalakte,
 * Marktplatz) und das Aktivitäts-Log wurden im Original von JS gefüllt — im
 * statischen Markup stehen nur Platzhalter. Diese Komponente holt die Daten
 * von den echten Endpunkten und schreibt sie in die vorhandenen Panels.
 *
 * Endpunkte (aus static/js/agent_profiles.js und static/js/skill_markt.js):
 *   loadHermesSkillsFromServer      -> GET  /api/hermes/skills
 *   loadHermesProfilesFromServer    -> GET  /api/hermes/profiles
 *   loadInlineSoulMarkdown          -> GET  /api/v1/hermes/soul/{id}
 *   loadInlinePersonalakte          -> GET  /api/v1/hr/personalakte/{id}
 *   loadAgentScorecard              -> GET  /api/operations/agents/{id}/scorecard
 *   loadAgentLiveActivity           -> GET  /api/v1/agent/{id}/activity
 *   loadSkillMarketplaceSources     -> GET  /api/marketplace/skills/sources
 *   loadSkillMarketplaceItems       -> GET  /api/marketplace/skills?source=…
 *   loadSelectedSkillDetail         -> GET  /api/marketplace/skill?source=…&id=…
 *   loadMarketplaceSources          -> GET  /api/marketplace/sources
 *   loadMarketplaceTemplates        -> GET  /api/marketplace/templates?source=…
 *   loadSelectedTemplateDetail      -> GET  /api/marketplace/template?source=…&id=…
 *
 * Regeln:
 *  - Kein iframe, kein dangerouslySetInnerHTML, kein Embedding.
 *  - Panels werden gepollt (die View mountet lazy), dann per createPortal in
 *    einen eigenen Host IM Panel gerendert; React-eigene Knoten werden nur
 *    ausgeblendet, nie gelöscht.
 *  - Liefert ein Endpunkt einen Fehler, steht der Status im Panel.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Profile = {
  id: string;
  name?: string;
  person_name?: string;
  description?: string;
  category?: string;
  skills?: string[];
};

type SkillDef = {
  id: string;
  name?: string;
  category?: string;
  description?: string;
  file_path?: string;
  content?: string;
};

type SoulPayload = {
  markdown?: string;
  mode?: string;
  chars?: number;
  file_path?: string;
  status?: string;
};

type AktePayload = { markdown?: string; file_path?: string; status?: string };

type ActivityPayload = {
  logs?: string[];
  recent_turns?: string[];
  sources?: Record<string, number>;
  live?: boolean;
  log_source?: string;
};

type ScoreTask = { title?: string; status?: string };

type Scorecard = {
  success_rate?: number;
  total_tasks?: number;
  completed_tasks?: number;
  total_tokens?: number;
  avg_cost?: number;
  avg_duration_minutes?: number;
  feedback_rate?: number;
  feedback_count?: number;
  autonomy_rate?: number;
  learnings_count?: number;
  projects?: string[];
  recent_tasks?: ScoreTask[];
  operator_notes?: string;
};

type MarketSource = { id: string; name?: string };
type MarketItem = {
  id: string;
  name?: string;
  category?: string;
  description?: string;
  code_preview?: string;
  system_prompt?: string;
};

/** Panel-Container aus generated/AgentProfilesView.tsx (leer bzw. nur Platzhalter). */
const PANEL = {
  activeSkills: "prof-active-skills-tags",
  availableSkills: "prof-available-skills-tags",
  activity: "prof-activity-log-terminal",
  personalakte: "pa-inline-rendered-markdown",
  scoreProjects: "pa-scorecard-projects",
  scoreMilestones: "pa-scorecard-milestones",
} as const;

type PanelKey = keyof typeof PANEL;

const TAB_PANES: { btn: string; pane: string }[] = [
  { btn: "agent-tab-btn-overview", pane: "agent-pane-overview" },
  { btn: "agent-tab-btn-chat", pane: "agent-pane-chat" },
  { btn: "agent-tab-btn-operations", pane: "agent-pane-operations" },
  { btn: "agent-tab-btn-botscreen", pane: "agent-pane-botscreen" },
  { btn: "agent-tab-btn-skills", pane: "agent-pane-skills" },
  { btn: "agent-tab-btn-soul", pane: "agent-pane-soul" },
  { btn: "agent-tab-btn-personalakte", pane: "agent-pane-personalakte" },
  { btn: "agent-tab-btn-marketplace", pane: "agent-pane-marketplace" },
];

async function getJson<T>(url: string): Promise<{ status: number; data: T | null }> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return { status: res.status, data: null };
    return { status: res.status, data: (await res.json()) as T };
  } catch {
    return { status: 0, data: null };
  }
}

function fehlerText(status: number): string {
  if (status === 401) return "Login erforderlich (401)";
  if (status === 0) return "Endpunkt nicht erreichbar (Netzwerkfehler)";
  return `Endpunkt nicht verfügbar (${status})`;
}

function setText(id: string, value: string): void {
  const el = document.getElementById(id);
  if (el && (el.textContent || "") !== value) el.textContent = value;
}

/**
 * Erzeugt im Panel einen eigenen Host (display:contents) und blendet die
 * Capture-Platzhalter aus. Gelöscht wird nichts — React besitzt diese Knoten.
 */
function claimHost(panel: HTMLElement, key: PanelKey): HTMLElement {
  let host = panel.querySelector<HTMLElement>(`:scope > [data-archon-sub="${key}"]`);
  if (!host) {
    host = document.createElement("div");
    host.setAttribute("data-archon-sub", key);
    host.style.display = "contents";
    panel.appendChild(host);
  }
  [...panel.childNodes].forEach((node) => {
    if (node === host) return;
    if (node.nodeType === Node.ELEMENT_NODE) {
      (node as HTMLElement).style.display = "none";
    } else if (node.nodeType === Node.TEXT_NODE && (node.textContent || "").trim()) {
      node.textContent = "";
    }
  });
  return host;
}

function waitForId<T extends HTMLElement>(id: string, timeoutMs = 8000): Promise<T | null> {
  return new Promise((resolve) => {
    const found = document.getElementById(id) as T | null;
    if (found) {
      resolve(found);
      return;
    }
    const iv = window.setInterval(() => {
      const el = document.getElementById(id) as T | null;
      if (el) {
        window.clearInterval(iv);
        resolve(el);
      }
    }, 250);
    window.setTimeout(() => {
      window.clearInterval(iv);
      resolve((document.getElementById(id) as T | null) ?? null);
    }, timeoutMs);
  });
}

function clearSubOptions(sel: HTMLSelectElement): void {
  [...sel.options].forEach((o) => {
    if (o.hasAttribute("data-archon-sub")) o.remove();
  });
}

function fillOptions(sel: HTMLSelectElement, items: { value: string; label: string }[]): void {
  const vorhanden = new Set([...sel.options].map((o) => o.value));
  for (const item of items) {
    if (vorhanden.has(item.value)) continue;
    const opt = document.createElement("option");
    opt.value = item.value;
    opt.textContent = item.label;
    opt.setAttribute("data-archon-sub", "1");
    sel.appendChild(opt);
  }
  if (!sel.value) {
    const first = sel.options[0];
    if (first) sel.value = first.value;
  }
}

function frontmatter(md: string, key: string): string | null {
  const m = md.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
  return m && m[1] ? m[1].trim() : null;
}

const TAG_COLORS: Record<string, string> = {
  TASK: "text-sky-600 dark:text-sky-400",
  EVENT: "text-emerald-600 dark:text-emerald-400",
  RUN: "text-violet-600 dark:text-violet-400",
  AUDIT: "text-amber-600 dark:text-amber-400",
  TRACE: "text-cyan-600 dark:text-cyan-400",
  RECEIPT: "text-indigo-600 dark:text-indigo-400",
  EGRESS: "text-orange-600 dark:text-orange-400",
};

function logLineClass(text: string): string {
  const m = text.match(/\[(TASK|EVENT|RUN|AUDIT|TRACE|RECEIPT|EGRESS)\]/);
  let cls = m && m[1] ? TAG_COLORS[m[1]] ?? "text-[var(--muted-foreground)]" : "text-[var(--muted-foreground)]";
  if (/INFO|aktiv|online/.test(text)) cls = "text-emerald-600 dark:text-emerald-400";
  if (/WARN|caution|BLOCKED/.test(text)) cls = "text-amber-600 dark:text-amber-400";
  if (/ERROR|Fehler/.test(text)) cls = "text-rose-600 dark:text-rose-400";
  return cls;
}

const PILL_CLS =
  "inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] shadow-2xs hover:border-emerald-500/60 cursor-pointer select-none";

const EMPTY_CLS = "text-[10px] text-[var(--muted-foreground)] font-mono italic py-2 px-1";

export function AgentProfilesSubData() {
  const [hosts, setHosts] = useState<Partial<Record<PanelKey, HTMLElement>>>({});
  // Kein "default"-Startwert: Erst wenn #prof-edit-id den gewählten Agenten
  // meldet, laden SOUL/Personalakte/Scorecard. (Früher lud der SOUL-Tab
  // beim Öffnen wegen des Startwerts die SOUL.md von "default".)
  const [agentId, setAgentId] = useState("");

  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [catalog, setCatalog] = useState<SkillDef[] | null>(null);
  const [catalogStatus, setCatalogStatus] = useState<number | null>(null);
  const [skillFilter, setSkillFilter] = useState("");

  const [akte, setAkte] = useState<AktePayload | null>(null);
  const [akteFehlt, setAkteFehlt] = useState(false);
  const [score, setScore] = useState<Scorecard | null>(null);
  const [activity, setActivity] = useState<ActivityPayload | null>(null);
  const [activityStatus, setActivityStatus] = useState<number | null>(null);

  // --- Panels finden (View mountet lazy) -----------------------------------
  useEffect(() => {
    let alive = true;
    const find = () => {
      const next: Partial<Record<PanelKey, HTMLElement>> = {};
      (Object.keys(PANEL) as PanelKey[]).forEach((key) => {
        const el = document.getElementById(PANEL[key]);
        if (el) next[key] = claimHost(el, key);
      });
      if (!alive || Object.keys(next).length === 0) return Object.keys(next).length > 0;
      setHosts(next);
      return (Object.keys(next) as PanelKey[]).length === (Object.keys(PANEL) as PanelKey[]).length;
    };
    if (find()) return;
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 250);
    const stop = window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
      window.clearTimeout(stop);
    };
  }, []);

  // --- Ausgewähltes Profil verfolgen (#prof-edit-id füllt AgentProfilesData) -
  useEffect(() => {
    const read = () => {
      const el = document.getElementById("prof-edit-id") as HTMLInputElement | null;
      const id = (el?.value || "").trim();
      if (id) setAgentId((prev) => (prev === id ? prev : id));
    };
    read();
    const iv = window.setInterval(read, 600);
    return () => window.clearInterval(iv);
  }, []);

  // --- Sub-Tab-Navigation (im React-Shell nicht verdrahtet) ----------------
  useEffect(() => {
    const handlers: { btn: HTMLElement; fn: () => void }[] = [];
    TAB_PANES.forEach(({ btn, pane }) => {
      const btns = document.getElementById(btn);
      if (!btns) return;
      const fn = () => {
        TAB_PANES.forEach((other) => {
          const p = document.getElementById(other.pane);
          if (p) p.classList.toggle("hidden", other.pane !== pane);
          const b = document.getElementById(other.btn);
          if (b) b.classList.toggle("active-cadre-tab", other.pane === pane);
          const label = b?.querySelector<HTMLElement>(".agent-tab-label");
          if (label) {
            const aktiv = other.pane === pane;
            label.classList.toggle("text-red-600", aktiv);
            label.classList.toggle("font-bold", aktiv);
            label.classList.toggle("text-black", !aktiv);
            label.classList.toggle("dark:text-zinc-100", !aktiv);
            label.classList.toggle("font-medium", !aktiv);
          }
        });
      };
      btns.addEventListener("click", fn);
      handlers.push({ btn: btns, fn });
    });
    return () => handlers.forEach((h) => h.btn.removeEventListener("click", h.fn));
  }, []);

  // --- Profilliste (Name, Person, zugewiesene Skills) ----------------------
  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await getJson<Profile[]>("/api/hermes/profiles");
      if (alive && data) setProfiles(data);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // --- Skill-Katalog -------------------------------------------------------
  useEffect(() => {
    let alive = true;
    (async () => {
      const { status, data } = await getJson<SkillDef[]>("/api/hermes/skills");
      if (!alive) return;
      setCatalogStatus(status);
      if (data) setCatalog(data);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Katalog-Suche im Panel
  useEffect(() => {
    const input = document.getElementById("prof-available-skills-search") as HTMLInputElement | null;
    if (!input) return;
    const fn = () => setSkillFilter(input.value.trim().toLowerCase());
    input.addEventListener("input", fn);
    return () => input.removeEventListener("input", fn);
  }, []);

  // --- SOUL ---------------------------------------------------------------
  useEffect(() => {
    if (!agentId) return;
    let alive = true;
    (async () => {
      const { status, data } = await getJson<SoulPayload>(`/api/v1/hermes/soul/${encodeURIComponent(agentId)}`);
      if (!alive) return;

      const ta = document.getElementById("prof-soul-inline-editor") as HTMLTextAreaElement | null;
      const markdown = data?.markdown ?? "";
      if (ta && document.activeElement !== ta && ta.value !== markdown) ta.value = markdown;

      setText("prof-soul-path-label", data?.file_path || `~/.hermes/profiles/${agentId}/SOUL.md`);
      if (data) {
        setText("prof-soul-char-badge", `${(data.chars ?? markdown.length).toLocaleString("de-DE")} Zeichen`);
        setText("prof-soul-save-status", "Synchronisiert");
      } else {
        setText("prof-soul-char-badge", "--");
        setText("prof-soul-save-status", fehlerText(status));
      }

      const mode = data?.mode || (markdown.length > 6000 ? "full" : "compact");
      const on =
        "px-2.5 py-0.5 rounded-md font-bold transition-all bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 cursor-pointer";
      const off =
        "px-2.5 py-0.5 rounded-md text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer";
      (["compact", "pro", "full"] as const).forEach((m) => {
        const btn = document.getElementById(`prof-soul-mode-btn-${m}`);
        if (btn) btn.className = mode === m ? on : off;
      });
    })();
    return () => {
      alive = false;
    };
  }, [agentId]);

  // --- Personalakte --------------------------------------------------------
  useEffect(() => {
    if (!agentId) return;
    let alive = true;
    (async () => {
      const { status, data } = await getJson<AktePayload>(`/api/v1/hr/personalakte/${encodeURIComponent(agentId)}`);
      if (!alive) return;
      setAkteFehlt(status !== 200);
      setAkte(data);

      const md = data?.markdown ?? "";
      setText("pa-inline-path", data?.file_path || `00_HR_Agenten/Personalakten/${agentId}.md`);

      const ta = document.getElementById("pa-inline-raw-markdown") as HTMLTextAreaElement | null;
      if (ta && document.activeElement !== ta && ta.value !== md) ta.value = md;

      const prof = (profiles || []).find((p) => p.id === agentId);
      setText("pa-inline-person-name", frontmatter(md, "person_name") || prof?.person_name || prof?.name || agentId);
      setText("pa-inline-role-name", frontmatter(md, "name") || prof?.name || agentId);
      setText(
        "pa-inline-supervisor",
        frontmatter(md, "supervisor") ||
          (agentId === "default" || agentId === "founder"
            ? "[[Michael Keller (Owner / CEO)]]"
            : agentId === "executive_decision_architect"
              ? "[[Hermes Master System]]"
              : "[[Alexander Richter (Decision Lead)]]"),
      );
      setText(
        "pa-inline-desc",
        frontmatter(md, "description") || prof?.description || "Autonome Fach-Exekution im Archon OS Netzwerk.",
      );
      setText("pa-inline-save-status", data ? "Synchronisiert" : fehlerText(status));
      setText("pa-inline-sync-badge", data ? "Synchronisiert" : fehlerText(status));
    })();
    return () => {
      alive = false;
    };
  }, [agentId, profiles]);

  // --- Scorecard -----------------------------------------------------------
  useEffect(() => {
    if (!agentId) return;
    let alive = true;
    (async () => {
      const { data } = await getJson<{ scorecard?: Scorecard }>(
        `/api/operations/agents/${encodeURIComponent(agentId)}/scorecard`,
      );
      if (!alive) return;
      const sc = data?.scorecard ?? null;
      setScore(sc);
      if (!sc) {
        ["pa-kpi-success", "pa-kpi-tokens", "pa-kpi-speed", "pa-kpi-feedback", "pa-kpi-autonomy", "pa-kpi-learnings"].forEach(
          (id) => setText(id, "--"),
        );
        return;
      }
      setText("pa-kpi-success", `${sc.success_rate ?? 0}%`);
      setText("pa-kpi-success-sub", `${sc.completed_tasks ?? 0} / ${sc.total_tasks ?? 0} Tasks`);
      const tok = sc.total_tokens ?? 0;
      setText("pa-kpi-tokens", tok >= 1000 ? `${(tok / 1000).toFixed(1)}k` : String(tok));
      setText("pa-kpi-tokens-sub", `$${(sc.avg_cost ?? 0).toFixed(2)} / Task`);
      const dur = sc.avg_duration_minutes ?? 0;
      setText("pa-kpi-speed", dur > 0 ? `${dur}m` : "< 1m");
      setText("pa-kpi-feedback", `${sc.feedback_rate ?? 0}%`);
      setText("pa-kpi-feedback-sub", `${sc.feedback_count ?? 0} Ratings`);
      setText("pa-kpi-autonomy", `${sc.autonomy_rate ?? 0}%`);
      setText("pa-kpi-learnings", String(sc.learnings_count ?? 0));
      setText("pa-scorecard-status", "Live Telemetrie");

      const notes = document.getElementById("pa-operator-notes") as HTMLTextAreaElement | null;
      if (notes && document.activeElement !== notes) notes.value = sc.operator_notes || "";
    })();
    return () => {
      alive = false;
    };
  }, [agentId]);

  // --- Aktivitäts-Log (mit Refresh) ---------------------------------------
  useEffect(() => {
    if (!agentId) return;
    let alive = true;
    const load = async () => {
      const { status, data } = await getJson<ActivityPayload>(
        `/api/v1/agent/${encodeURIComponent(agentId)}/activity`,
      );
      if (!alive) return;
      setActivityStatus(status);
      if (data) setActivity(data);
      if (!data) setText("prof-log-status", fehlerText(status));
    };
    setActivity(null);
    load();
    const iv = window.setInterval(load, 6000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [agentId]);

  // Log-Status bei neuen Daten
  useEffect(() => {
    if (!activity) return;
    const events = Object.values(activity.sources || {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
    setText("prof-log-status", events ? `Live · ${events} Events` : activity.live ? "Live" : "Offline");
  }, [activity]);

  // --- Marktplatz (beide Tabs) --------------------------------------------
  useEffect(() => {
    let alive = true;
    const cleanups: (() => void)[] = [];

    const loadSkillDetail = async (source: string, id: string) => {
      const preview = document.getElementById("skill-market-preview") as HTMLTextAreaElement | null;
      if (!preview) return;
      preview.value = "Lade Skill-Spezifikation...";
      const { status, data } = await getJson<MarketItem>(
        `/api/marketplace/skill?source=${encodeURIComponent(source)}&id=${encodeURIComponent(id)}`,
      );
      if (!alive) return;
      if (!data) {
        preview.value = fehlerText(status);
        return;
      }
      preview.value = data.code_preview || data.description || "Keine Spezifikation verfügbar.";
    };

    const loadSkillItems = async (source: string, search: string) => {
      const sel = document.getElementById("skill-market-item-select") as HTMLSelectElement | null;
      if (!sel) return;
      clearSubOptions(sel);
      let url = `/api/marketplace/skills?source=${encodeURIComponent(source)}`;
      if (search) url += `&search=${encodeURIComponent(search)}`;
      const { status, data } = await getJson<MarketItem[]>(url);
      if (!alive) return;
      if (!Array.isArray(data)) {
        const preview = document.getElementById("skill-market-preview") as HTMLTextAreaElement | null;
        if (preview) preview.value = fehlerText(status);
        return;
      }
      fillOptions(
        sel,
        data.map((s) => ({ value: s.id, label: s.name || s.id })),
      );
      if (data[0]) {
        sel.value = data[0].id;
        await loadSkillDetail(source, data[0].id);
      } else {
        const preview = document.getElementById("skill-market-preview") as HTMLTextAreaElement | null;
        if (preview) preview.value = "Keine Skills gefunden.";
      }
    };

    const loadTemplateDetail = async (source: string, id: string) => {
      const preview = document.getElementById("market-template-preview") as HTMLTextAreaElement | null;
      if (!preview) return;
      preview.value = "Lade Vorlage aus Repository...";
      const { status, data } = await getJson<MarketItem>(
        `/api/marketplace/template?source=${encodeURIComponent(source)}&id=${encodeURIComponent(id)}`,
      );
      if (!alive) return;
      if (!data) {
        preview.value = fehlerText(status);
        return;
      }
      preview.value = data.system_prompt || data.description || "Kein Inhalt vorhanden.";
    };

    const loadTemplates = async (source: string, search: string) => {
      const sel = document.getElementById("market-template-select") as HTMLSelectElement | null;
      if (!sel) return;
      clearSubOptions(sel);
      let url = `/api/marketplace/templates?source=${encodeURIComponent(source)}`;
      if (search) url += `&search=${encodeURIComponent(search)}`;
      const { status, data } = await getJson<MarketItem[]>(url);
      if (!alive) return;
      if (!Array.isArray(data)) {
        const preview = document.getElementById("market-template-preview") as HTMLTextAreaElement | null;
        if (preview) preview.value = fehlerText(status);
        return;
      }
      fillOptions(
        sel,
        data.map((t) => ({ value: t.id, label: t.name || t.id })),
      );
      if (data[0]) {
        sel.value = data[0].id;
        await loadTemplateDetail(source, data[0].id);
      }
    };

    (async () => {
      const skillSrc = await waitForId<HTMLSelectElement>("skill-market-source-select");
      const skillItems = await waitForId<HTMLSelectElement>("skill-market-item-select");
      const skillSearch = await waitForId<HTMLInputElement>("skill-market-search-input");
      const marketSrc = await waitForId<HTMLSelectElement>("market-source-select");
      const marketTpl = await waitForId<HTMLSelectElement>("market-template-select");
      const marketSearch = await waitForId<HTMLInputElement>("market-search-input");
      if (!alive) return;

      if (skillSrc) {
        const { data } = await getJson<MarketSource[]>("/api/marketplace/skills/sources");
        if (Array.isArray(data)) fillOptions(skillSrc, data.map((s) => ({ value: s.id, label: s.name || s.id })));
        const fn = () => {
          void loadSkillItems(skillSrc.value, "");
        };
        skillSrc.addEventListener("change", fn);
        cleanups.push(() => skillSrc.removeEventListener("change", fn));
        await loadSkillItems(skillSrc.value || "hermes_skills", "");
      }

      if (skillItems) {
        const fn = () => {
          if (!skillSrc || !skillItems.value) return;
          void loadSkillDetail(skillSrc.value, skillItems.value);
        };
        skillItems.addEventListener("change", fn);
        cleanups.push(() => skillItems.removeEventListener("change", fn));
      }

      if (skillSearch && skillSrc) {
        let t = 0;
        const fn = () => {
          window.clearTimeout(t);
          t = window.setTimeout(() => {
            void loadSkillItems(skillSrc.value, skillSearch.value.trim());
          }, 300);
        };
        skillSearch.addEventListener("input", fn);
        cleanups.push(() => skillSearch.removeEventListener("input", fn));
      }

      if (marketSrc) {
        const { data } = await getJson<MarketSource[]>("/api/marketplace/sources");
        if (Array.isArray(data)) fillOptions(marketSrc, data.map((s) => ({ value: s.id, label: s.name || s.id })));
        const fn = () => {
          void loadTemplates(marketSrc.value, "");
        };
        marketSrc.addEventListener("change", fn);
        cleanups.push(() => marketSrc.removeEventListener("change", fn));
        await loadTemplates(marketSrc.value || "fabric", "");
      }

      if (marketTpl && marketSrc) {
        const fn = () => {
          if (!marketTpl.value) return;
          void loadTemplateDetail(marketSrc.value, marketTpl.value);
        };
        marketTpl.addEventListener("change", fn);
        cleanups.push(() => marketTpl.removeEventListener("change", fn));
      }

      if (marketSearch && marketSrc) {
        let t = 0;
        const fn = () => {
          window.clearTimeout(t);
          t = window.setTimeout(() => {
            void loadTemplates(marketSrc.value, marketSearch.value.trim());
          }, 300);
        };
        marketSearch.addEventListener("input", fn);
        cleanups.push(() => marketSearch.removeEventListener("input", fn));
      }
    })();

    return () => {
      alive = false;
      cleanups.forEach((fn) => fn());
    };
  }, []);

  // --- Zähler --------------------------------------------------------------
  useEffect(() => {
    const prof = (profiles || []).find((p) => p.id === agentId);
    const zugewiesen = prof?.skills?.length ?? 0;
    setText("prof-skills-count", `${zugewiesen} aktiv`);
    setText("prof-skills-summary-badge", `${zugewiesen} zugewiesen`);
    if (catalog) {
      setText("prof-skills-available-count", String(Math.max(catalog.length - zugewiesen, 0)));
    } else if (catalogStatus !== null) {
      setText("prof-skills-available-count", "--");
    }
  }, [profiles, agentId, catalog, catalogStatus]);

  const safeProfiles = Array.isArray(profiles) ? profiles : [];
  const safeCatalog = Array.isArray(catalog) ? catalog : [];
  const profil = safeProfiles.find((p) => p.id === agentId) || null;
  const assigned = Array.isArray(profil?.skills) ? profil.skills : [];
  const assignedSet = new Set(assigned);

  const verfuegbar = safeCatalog.filter((s) => {
    if (assignedSet.has(s.id)) return false;
    if (!skillFilter) return true;
    return `${s.name || ""} ${s.id} ${s.category || ""} ${s.description || ""}`.toLowerCase().includes(skillFilter);
  });

  const zeigeSkill = async (skill: SkillDef | { id: string; name?: string; category?: string; description?: string }) => {
    setText("prof-skill-inspector-title", skill.name || skill.id);
    setText("prof-skill-inspector-category", skill.category || "Allgemein");
    setText("prof-skill-inspector-desc", skill.description || "Fach-Skill für den Agenten-Workflow.");
    setText("prof-skill-inspector-path", "");
    setText("prof-skill-inspector-content", "Lade Spezifikationsdatei (SKILL.md)...");
    const { status, data } = await getJson<SkillDef>(`/api/hermes/skills/${encodeURIComponent(skill.id)}`);
    if (data) {
      setText("prof-skill-inspector-title", data.name || skill.name || skill.id);
      setText("prof-skill-inspector-category", data.category || skill.category || "Allgemein");
      setText("prof-skill-inspector-desc", data.description || skill.description || "");
      setText("prof-skill-inspector-path", data.file_path || "");
      setText("prof-skill-inspector-content", data.content || data.description || "# Keine SKILL.md Datei gefunden.");
    } else {
      setText("prof-skill-inspector-path", "");
      setText(
        "prof-skill-inspector-content",
        status === 404
          ? "Keine SKILL.md gefunden. Dieser Skill ist nur deklariert und nicht verdrahtet."
          : fehlerText(status),
      );
    }
  };

  return (
    <>
      {hosts.activeSkills &&
        createPortal(
          <>
            {assigned.length === 0 ? (
              <span className={EMPTY_CLS}>Keine Fach-Skills zugeteilt.</span>
            ) : (
              assigned.map((id) => {
                const def = (catalog || []).find((s) => s.id === id);
                return (
                  <span
                    key={id}
                    className={PILL_CLS}
                    title={def?.description || id}
                    onClick={() => void zeigeSkill(def ?? { id })}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                    <span className="truncate max-w-[150px]">{def?.name || id}</span>
                  </span>
                );
              })
            )}
          </>,
          hosts.activeSkills,
        )}

      {hosts.availableSkills &&
        createPortal(
          <>
            {catalogStatus !== null && !catalog ? (
              <span className={EMPTY_CLS}>{fehlerText(catalogStatus)}</span>
            ) : verfuegbar.length === 0 ? (
              <span className={EMPTY_CLS}>Keine weiteren Skills im Katalog gefunden.</span>
            ) : (
              <>
                {verfuegbar.slice(0, 150).map((s) => (
                  <span key={s.id} className={PILL_CLS} title={s.description || s.id} onClick={() => void zeigeSkill(s)}>
                    <span className="truncate max-w-[150px]">{s.name || s.id}</span>
                  </span>
                ))}
                {verfuegbar.length > 150 && (
                  <span className={EMPTY_CLS}>… und {verfuegbar.length - 150} weitere</span>
                )}
              </>
            )}
          </>,
          hosts.availableSkills,
        )}

      {hosts.activity &&
        createPortal(
          <>
            {activityStatus !== null && activityStatus !== 200 ? (
              <div className="text-[var(--muted-foreground)] italic font-mono">{fehlerText(activityStatus)}</div>
            ) : !activity ? (
              <div className="text-[var(--muted-foreground)] italic font-mono">Verbinde mit Agenten-Log...</div>
            ) : (
              <>
                {(activity.recent_turns || []).length > 0 && (
                  <>
                    <div className="text-[10px] text-zinc-900 dark:text-zinc-100 font-bold mb-1 border-b border-[var(--border)] pb-0.5">
                      💬 Letzte Konversationsturns:
                    </div>
                    {(activity.recent_turns || []).map((t, i) => (
                      <div key={`t${i}`} className="text-[var(--foreground)]/90 whitespace-pre-wrap leading-tight py-0.5">
                        {t}
                      </div>
                    ))}
                    <div className="text-[10px] text-zinc-900 dark:text-zinc-100 font-bold mt-2 mb-1 border-b border-[var(--border)] pb-0.5">
                      ⚡ System &amp; Daemon Telemetrie:
                    </div>
                  </>
                )}
                {(activity.logs || []).length === 0 ? (
                  <div className="text-[var(--muted-foreground)] italic">
                    Keine aktuellen Hintergrund-Logs für diesen Agenten.
                  </div>
                ) : (
                  (activity.logs || []).map((line, i) => (
                    <div key={`l${i}`} className={`${logLineClass(line)} whitespace-pre-wrap leading-tight py-0.5 font-mono`}>
                      {line}
                    </div>
                  ))
                )}
                <div className="text-[9.5px] text-[var(--muted-foreground)] font-mono pt-1 mt-1 border-t border-[var(--border)]">
                  Quelle: {activity.log_source || "agent activity"} · Agent: {agentId}
                </div>
              </>
            )}
          </>,
          hosts.activity,
        )}

      {hosts.personalakte &&
        createPortal(
          akteFehlt ? (
            <div className="text-[11px] text-[var(--muted-foreground)] font-mono italic">
              Endpunkt /api/v1/hr/personalakte/{agentId} nicht verfügbar
            </div>
          ) : !akte ? (
            <div className="text-[11px] text-[var(--muted-foreground)] font-mono italic">Lade Personalakte...</div>
          ) : (
            <div className="text-xs leading-relaxed text-[var(--foreground)] whitespace-pre-wrap font-mono">
              {(akte.markdown || "").trim() || "Noch keine Akte vorhanden."}
            </div>
          ),
          hosts.personalakte,
        )}

      {hosts.scoreProjects &&
        createPortal(
          (score?.projects || []).length === 0 ? (
            <span className="text-[10px] text-[var(--muted-foreground)] italic">Keine Projekte verknüpft</span>
          ) : (
            (score?.projects || []).map((p) => (
              <span
                key={p}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] font-bold"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" /> {p}
              </span>
            ))
          ),
          hosts.scoreProjects,
        )}

      {hosts.scoreMilestones &&
        createPortal(
          (score?.recent_tasks || []).length === 0 ? (
            <span className="text-[10px] text-[var(--muted-foreground)] italic">Keine aktiven Aufgaben</span>
          ) : (
            (score?.recent_tasks || []).map((t, i) => (
              <div key={`${t.title}-${i}`} className="flex items-center justify-between gap-1 p-1 rounded hover:bg-[var(--secondary)]/50">
                <span className="truncate font-medium text-[var(--foreground)]">{t.title || "—"}</span>
                <span className="px-1.5 py-0.2 rounded text-[8.5px] uppercase font-bold bg-[var(--secondary)] border border-[var(--border)] shrink-0">
                  {t.status || "offen"}
                </span>
              </div>
            ))
          ),
          hosts.scoreMilestones,
        )}
    </>
  );
}
