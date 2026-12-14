/**
 * CSS-Live-Studio (DS-4/V1) — frei bewegliches Werkzeug-Fenster OHNE Backdrop.
 *
 * Die Seite dahinter bleibt scharf, sichtbar und klickbar. Das Panel kann
 * per Titelzeile verschoben, an der Ziehecke rechts unten in der Größe
 * verändert und eingeklappt werden (Position/Größe in localStorage).
 *
 * Tab „Baustein-Tokens": Regler/Farbpicker für die --ds-*-Tokens wirken
 * sofort live auf :root und werden beim Booten auto-applied.
 * Tab „Erweitertes CSS": Roh-CSS-Entwurf + Laden/Speichern über
 * GET /api/themes und POST /api/themes/{name} + Token-Export.
 * Element-Picker: Hover-Rahmen auf der Seite, Klick zeigt Selektor +
 * Computed Styles und fügt auf Wunsch eine Regel in den Editor ein.
 *
 * Öffnen: Palette-Knopf im Sidebar-Footer oder Alt+S.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, MousePointerClick, RotateCcw, Save, X } from "lucide-react";
import { Button, FormField, Input, Select, Tabs, Textarea, type TabItem } from "@/components/ui";
import {
  DS_TOKEN_DEFS,
  applyTokenOverrides,
  lengthToPx,
  loadTokenOverrides,
  overridesToRootBlock,
  readTokenValue,
  resetTokenOverrides,
  saveTokenOverrides,
  toHexColor,
  type DsTokenDef,
  type TokenOverrides,
} from "@/lib/tokenOverrides";

const DRAFT_KEY = "archon_css_studio_draft";
const STYLE_ID = "archon-css-studio-preview";
const POS_KEY = "archon:css-studio-pos:v1";

type Theme = { name: string; css?: string };
type StudioTab = "tokens" | "css";

const STUDIO_TABS: TabItem<StudioTab>[] = [
  { id: "tokens", label: "Baustein-Tokens" },
  { id: "css", label: "Erweitertes CSS" },
];

const GROUPS = ["Flächen", "Text & Akzent", "Layout & Radien"] as const;

interface PanelPos {
  x: number;
  y: number;
  w: number;
  h: number;
}

function clampPos(p: PanelPos): PanelPos {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.max(320, Math.min(p.w, vw - 16));
  const h = Math.max(240, Math.min(p.h, vh - 16));
  const x = Math.max(8, Math.min(p.x, Math.max(8, vw - w - 8)));
  const y = Math.max(8, Math.min(p.y, Math.max(8, vh - 56)));
  return { x, y, w, h };
}

function defaultPos(): PanelPos {
  const w = 420;
  const h = Math.min(620, window.innerHeight - 32);
  return clampPos({ x: window.innerWidth - w - 16, y: 16, w, h });
}

function loadPos(): PanelPos {
  try {
    const raw = window.localStorage.getItem(POS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<PanelPos>;
      if (typeof p.x === "number" && typeof p.y === "number" && typeof p.w === "number" && typeof p.h === "number") {
        return clampPos({ x: p.x, y: p.y, w: p.w, h: p.h });
      }
    }
  } catch {
    /* Fallback */
  }
  return defaultPos();
}

function savePos(p: PanelPos) {
  try {
    window.localStorage.setItem(POS_KEY, JSON.stringify(p));
  } catch {
    /* optional */
  }
}

function injectCss(css: string) {
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = css;
}

function readDefaults(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const def of DS_TOKEN_DEFS) out[def.name] = readTokenValue(def.name);
  return out;
}

/** Kompakter CSS-Selektor für ein Element (tag#id / tag.klasse, bis 4 Ebenen). */
function buildSelector(el: HTMLElement): string {
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  while (cur && parts.length < 4) {
    let part = cur.tagName.toLowerCase();
    if (cur.id) {
      part += `#${cur.id}`;
      parts.unshift(part);
      break;
    }
    const classes = Array.from(cur.classList)
      .filter((c) => /^[a-zA-Z][a-zA-Z0-9_-]*$/.test(c))
      .slice(0, 2);
    if (classes.length) part += `.${classes.join(".")}`;
    parts.unshift(part);
    cur = cur.parentElement;
  }
  return parts.join(" > ");
}

