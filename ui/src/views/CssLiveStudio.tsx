/**
 * CSS-Live-Studio (DS-4) — Token-Live-Studio auf den zentralen Bausteinen.
 *
 * Tab „Baustein-Tokens": Regler/Farbpicker für die --ds-*-Tokens wirken
 * sofort live auf :root (alle Bausteine + Views ziehen mit) und werden im
 * localStorage persistiert (Boot-Auto-Apply in main.tsx). „Zurücksetzen"
 * entfernt alle Overrides.
 *
 * Tab „Erweitertes CSS": das bisherige Roh-CSS-Feld mit Laden/Speichern
 * über GET /api/themes und POST /api/themes/{name} plus Export der
 * Token-Overrides als :root-Block.
 *
 * Öffnen: Palette-Knopf im Sidebar-Footer oder Alt+S.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { RotateCcw, Save } from "lucide-react";
import { Button, FormField, Input, Modal, Select, Tabs, Textarea, type TabItem } from "@/components/ui";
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

type Theme = { name: string; css?: string };
type StudioTab = "tokens" | "css";

const STUDIO_TABS: TabItem<StudioTab>[] = [
  { id: "tokens", label: "Baustein-Tokens" },
  { id: "css", label: "Erweitertes CSS" },
];

const GROUPS = ["Flächen", "Text & Akzent", "Layout & Radien"] as const;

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

export function CssLiveStudio({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<StudioTab>("tokens");
  const [overrides, setOverrides] = useState<TokenOverrides>(() => loadTokenOverrides());
  const [defaults, setDefaults] = useState<Record<string, string>>(readDefaults);

  const [css, setCss] = useState("");
  const [themes, setThemes] = useState<Theme[]>([]);
  const [name, setName] = useState("archon-live");
  const [status, setStatus] = useState<string | null>(null);
  const [gespeichert, setGespeichert] = useState<string | null>(null);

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
            // API liefert String-Liste (["archon-live"]) — normalisieren, sonst
            // rendert die Option nur „undefined" (leerer Eintrag im Dropdown).
            ? d.themes.map((t: unknown) => (typeof t === "string" ? { name: t } : (t as Theme)))
            : [],
        ),
      )
      .catch(() => setThemes([]));
  }, []);

  const setToken = useCallback(
    (tokenName: string, value: string) => {
      setOverrides((prev) => {
        const next = { ...prev, [tokenName]: value };
        applyTokenOverrides(next);
        saveTokenOverrides(next);
        return next;
      });
    },
    [],
  );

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
    <Modal
      open
      onClose={onClose}
      size="xl"
      title="CSS-Live-Studio"
      subtitle="Alt+S · Token-Änderungen wirken sofort in der ganzen App"
      footer={
        <>
          <span
            role="status"
            className={`mr-auto font-mono text-[11px] ${statusIsError ? "text-[var(--ds-danger)]" : "text-[var(--ds-text-muted)]"}`}
          >
            {status ?? ""}
          </span>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Schließen
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Tabs items={STUDIO_TABS} value={tab} onChange={setTab} aria-label="Studio-Bereiche" />

        {tab === "tokens" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] leading-snug text-[var(--ds-text-muted)]">
                Zentrale --ds-*-Tokens ({modifiedCount} überschrieben). Änderungen gelten sofort für alle
                Bausteine und Views, werden lokal gespeichert und beim nächsten Start automatisch angewendet —
                bis zum Zurücksetzen.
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
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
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
                className="w-44"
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
              rows={14}
              onChange={(e) => setCss(e.target.value)}
              spellCheck={false}
              placeholder={`/* Live-CSS — gilt sofort, z. B. */\n:root { --accent: #4F46E5; }\n#view-artikel .chip { border-radius: 3px; }`}
              aria-label="Erweitertes CSS (Live-Entwurf)"
              className="min-h-[320px] resize-y"
            />
            <p className="text-[11px] text-[var(--ds-text-muted)]">
              Vorschau wird sofort angewendet (Entwurf bleibt lokal gespeichert).
              {gespeichert && <span className="ml-2">Zuletzt gespeichert: {gespeichert}</span>}
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
