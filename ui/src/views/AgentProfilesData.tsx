/**
 * AgentProfilesData — füllt die Agentenkader-Liste mit echten Daten.
 *
 * Warum: Die Basis-Ansicht stammt aus einem Capture des ausgeloggten Zustands.
 * Die Profilliste wurde im Original von JavaScript gerendert — im statischen
 * Markup stehen keine Zeilen, deshalb war die Liste leer und der Editor zeigte
 * ein Blanko-Formular ("neues Profil").
 *
 * Diese Komponente holt /api/hermes/profiles, rendert die Zeilen mit denselben
 * Klassen wie das Original in #hermes-profiles-list (Portal, keine Einbettung)
 * und füllt beim Auswählen die Editorfelder #prof-edit-*.
 *
 * Feldnamen aus static/js/agent_profiles.js (renderHermesProfilesList):
 *   id, name, category, person_name, skills[], is_favorite, runtime_status
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { clearPlaceholder, ensureHost } from "@/views/clearPlaceholder";

type Profile = {
  id: string;
  name?: string;
  category?: string;
  person_name?: string;
  skills?: string[];
  is_favorite?: boolean;
  runtime_status?: string;
  status?: string;
  current_task_id?: string | null;
  avatar_url?: string;
  avatar?: string;
  desc?: string;
  description?: string;
};

function ledColor(status?: string): string {
  if (status === "active" || status === "running") return "#22c55e";
  if (status === "error" || status === "blocked") return "#ef4444";
  if (status === "idle") return "#eab308";
  return "#94a3b8";
}

function statusLabel(status?: string): string {
  if (status === "active" || status === "running") return "Aktiv";
  if (status === "error" || status === "blocked") return "Fehler";
  if (status === "idle") return "Bereit";
  return "Offline";
}

export function AgentProfilesData() {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [runningIds, setRunningIds] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "active" | "favorites">("active");

  useEffect(() => {
    const AKTIV = "py-1 px-1.5 rounded-lg text-[10.5px] font-bold font-mono transition text-center cursor-pointer shadow-xs bg-[var(--card)] text-[var(--foreground)] border border-[var(--border)] truncate";
    const INAKTIV = "py-1 px-1.5 rounded-lg text-[10.5px] font-medium font-mono transition text-center cursor-pointer bg-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-transparent truncate";
    const applyFilter = (key: "all" | "active" | "favorites") => {
      setFilter(key);
      ([["tab-filter-active", "active"], ["tab-filter-favorites", "favorites"], ["tab-filter-all", "all"]] as const).forEach(([bid, k]) => {
        const b = document.getElementById(bid);
        if (b) {
          b.className = k === key ? AKTIV : INAKTIV;
          b.style.background = "";
          b.style.color = "";
        }
      });
    };
    const klick = (e: MouseEvent) => {
      const t = (e.target as HTMLElement | null)?.closest?.("#tab-filter-active,#tab-filter-favorites,#tab-filter-all") as HTMLElement | null;
      if (!t) return;
      const key = t.id === "tab-filter-active" ? "active" : t.id === "tab-filter-favorites" ? "favorites" : "all";
      applyFilter(key);
    };
    document.addEventListener("click", klick, true);
    const h = (e: Event) => {
      const k = (e as CustomEvent<string>).detail;
      if (k === "all" || k === "active" || k === "favorites") applyFilter(k);
    };
    window.addEventListener("archon-profile-filter", h as EventListener);
    return () => {
      document.removeEventListener("click", klick, true);
      window.removeEventListener("archon-profile-filter", h as EventListener);
    };
  }, []);

  // Container suchen (erscheint erst nach dem React-Render der Basis-Ansicht)
  useEffect(() => {
    let alive = true;
    const find = () => {
      const el = document.getElementById("hermes-profiles-list");
      if (el && alive) {
        el.setAttribute("data-archon-ap", "1");
        const host = ensureHost(el);
        host.className = "flex-1 overflow-y-auto space-y-2 my-2 pr-1 min-h-0 custom-scrollbar w-full";
        host.style.display = "block";
        host.style.flex = "1 1 0%";
        host.style.minHeight = "0px";
        host.style.height = "";
        host.style.overflowY = "auto";
        host.style.overflowX = "hidden";
        setContainer(host);
        return true;
      }
      return false;
    };
    if (find()) return;
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 250);
    window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, []);

  // Profile + echte laufende Gateways einmalig laden (nicht bei jedem Klick auf ein Profil)
  useEffect(() => {
    if (!container) return;
    let alive = true;
    const ctl = new AbortController();
    (async () => {
      try {
        const [profRes, gwRes] = await Promise.all([
          fetch("/api/agents/profiles", { signal: ctl.signal }),
          fetch("/api/v1/gateway/list", { signal: ctl.signal }).catch(() => null),
        ]);
        if (!profRes.ok) {
          if (alive) setError(profRes.status === 401 ? "Login erforderlich" : `Fehler ${profRes.status}`);
          return;
        }
        const data = await profRes.json();
        const list: Profile[] = Array.isArray(data) ? data : data.profiles || data.items || [];
        const activeSet = new Set<string>();
        if (gwRes && gwRes.ok) {
          const gwData = await gwRes.json().catch(() => null);
          const gwList = Array.isArray(gwData?.profiles) ? gwData.profiles : [];
          for (const gw of gwList) {
            if (gw && gw.id && gw.status === "running") activeSet.add(String(gw.id));
          }
        }
        if (!alive) return;
        setRunningIds(activeSet);
        setProfiles(list);
        clearPlaceholder(container);
        const fav = list.filter((x) => x.is_favorite).length;
        const aktivCount = list.filter(
          (x) => activeSet.has(x.id) || x.runtime_status === "running" || Boolean(x.current_task_id),
        ).length;
        const cnt = (id: string, n: number) => {
          const el = document.getElementById(id);
          if (el) el.textContent = String(n);
        };
        cnt("count-all", list.length);
        cnt("count-active", aktivCount);
        cnt("count-favorites", fav);
        const first = list.find((x) => activeSet.has(x.id) || x.runtime_status === "running") || list[0];
        if (first) setSelected((prev) => prev || first.id);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        if (alive) setError(e instanceof Error ? e.message : "Netzwerkfehler");
      }
    })();
    return () => {
      alive = false;
      ctl.abort();
    };
  }, [container]);

  // Auswahl -> Editorfelder füllen
  useEffect(() => {
    if (!selected) return;
    const p = (profiles || []).find((x) => x.id === selected);
    if (!p) return;
    const set = (id: string, value: string) => {
      const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null;
      if (el) el.value = value;
    };
    set("prof-edit-id", p.id);
    set("prof-edit-person-name", p.person_name || "");
    set("prof-edit-name", p.name || "");
    set("prof-edit-callsign", p.id);
    set("prof-edit-desc", p.desc || p.description || "");
    // Avatar springt mit: Preview-<img> + verstecktes URL-Feld setzen
    // (Fallback-Regeln wie getProfileAvatarUrl im Classic).
    const avUrl =
      p.avatar && !p.avatar.includes("dicebear")
        ? p.avatar
        : p.avatar_url && !p.avatar_url.includes("dicebear")
          ? p.avatar_url
          : p.id === "default" || p.id === "hermes_default"
            ? "/static/avatars/hermes_default_avatar.png"
            : "/static/avatars/avatar_001.jpg";
    set("prof-edit-avatar", avUrl);
    const avImg = document.getElementById("prof-edit-avatar-preview") as HTMLImageElement | null;
    if (avImg) avImg.src = avUrl;
    const cat = document.getElementById("prof-edit-category") as HTMLSelectElement | null;
    if (cat && p.category) {
      const opt = [...cat.options].find((o) => o.textContent?.trim() === p.category);
      if (opt) cat.value = opt.value;
    }
    const head = document.getElementById("profile-editor-id-tag");
    if (head) head.textContent = p.id;
  }, [selected, profiles]);

  if (!container || !profiles) {
    if (container && error) {
      return createPortal(
        <div className="text-center py-8 text-xs text-[var(--muted-foreground)] font-mono">{error}</div>,
        container,
      );
    }
    return null;
  }

  const isRunning = (p: Profile) =>
    runningIds.has(p.id) || p.runtime_status === "running" || Boolean(p.current_task_id);

  const sichtbar = profiles.filter((p) => {
    if (filter === "favorites") return !!p.is_favorite;
    if (filter === "active") return isRunning(p);
    return true;
  });
  const rows = sichtbar.map((p) => {
    const rowStatus = isRunning(p) ? "running" : p.status === "error" || p.runtime_status === "error" ? "error" : "idle";
    return (
    <button
      key={p.id}
      type="button"
      onClick={() => setSelected(p.id)}
      className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-[var(--secondary)] transition"
      style={{ background: p.id === selected ? "var(--accent-bg, #EEF2FF)" : "transparent" }}
    >
      <div className="flex items-center gap-3">
        <div className="relative shrink-0">
          {p.avatar_url || p.avatar ? (
            <img
              src={p.avatar_url || p.avatar}
              alt=""
              loading="lazy"
              decoding="async"
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = "/static/avatars/hermes_default_avatar.png";
              }}
              className="w-8 h-8 rounded-full object-cover border border-[var(--border)]"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[var(--secondary)] border border-[var(--border)]" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center justify-between gap-1">
            {/* Rufname fett OBEN (primäres Identifikationsmerkmal, wie im
                Classic renderHermesProfilesList: personName → roleName klein),
                darunter die Rolle/Position klein. */}
            <span className="font-bold text-xs sm:text-sm text-[var(--foreground)] truncate leading-snug">
              {p.person_name || p.name || p.id}
            </span>
            <span className="flex items-center gap-1.5 text-[10px] text-[var(--muted-foreground)]">
              <span className="w-2 h-2 rounded-full" style={{ background: ledColor(rowStatus) }} />
              {statusLabel(rowStatus)}
            </span>
          </div>
          <div className="text-[11px] font-medium text-[var(--muted-foreground)] truncate">
            {p.name || "Ohne Rolle"}
          </div>
        </div>
      </div>
    </button>
    );
  });

  return createPortal(
    <div data-agent-profiles-data="" style={{ display: "contents" }}>
      {rows.length > 0 ? rows : (
        <div className="text-center py-6 px-2 text-xs text-[var(--muted-foreground)] font-mono">
          {filter === "active"
            ? "Aktuell keine laufenden Agenten. Nutze „Alle“, um alle Profile zu sehen."
            : "Keine Profile in diesem Filter."}
        </div>
      )}
    </div>,
    container,
  );
}
