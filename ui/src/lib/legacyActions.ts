/**
 * Legacy-Aktionsbus — breite Auflösung der `data-legacy-click`-Attribute.
 *
 * Generische Übersetzung in DOM-Aktionen (kein eval, keine Legacy-Globals):
 *   set*Tab / switch*Tab / set*SubTab  -> Tab-Button klicken
 *   set*Filter / filter* / sort*       -> Filter-Chip klicken
 *   set*ViewMode / toggle*             -> Umschalter klicken
 *   select*                            -> Zeile markieren
 *   open*                              -> Hinweis (Dialog nicht angeschlossen)
 *   crmStudio.foo / window.foo         -> wie foo
 * Nicht auflösbare Aktionen erscheinen als Toast.
 */

type Handler = (args: string[], el: HTMLElement, view: HTMLElement) => boolean;

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue", ß: "ss" }[c] || c))
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const PREFIXES = [
  "set", "switch", "filter", "sort", "toggle", "select", "open", "show", "hide",
  "clear", "submit", "save", "execute", "remove", "add", "change", "run",
];

function candidates(fn: string, arg: string): string[] {
  const out = new Set<string>();
  if (arg) {
    out.add(slug(arg));
    for (const p of PREFIXES) {
      const s = slug(arg);
      if (s.startsWith(p + "-")) out.add(s.slice(p.length + 1));
    }
  }
  let name = fn;
  for (const p of PREFIXES) {
    if (name.toLowerCase().startsWith(p)) { name = name.slice(p.length); break; }
  }
  name = name.replace(/(Tab|SubTab|Filter|ViewMode|Mode|Setting|Settings|Modal|Dialog|Panel)$/i, "");
  if (name) out.add(slug(name));
  return [...out].filter(Boolean);
}

const toast = (msg: string) => {
  const id = "archon-legacy-toast";
  document.getElementById(id)?.remove();
  const box = document.createElement("div");
  box.id = id;
  box.textContent = msg;
  box.style.cssText =
    "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;" +
    "background:#18181b;color:#fff;font:600 13px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;" +
    "padding:10px 18px;border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.25);max-width:80vw";
  document.body.appendChild(box);
  window.setTimeout(() => box.remove(), 2600);
};