interface PickedInfo {
  selector: string;
  color: string;
  backgroundColor: string;
  padding: string;
  borderRadius: string;
  fontSize: string;
  fontFamily: string;
}

export function CssLiveStudio({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<StudioTab>("tokens");
  const [overrides, setOverrides] = useState<TokenOverrides>(() => loadTokenOverrides());
  const [defaults, setDefaults] = useState<Record<string, string>>(readDefaults);

  const [css, setCss] = useState("");
  const [themes, setThemes] = useState<Theme[]>([]);
  const [name, setName] = useState("archon-live");
  const [status, setStatus] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState<string | null>(null);

  const [pos, setPos] = useState<PanelPos>(loadPos);
  const [collapsed, setCollapsed] = useState(false);
  const [picker, setPicker] = useState(false);
  const [picked, setPicked] = useState<PickedInfo | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const highlightRef = useRef<HTMLDivElement | null>(null);
  const posRef = useRef(pos);
  posRef.current = pos;

  // Entwurf wiederherstellen und laufend anwenden (wie bisher)
  useEffect(() => {
    const draft = localStorage.getItem(DRAFT_KEY) || "";
    setCss(draft);
    if (draft) injectCss(draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    injectCss(css);
    localStorage.setItem(DRAFT_KEY, css);
  }, [css]);

  // Theme-Liste
  useEffect(() => {
    fetch("/api/themes", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) =>
        setThemes(
          Array.isArray(d?.themes)
            ? d.themes.map((t: unknown) => (typeof t === "string" ? { name: t } : (t as Theme)))
            : [],
        ),
      )
      .catch(() => setThemes([]));
  }, []);

  // Fenster im Viewport halten (Resize/Kleinbildschirm)
  useEffect(() => {
    const onResize = () => setPos((p) => clampPos(p));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Escape: zuerst Picker abbrechen, sonst Studio schließen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (picker) setPicker(false);
      else onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picker, onClose]);

  const startDrag = (e: React.PointerEvent) => {
    if (picker) return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = posRef.current;
    const onMove = (ev: PointerEvent) => {
      setPos(clampPos({ ...orig, x: orig.x + ev.clientX - startX, y: orig.y + ev.clientY - startY }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      savePos(posRef.current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startResize = (e: React.PointerEvent) => {
    if (picker) return;
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = posRef.current;
    const onMove = (ev: PointerEvent) => {
      setPos(clampPos({ ...orig, w: orig.w + ev.clientX - startX, h: orig.h + ev.clientY - startY }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      savePos(posRef.current);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Element-Picker: Hover-Rahmen + Klick fängt Selektor & Computed Styles
  useEffect(() => {
    if (!picker) return;
    const hl = highlightRef.current;
    const inPanel = (el: EventTarget | null) =>
      el instanceof Node && panelRef.current?.contains(el);
    const onMove = (e: MouseEvent) => {
      if (!hl) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || inPanel(el)) {
        hl.style.opacity = "0";
        return;
      }
      const r = el.getBoundingClientRect();
      hl.style.left = `${r.left}px`;
      hl.style.top = `${r.top}px`;
      hl.style.width = `${r.width}px`;
      hl.style.height = `${r.height}px`;
      hl.style.opacity = "1";
    };
    const onClick = (e: MouseEvent) => {
      if (inPanel(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el) return;
      const cs = window.getComputedStyle(el);
      setPicked({
        selector: buildSelector(el),
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        padding: cs.padding,
        borderRadius: cs.borderRadius,
        fontSize: cs.fontSize,
        fontFamily: cs.fontFamily,
      });
      setPicker(false);
      if (hl) hl.style.opacity = "0";
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("click", onClick, true);
      if (hl) hl.style.opacity = "0";
    };
  }, [picker]);

  const insertPickedRule = useCallback(() => {
    if (!picked) return;
    const rule = `${picked.selector} {\n  color: ${picked.color};\n  background-color: ${picked.backgroundColor};\n}`;
    setCss((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${rule}\n` : `${rule}\n`));
    setTab("css");
    setStatus("Regel aus dem Element-Picker in den CSS-Editor eingefügt — anpassen und speichern.");
  }, [picked]);

  const setToken = useCallback((tokenName: string, value: string) => {
    setOverrides((prev) => {
      const next = { ...prev, [tokenName]: value };
      applyTokenOverrides(next);
      saveTokenOverrides(next);
      return next;
    });
  }, []);

  const resetTokens = useCallback(() => {
    resetTokenOverrides();
    setOverrides({});
    setDefaults(readDefaults());
    setStatus("Token-Overrides zurückgesetzt — Standardwerte aktiv");
  }, []);

  const exportTokensToCss = useCallback(() => {
    const block = overridesToRootBlock(loadTokenOverrides());
    if (!block) {
      setStatus("Keine aktiven Token-Overrides zum Exportieren.");
      return;
    }
    setCss((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n/* Token-Overrides aus dem Baustein-Studio */\n${block}\n` : `${block}\n`));
    setStatus("Token-Block in den CSS-Entwurf übernommen.");
  }, []);

  const themeLaden = useCallback(async (wert: string) => {
    if (!wert) return;
    setName(wert);
    try {
      const r = await fetch(`/api/themes/${encodeURIComponent(wert)}`, { headers: { Accept: "application/json" } });
      if (!r.ok) {
        setStatus(`Theme nicht ladbar (${r.status})`);
        return;
      }
      const d = await r.json();
      setCss(d?.css || d?.content || "");
      setStatus(`Theme „${wert}" geladen`);
    } catch {
      setStatus("Theme: Netzwerkfehler");
    }
  }, []);

  const speichern = useCallback(async () => {
    setStatus("speichere …");
    try {
      const r = await fetch(`/api/themes/${encodeURIComponent(name)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ css }),
      });
      const text = r.ok ? `gespeichert als „${name}"` : `Fehler ${r.status}`;
      setStatus(text);
      if (r.ok) setGespeichert(name);
    } catch {
      setStatus("Speichern: Netzwerkfehler");
    }
  }, [css, name]);

  const zuruecksetzen = useCallback(() => {
    setCss("");
    localStorage.removeItem(DRAFT_KEY);
    injectCss("");
    setStatus("CSS-Entwurf zurückgesetzt — Vorschau entfernt");
  }, []);

  const groupedDefs = useMemo(
    () => GROUPS.map((group) => ({ group, defs: DS_TOKEN_DEFS.filter((d) => d.group === group) })),
    [],
  );

  const modifiedCount = Object.keys(overrides).length;
  const statusIsError = status !== null && /Fehler|fehl|nicht/i.test(status);

  const renderColorControl = (def: DsTokenDef) => {
    const effective = overrides[def.name] ?? defaults[def.name] ?? "";
    const hex = toHexColor(effective) ?? "#000000";
    const modified = def.name in overrides;
    return (
      <FormField
        key={def.name}
        label={
          <span className="inline-flex items-center gap-1.5">
            {def.label}
            {modified && <span className="h-1.5 w-1.5 rounded-full bg-[var(--ds-accent)]" title="Überschrieben" aria-label="Überschrieben" />}
          </span>
        }
      >
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={hex}
            aria-label={`${def.label} (Farbwähler)`}
            onChange={(e) => setToken(def.name, e.target.value)}
            className="h-8 w-10 shrink-0 cursor-pointer rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-transparent p-0.5"
          />
          <Input
            value={effective}
            aria-label={`${def.label} (CSS-Wert)`}
            onChange={(e) => setToken(def.name, e.target.value)}
            className="font-mono"
          />
        </div>
      </FormField>
    );
  };

  const renderLengthControl = (def: DsTokenDef) => {
    const effective = overrides[def.name] ?? defaults[def.name] ?? "";
    const px = lengthToPx(effective) ?? def.min ?? 0;
    const modified = def.name in overrides;
    return (
      <FormField
        key={def.name}
        label={
          <span className="inline-flex items-center gap-1.5">
            {def.label}
            {modified && <span className="h-1.5 w-1.5 rounded-full bg-[var(--ds-accent)]" title="Überschrieben" aria-label="Überschrieben" />}
          </span>
        }
      >
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={def.min ?? 0}
            max={def.max ?? 100}
            step={1}
            value={Math.round(px)}
            aria-label={`${def.label} (Regler)`}
            onChange={(e) => setToken(def.name, `${e.target.value}px`)}
            className="min-w-0 flex-1 accent-[var(--ds-accent)]"
          />
          <div className="flex w-24 shrink-0 items-center gap-1">
            <Input
              type="number"
              value={Math.round(px)}
              min={def.min ?? 0}
              max={def.max ?? 100}
              aria-label={`${def.label} (Zahl, px)`}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) setToken(def.name, `${Math.round(n)}px`);
              }}
              className="text-right font-mono"
            />
            <span className="text-[10px] text-[var(--ds-text-muted)]">px</span>
          </div>
        </div>
      </FormField>
    );
  };

  return (
    <>
      <div
        ref={panelRef}
        data-studio-panel
        role="dialog"
        aria-label="CSS-Live-Studio"
        className="fixed flex flex-col overflow-hidden rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-elevated)] text-[var(--ds-text-primary)] shadow-2xl"
        style={{
          left: pos.x,
          top: pos.y,
          width: pos.w,
          height: collapsed ? undefined : pos.h,
          zIndex: 120,
        }}
      >
        <div
          onPointerDown={startDrag}
          className="flex shrink-0 cursor-move touch-none select-none items-center gap-2 border-b border-[var(--ds-border)] px-3 py-2"
        >
          <strong className="text-[11px] font-bold uppercase tracking-wider">CSS-Live-Studio</strong>
          <span className="hidden font-mono text-[10px] text-[var(--ds-text-muted)] sm:inline">Alt+S</span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setPicker((v) => !v)}
            aria-pressed={picker}
            title="Element wählen: Hover-Rahmen auf der Seite, Klick übernimmt Selektor + Styles"
            aria-label="Element wählen"
            className={`cursor-pointer rounded-md p-1.5 transition ${
              picker
                ? "bg-[var(--ds-accent)] text-[var(--ds-on-accent)]"
                : "text-[var(--ds-text-muted)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
            }`}
          >
            <MousePointerClick className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? "Studio ausklappen" : "Studio minimieren"}
            aria-label={collapsed ? "Studio ausklappen" : "Studio minimieren"}
            className="cursor-pointer rounded-md p-1.5 text-[var(--ds-text-muted)] transition hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
          >
            {collapsed ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Studio schließen"
            className="cursor-pointer rounded-md p-1.5 text-[var(--ds-text-muted)] transition hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {!collapsed && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3">
            <Tabs items={STUDIO_TABS} value={tab} onChange={setTab} aria-label="Studio-Bereiche" />

            {picker && (
              <p role="status" className="rounded-[var(--ds-radius-md)] border border-[color-mix(in_srgb,var(--ds-accent)_45%,transparent)] bg-[var(--ds-accent-soft,rgba(239,35,60,0.10))] px-3 py-2 text-[11px] text-[var(--ds-text-secondary)]">
                Element auswählen: über die Seite fahren und klicken (Esc = Abbrechen).
              </p>
            )}

            {picked && (
              <div className="shrink-0 space-y-1.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <code className="min-w-0 truncate font-mono text-[11px] font-semibold text-[var(--ds-text-primary)]">{picked.selector}</code>
                  <button
                    type="button"
                    onClick={() => setPicked(null)}
                    aria-label="Element-Auswahl schließen"
                    className="cursor-pointer rounded p-0.5 text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </div>
                <dl className="grid grid-cols-[110px_1fr] gap-x-2 gap-y-0.5 font-mono text-[10.5px]">
                  <dt className="text-[var(--ds-text-muted)]">color</dt><dd className="truncate">{picked.color}</dd>
                  <dt className="text-[var(--ds-text-muted)]">background</dt><dd className="truncate">{picked.backgroundColor}</dd>
                  <dt className="text-[var(--ds-text-muted)]">padding</dt><dd className="truncate">{picked.padding}</dd>
                  <dt className="text-[var(--ds-text-muted)]">border-radius</dt><dd className="truncate">{picked.borderRadius}</dd>
                  <dt className="text-[var(--ds-text-muted)]">font-size</dt><dd className="truncate">{picked.fontSize}</dd>
                  <dt className="text-[var(--ds-text-muted)]">font-family</dt><dd className="truncate">{picked.fontFamily}</dd>
                </dl>
                <Button size="xs" variant="primary" onClick={insertPickedRule}>
                  Regel in CSS-Editor einfügen
                </Button>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {tab === "tokens" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] leading-snug text-[var(--ds-text-muted)]">
                      Zentrale --ds-*-Tokens ({modifiedCount} überschrieben). Änderungen gelten sofort für alle
                      Bausteine und Views, werden lokal gespeichert und beim nächsten Start angewendet — bis zum
                      Zurücksetzen.
                    </p>
                    <Button variant="secondary" size="sm" onClick={resetTokens} disabled={modifiedCount === 0}>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Auf Standard zurücksetzen
                    </Button>
                  </div>
                  {groupedDefs.map(({ group, defs }) => (
                    <div key={group}>
                      <h4 className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                        {group}
                      </h4>
                      <div className="grid gap-3 md:grid-cols-2">
                        {defs.map((def) => (def.kind === "color" ? renderColorControl(def) : renderLengthControl(def)))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tab === "css" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Select
                      value=""
                      onChange={(e) => void themeLaden(e.target.value)}
                      aria-label="Theme laden"
                      className="min-w-[170px]"
                    >
                      <option value="">Theme laden …</option>
                      {themes.map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.name}
                        </option>
                      ))}
                    </Select>
                    <Input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Theme-Name"
                      aria-label="Theme-Name"
                      className="w-40"
                    />
                    <Button variant="primary" size="sm" onClick={() => void speichern()}>
                      <Save className="h-3.5 w-3.5" />
                      Speichern
                    </Button>
                    <Button variant="secondary" size="sm" onClick={exportTokensToCss} disabled={modifiedCount === 0}>
                      Tokens als :root-Block exportieren
                    </Button>
                    <Button variant="ghost" size="sm" onClick={zuruecksetzen}>
                      CSS-Entwurf zurücksetzen
                    </Button>
                  </div>
                  <Textarea
                    mono
                    value={css}
                    rows={12}
                    onChange={(e) => setCss(e.target.value)}
                    spellCheck={false}
                    placeholder={`/* Live-CSS — gilt sofort, z. B. */\n:root { --accent: #ef233c; }\n#view-artikel .chip { border-radius: 3px; }`}
                    aria-label="Erweitertes CSS (Live-Entwurf)"
                    className="min-h-[240px] resize-y"
                  />
                  <p className="text-[11px] text-[var(--ds-text-muted)]">
                    Vorschau wird sofort angewendet (Entwurf bleibt lokal gespeichert).
                    {gespeichert && <span className="ml-2">Zuletzt gespeichert: {gespeichert}</span>}
                  </p>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--ds-border)] pt-2">
              <span
                role="status"
                className={`font-mono text-[11px] ${statusIsError ? "text-[var(--ds-danger)]" : "text-[var(--ds-text-muted)]"}`}
              >
                {status ?? ""}
              </span>
              <span className="font-mono text-[10px] text-[var(--ds-text-muted)]">ziehen zum Verschieben · Ecke zum Größenändern</span>
            </div>
          </div>
        )}

        {!collapsed && (
          <div
            onPointerDown={startResize}
            aria-hidden
            className="absolute right-0 bottom-0 h-4 w-4 cursor-nwse-resize touch-none opacity-60 hover:opacity-100"
            style={{ clipPath: "polygon(100% 0, 100% 100%, 0 100%)", background: "var(--ds-text-muted)" }}
          />
        )}
      </div>

      <div
        ref={highlightRef}
        aria-hidden
        className="pointer-events-none fixed z-[119] rounded-[2px] border-2 border-[var(--ds-accent)] bg-[rgba(239,35,60,0.08)] opacity-0 transition-[opacity] duration-75"
      />
    </>
  );
}