const parse = (raw: string): { fn: string; args: string[] } | null => {
  const m = raw.match(/^\s*(?:window\.)?([A-Za-z_$][\w$.]*)\s*\((.*)\)\s*;?\s*$/);
  if (!m) return null;
  const args = (m[2] ?? "")
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean)
    .map((a) => a.replace(/^['"]|['"]$/g, "").replace(/&amp;/g, "&"));
  const fn = (m[1] || "").replace(/^crmStudio\./, "");
  if (!fn) return null;
  return { fn, args };
};

function findTarget(view: HTMLElement, slugs: string[], self: HTMLElement): HTMLElement | null {
  for (const s of slugs) {
    const sels = [
      `[data-tab="${s}"]`,
      `[id$="-${s}"]`,
      `[id*="${s}"]`,
      `[data-filter="${s}"]`,
      `[data-mode="${s}"]`,
    ];
    for (const sel of sels) {
      const el = view.querySelector<HTMLElement>(sel);
      if (el && el !== self) return el;
    }
  }
  const btns = [...view.querySelectorAll<HTMLElement>("button,[role=tab],label")];
  for (const b of btns) {
    if (b === self) continue;
    const label = slug((b.innerText || "").split("\n")[0] || "");
    if (label && slugs.includes(label)) return b;
  }
  return null;
}

function clickLike(view: HTMLElement, slugs: string[], self: HTMLElement): boolean {
  const t = findTarget(view, slugs, self);
  if (!t) return false;
  t.click();
  return true;
}

function selectRow(view: HTMLElement, key: string): boolean {
  const s = slug(key);
  const rows = [...view.querySelectorAll<HTMLElement>("[data-legacy-click],tr,li,button")];
  const row = rows.find((r) => slug(r.innerText || "").includes(s));
  if (!row) return false;
  rows.forEach((r) => r.classList.remove("archon-selected"));
  row.classList.add("archon-selected");
  row.scrollIntoView({ block: "nearest" });
  return true;
}

function showHelp(topic: string) {
  document.getElementById("archon-legacy-help")?.remove();
  const box = document.createElement("div");
  box.id = "archon-legacy-help";
  box.style.cssText =
    "position:fixed;right:16px;bottom:16px;z-index:9999;max-width:340px;padding:14px 16px;" +
    "border-radius:12px;border:1px solid #e2e8f0;background:#fff;color:#0f172a;" +
    "box-shadow:0 12px 32px rgba(0,0,0,.18);font:13px/1.45 -apple-system,Segoe UI,Roboto,sans-serif";
  box.innerHTML =
    '<div style="font-weight:700;margin-bottom:4px">Hilfe</div>' +
    `<div style="color:#475569">Kontext: <b>${topic}</b> — die Detailhilfe ist in der React-UI noch nicht gefüllt.</div>`;
  const close = document.createElement("button");
  close.textContent = "Schließen";
  close.style.cssText =
    "margin-top:10px;padding:6px 12px;border-radius:8px;border:1px solid #e2e8f0;background:#f8fafc;cursor:pointer";
  close.onclick = () => box.remove();
  box.appendChild(close);
  document.body.appendChild(box);
}

/**
 * Untertabs umschalten: alle Panels liegen im DOM, das Original blendet sie
 * über die hidden-Klasse um. Inline-display hält den Zustand auch dann stabil,
 * wenn eine andere Stelle die Klasse neu setzt.
 */
function switchSubViews(view: HTMLElement, btnPrefix: string, panelPrefix: string, key: string): boolean {
  if (!key) return false;
  const wanted = `${panelPrefix}${key}`;
  const panels = [...view.querySelectorAll<HTMLElement>(`[id^="${panelPrefix}"]`)];
  if (!panels.some((el) => el.id === wanted)) return false;
  panels.forEach((el) => {
    const on = el.id === wanted;
    el.classList.toggle("hidden", !on);
    el.style.display = on ? "" : "none";
  });
  view.querySelectorAll<HTMLElement>(`[id^="${btnPrefix}"]`).forEach((btn) => {
    const on = btn.id === `${btnPrefix}${key}`;
    btn.classList.toggle("active-cadre-tab", on);
    btn.classList.toggle("opacity-80", !on);
    btn.classList.toggle("opacity-100", on);
    const wrap = btn.querySelector<HTMLElement>(".tile-icon-wrap");
    wrap?.classList.toggle("active-tile", on);
    const label = btn.querySelector<HTMLElement>(".finance-tab-label, .guardian-tab-label");
    if (label) {
      label.classList.toggle("text-red-600", on);
      label.classList.toggle("font-bold", on);
      label.classList.toggle("text-[var(--muted-foreground)]", !on);
      label.classList.toggle("font-medium", !on);
    }
  });
  return true;
}

const HANDLERS: Record<string, Handler> = {
  openContextHelp: (args) => { showHelp(args[0] || "Ansicht"); return true; },

  /** Favorit umschalten — echter Endpunkt, im Original
   *  POST /api/hermes/profiles/{id}/favorite (agent_profiles.js:300). */
  toggleProfileFavorite: (args) => {
    const id = args[0];
    if (!id) return false;
    fetch(`/api/hermes/profiles/${encodeURIComponent(id)}/favorite`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    })
      .then((r) => toast(r.ok ? `Favorit geändert (${r.status})` : `Favorit fehlgeschlagen (${r.status})`))
      .catch(() => toast("Favorit: Netzwerkfehler"));
    return true;
  },

  /** Bulk-Aktionen im Kanban: Endpunkt ist bekannt
   *  (POST /api/operations/kanban/bulk mit {action, task_ids, payload}),
   *  aber die React-Ansicht hat noch KEINE Auswahl-Checkboxen — deshalb
   *  ehrlich melden statt eine leere Liste zu schicken. */
  executeBulkMove: () => {
    toast("Bulk-Verschieben: Auswahl-UI im Kanban fehlt noch");
    return true;
  },
  executeBulkTag: () => {
    toast("Bulk-Tagging: Auswahl-UI im Kanban fehlt noch");
    return true;
  },
  setItemsTypeFilter: (args, _el, view) => {
    const btn = view.querySelector<HTMLElement>(`#items-subtab-btn-${args[0]}`);
    btn?.click();
    return !!btn;
  },
  /** Untermenüs im System Control Center: die Panels liegen alle im DOM
   *  (#settings-tab-<key>), das Original blendet sie per display um. */
  setSettingsTab: (args) => {
    // Anführungszeichen können aus dem Markup mitkommen (&#x27;…&#x27;)
    const key = (args[0] || "").replace(/['"]/g, "").trim();
    if (!key) return false;
    const modal = document.getElementById("system-settings-modal");
    if (!modal) return false;
    modal.querySelectorAll<HTMLElement>('[id^="settings-tab-"]').forEach((el) => {
      const an = el.id === `settings-tab-${key}`;
      // "block" statt "": das Markup bringt teils eine hidden-Klasse mit,
      // die ein leeres style.display nicht überschreibt.
      el.style.setProperty("display", an ? "block" : "none", "important");
      if (an) el.removeAttribute("hidden");
    });
    modal.querySelectorAll<HTMLElement>('[data-legacy-click^="setSettingsTab"]').forEach((btn) => {
      const active = (btn.getAttribute("data-legacy-click") || "").includes(`'${key}'`);
      btn.style.background = active ? "var(--accent)" : "";
      btn.style.color = active ? "#ffffff" : "";
      btn.style.fontWeight = active ? "700" : "400";
      btn.style.borderColor = active ? "var(--accent)" : "var(--border)";
    });
    return true;
  },

  /** Filter in der Profilliste (aktiv / Favoriten / alle). */
  setProfileTabFilter: (args) => {
    const key = (args[0] || "").replace(/['"]/g, "").trim() || "all";
    window.dispatchEvent(new CustomEvent("archon-profile-filter", { detail: key }));
    document.querySelectorAll<HTMLElement>('[id^="tab-filter-"]').forEach((b) => {
      const an = b.id === `tab-filter-${key}`;
      b.style.background = an ? "var(--accent)" : "";
      b.style.color = an ? "#ffffff" : "";
    });
    return true;
  },

  setLogStreamContainer: (args, _el, view) => {
    const btn = view.querySelector<HTMLElement>(`#logside-btn-${args[0]}`);
    btn?.click();
    return !!btn;
  },

  /**
   * Untertabs in Rechnungswesen: alle Panels stehen im DOM
   * (#finance-view-<key>), das Original blendet sie um. Der generische
   * Klick-Fallback findet hier kein Ziel und bliebe wirkungslos.
   */
  setFinanceSubTab: (args, _el, view) =>
    switchSubViews(view, "finance-subtab-btn-", "finance-view-", args[0] || ""),

  /** Dasselbe für Token Guard (#guard-subview-<key>). */
  setGuardianSubTab: (args, _el, view) =>
    switchSubViews(view, "guard-subtab-btn-", "guard-subview-", args[0] || ""),
};

const DATA_VIEWS = new Set([
  "items", "agent-profiles", "operations", "approval-policies", "addresses",
  "ai-mastermind", "watchdog", "research", "library", "finance", "guardian",
  "log-stream", "inbox", "showroom", "dashboard", "plugins",
]);

/** Tab-Klicks in Ansichten mit eigener Datenkomponente wertet die Komponente
 *  selbst aus (Panels ein-/ausblenden). Der Klickbus darf sie deshalb weder
 *  quittieren noch mit „noch nicht verdrahtet" quittieren — das war für den
 *  Nutzer nicht unterscheidbar von „nichts passiert". */
function istDatenTab(fn: string, viewId: string): boolean {
  return DATA_VIEWS.has(viewId) && /tab/i.test(fn);
}

let installed = false;

export function installLegacyActions() {
  if (installed) return;
  installed = true;
  document.addEventListener(
    "click",
    (ev) => {
      const target = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-legacy-click]");
      if (!target) return;
      const raw = target.getAttribute("data-legacy-click") || "";
      const parsed = parse(raw);
      if (!parsed) return;
      const view = target.closest<HTMLElement>('[id^="view-"]') || document.body;

      const viewId = (view.id || "").replace(/^view-/, "");
      if (istDatenTab(parsed.fn, viewId)) return;

      const direct = HANDLERS[parsed.fn];
      if (direct) {
        const ok = direct(parsed.args, target, view);
        ev.preventDefault();
        if (!ok) toast(`Noch nicht verdrahtet: ${parsed.fn}`);
        return;
      }
      const beforeLen = view.innerHTML.length;
      const beforeScroll = view.scrollTop;
      if (clickLike(view, candidates(parsed.fn, parsed.args[0] || ""), target)) {
        ev.preventDefault();
        // Wirkungsprüfung: ein Klick, der das DOM nicht verändert, ist ein
        // stiller Fehlschlag — sichtbar machen statt als erledigt zählen.
        window.setTimeout(() => {
          const changed =
            view.innerHTML.length !== beforeLen || view.scrollTop !== beforeScroll ||
            !!document.getElementById("archon-legacy-help");
          if (!changed) toast(`${parsed.fn} — Klick ohne Wirkung (noch nicht angeschlossen)`);
        }, 180);
        return;
      }
      if (/^(select|pick)/i.test(parsed.fn) && parsed.args[0] && selectRow(view, parsed.args[0])) {
        ev.preventDefault();
        return;
      }
      if (/^open/i.test(parsed.fn)) {
        window.dispatchEvent(
          new CustomEvent("archon:open-dialog", { detail: { name: parsed.fn, args: parsed.args } }),
        );
        window.setTimeout(() => {
          if (!document.querySelector("[role=dialog]:not(.hidden)")) {
            toast(`${parsed.fn} — kein passender Dialog gefunden`);
          }
        }, 400);
        ev.preventDefault();
        return;
      }
      ev.preventDefault();
      toast(`Noch nicht verdrahtet: ${parsed.fn}`);
      console.info("[legacy-action] offen:", raw);
    },
    true,
  );
}
