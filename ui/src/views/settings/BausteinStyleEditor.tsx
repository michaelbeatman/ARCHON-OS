/**
 * BausteinStyleEditor — Direkte Live-Bearbeitung aller 25 echten UI-Bausteine
 * im BAUSTEIN-DESIGN-SYSTEM inkl. echter Live-Beispiel-Vorschau des gewählten Bausteins.
 *
 * Alle 25 Selektoren sind 1:1 gegen die echten `.os-*`-Klassen in `ui/src/components/ui/*.tsx`
 * verifiziert und schreiben über `elementRules` (100 % synchron mit dem CSS-Live-Studio).
 */
import { useEffect, useState, type ReactNode } from "react";
import { RotateCcw, Search } from "lucide-react";
import {
  Badge,
  Banner,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CodeBlock,
  DataTable,
  EmptyState,
  FilterBar,
  FilterPill,
  FormField,
  Input,
  KeyValueList,
  KpiTile,
  MarkdownView,
  Select,
  Skeleton,
  Switch,
  Tabs,
  Textarea,
  Toolbar,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { applyElementRules, loadElementRules, saveElementRules, type ElementRules } from "@/lib/elementRules";

interface BausteinSpec {
  id: string;
  label: string;
  selector: string;
  group: "Flächen & Status" | "Formulare & Aktionen" | "Navigation & Layout" | "Daten & Inhalte" | "Overlays & Feedback";
}

export const ALL_25_BAUSTEINE: ReadonlyArray<BausteinSpec> = [
  // 1. Flächen & Status (5)
  { id: "card", label: "Card / Karte", selector: ".os-card", group: "Flächen & Status" },
  { id: "kpi-tile", label: "KpiTile", selector: ".os-kpi-tile", group: "Flächen & Status" },
  { id: "kpi-strip", label: "KpiStrip", selector: ".os-kpi-strip", group: "Flächen & Status" },
  { id: "banner", label: "Banner", selector: ".os-banner", group: "Flächen & Status" },
  { id: "badge", label: "Badge", selector: ".os-badge", group: "Flächen & Status" },
  // 2. Formulare & Aktionen (6)
  { id: "button", label: "Button", selector: ".os-btn", group: "Formulare & Aktionen" },
  { id: "input", label: "Input", selector: ".os-input", group: "Formulare & Aktionen" },
  { id: "textarea", label: "Textarea", selector: ".os-textarea", group: "Formulare & Aktionen" },
  { id: "select", label: "Select", selector: ".os-select", group: "Formulare & Aktionen" },
  { id: "switch", label: "Switch", selector: ".os-switch", group: "Formulare & Aktionen" },
  { id: "form-field", label: "FormField", selector: ".os-form-field", group: "Formulare & Aktionen" },
  // 3. Navigation & Layout (5)
  { id: "tabs", label: "Tabs", selector: ".os-tab", group: "Navigation & Layout" },
  { id: "filter-pill", label: "FilterPill", selector: ".os-filter-pill", group: "Navigation & Layout" },
  { id: "toolbar", label: "Toolbar", selector: ".os-toolbar", group: "Navigation & Layout" },
  { id: "page-header", label: "PageHeader", selector: ".os-page-header", group: "Navigation & Layout" },
  { id: "split-pane", label: "SplitPane", selector: ".os-split-pane", group: "Navigation & Layout" },
  // 4. Daten & Inhalte (5)
  { id: "data-table", label: "DataTable", selector: ".os-table", group: "Daten & Inhalte" },
  { id: "kv-list", label: "KeyValueList", selector: ".os-kv-list", group: "Daten & Inhalte" },
  { id: "code-block", label: "CodeBlock", selector: ".os-code-block", group: "Daten & Inhalte" },
  { id: "markdown", label: "MarkdownView", selector: ".os-markdown", group: "Daten & Inhalte" },
  { id: "empty-state", label: "EmptyState", selector: ".os-empty-state", group: "Daten & Inhalte" },
  // 5. Overlays & Feedback (4)
  { id: "modal", label: "Modal", selector: ".os-modal", group: "Overlays & Feedback" },
  { id: "drawer", label: "Drawer", selector: ".os-drawer", group: "Overlays & Feedback" },
  { id: "action-menu", label: "ActionMenu", selector: ".os-action-menu-panel", group: "Overlays & Feedback" },
  { id: "skeleton", label: "Skeleton", selector: ".os-skeleton", group: "Overlays & Feedback" },
];

const GROUPS: ReadonlyArray<BausteinSpec["group"]> = [
  "Flächen & Status",
  "Formulare & Aktionen",
  "Navigation & Layout",
  "Daten & Inhalte",
  "Overlays & Feedback",
];

const SHADOW_PRESETS = [
  { label: "Standard", value: "" },
  { label: "Kein Schatten", value: "none" },
  { label: "Fein", value: "0 1px 3px rgba(15, 23, 42, 0.08)" },
  { label: "Mittel", value: "0 6px 18px -4px rgba(15, 23, 42, 0.14)" },
  { label: "Stark", value: "0 14px 32px -6px rgba(15, 23, 42, 0.22)" },
];

function parsePx(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const m = /(-?\d+(?:\.\d+)?)/.exec(raw);
  return m ? Math.round(Number(m[1])) : fallback;
}

function LiveBausteinPreview({ id, demoTab, setDemoTab, demoSwitch, setDemoSwitch }: {
  id: string;
  demoTab: string;
  setDemoTab: (v: string) => void;
  demoSwitch: boolean;
  setDemoSwitch: (v: boolean) => void;
}): ReactNode {
  switch (id) {
    case "card":
      return (
        <Card className="max-w-sm">
          <CardHeader>
            <CardTitle>Beispiel-Karte (Card)</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--ds-text-secondary)]">
            Alle Karten in Archon OS nutzen `.os-card` und reagieren live auf deine Regler.
          </CardContent>
        </Card>
      );
    case "kpi-tile":
    case "kpi-strip":
      return (
        <div className="os-kpi-strip grid grid-cols-2 gap-2">
          <KpiTile label="Aktive Aufgaben" value="14" hint="+3 heute" />
          <KpiTile label="Erfolgsquote" value="98 %" hint="Letzte 7 Tage" />
        </div>
      );
    case "banner":
      return <Banner tone="info" title="Hinweis-Banner">Dieser Banner zeigt Status- und Systemmeldungen.</Banner>;
    case "badge":
      return (
        <div className="flex flex-wrap gap-2">
          <Badge tone="neutral">Standard</Badge>
          <Badge tone="accent">Aktiv</Badge>
          <Badge tone="success">Valide</Badge>
          <Badge tone="warning">Warnung</Badge>
          <Badge tone="danger">Fehler</Badge>
        </div>
      );
    case "button":
      return (
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm">Primär-Button</Button>
          <Button variant="secondary" size="sm">Sekundär</Button>
          <Button variant="ghost" size="sm">Ghost</Button>
        </div>
      );
    case "input":
      return <Input placeholder="Beispiel-Eingabefeld (.os-input)…" leadingIcon={<Search className="h-3.5 w-3.5" />} />;
    case "textarea":
      return <Textarea rows={2} defaultValue="Mehrzeiliges Textfeld (.os-textarea)" />;
    case "select":
      return (
        <Select defaultValue="a">
          <option value="a">Option A (.os-select)</option>
          <option value="b">Option B</option>
        </Select>
      );
    case "switch":
      return (
        <Switch
          checked={demoSwitch}
          onCheckedChange={setDemoSwitch}
          label={demoSwitch ? "Aktiviert" : "Deaktiviert"}
        />
      );
    case "form-field":
      return (
        <FormField label="Beispiel-FormField" hint="Hilfetext unter dem Eingabefeld">
          <Input placeholder="Wert eingeben…" />
        </FormField>
      );
    case "tabs":
      return (
        <Tabs
          items={[
            { id: "one", label: "Übersicht" },
            { id: "two", label: "Details" },
            { id: "three", label: "Verlauf" },
          ]}
          value={demoTab}
          onChange={setDemoTab}
        />
      );
    case "filter-pill":
      return (
        <FilterBar>
          <FilterPill active>Alle</FilterPill>
          <FilterPill>Aktiv</FilterPill>
          <FilterPill>Archiviert</FilterPill>
        </FilterBar>
      );
    case "toolbar":
      return (
        <Toolbar>
          <Button size="xs" variant="primary">Neu</Button>
          <Button size="xs" variant="secondary">Export</Button>
        </Toolbar>
      );
    case "page-header":
      return (
        <div className="os-page-header rounded-lg border border-[var(--ds-border)] p-3">
          <div className="text-sm font-bold">Beispiel PageHeader</div>
          <div className="text-[11px] text-[var(--ds-text-muted)]">Untertitel der Ansicht</div>
        </div>
      );
    case "split-pane":
      return (
        <div className="os-split-pane grid grid-cols-2 gap-2 rounded-lg border border-[var(--ds-border)] p-2 text-xs">
          <div className="rounded bg-[var(--ds-bg-subtle)] p-2">Linke Spalte</div>
          <div className="rounded bg-[var(--ds-bg-subtle)] p-2">Rechte Spalte</div>
        </div>
      );
    case "data-table":
      return (
        <DataTable
          columns={[
            { key: "name", header: "Baustein", render: (r) => r.name },
            { key: "status", header: "Status", render: (r) => <Badge tone="success">{r.status}</Badge> },
          ]}
          rows={[
            { id: "1", name: "FFmpeg", status: "aktiv" },
            { id: "2", name: "OpenCode", status: "aktiv" },
          ]}
          rowKey={(r) => r.id}
        />
      );
    case "kv-list":
      return (
        <KeyValueList
          items={[
            { label: "Standard", value: "ARCX v1.1" },
            { label: "Modus", value: "Lokal / Zero-Egress" },
          ]}
        />
      );
    case "code-block":
      return <CodeBlock code={`{\n  "id": "ffmpeg-transcode",\n  "enabled": true\n}`} language="json" />;
    case "markdown":
      return <MarkdownView text={"**MarkdownView**: Unterstützt *Formatierung*, `Code` und Listen."} />;
    case "empty-state":
      return <EmptyState title="Noch keine Einträge" description="Beispiel für leere Ansichten (.os-empty-state)." />;
    case "modal":
      return (
        <div className="os-modal rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3 shadow-md">
          <div className="text-xs font-bold">Modal-Vorschau (.os-modal)</div>
          <p className="mt-1 text-[11px] text-[var(--ds-text-muted)]">Wirkt live auf alle Dialog-Fenster.</p>
        </div>
      );
    case "drawer":
      return (
        <div className="os-drawer rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3 shadow-md">
          <div className="text-xs font-bold">Drawer-Vorschau (.os-drawer)</div>
          <p className="mt-1 text-[11px] text-[var(--ds-text-muted)]">Wirkt live auf alle Seiten-Drawer.</p>
        </div>
      );
    case "action-menu":
      return (
        <div className="os-action-menu-panel inline-flex flex-col gap-1 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2 text-xs shadow-sm">
          <span className="px-2 py-0.5">Bearbeiten</span>
          <span className="px-2 py-0.5 text-rose-600">Löschen</span>
        </div>
      );
    case "skeleton":
      return (
        <div className="space-y-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-full" />
        </div>
      );
    default:
      return null;
  }
}

export function BausteinStyleEditor() {
  const [rules, setRules] = useState<ElementRules>(() => loadElementRules());
  const [selectedId, setSelectedId] = useState<string>("card");
  const [demoTab, setDemoTab] = useState("one");
  const [demoSwitch, setDemoSwitch] = useState(true);

  useEffect(() => {
    applyElementRules(rules);
  }, [rules]);

  const active: BausteinSpec = ALL_25_BAUSTEINE.find((b) => b.id === selectedId) ?? {
    id: "card",
    label: "Card / Karte",
    selector: ".os-card",
    group: "Flächen & Status",
  };
  const props = rules[active.selector] ?? {};

  const setProp = (prop: string, value: string) => {
    setRules((prev) => {
      const next: ElementRules = { ...prev };
      const cur = { ...(next[active.selector] ?? {}) };
      if (!value) {
        delete cur[prop];
      } else {
        cur[prop] = value;
      }
      if (Object.keys(cur).length === 0) {
        delete next[active.selector];
      } else {
        next[active.selector] = cur;
      }
      saveElementRules(next);
      return next;
    });
  };

  const resetCurrent = () => {
    setRules((prev) => {
      const next = { ...prev };
      delete next[active.selector];
      saveElementRules(next);
      return next;
    });
  };

  const resetAll25 = () => {
    setRules((prev) => {
      const next = { ...prev };
      for (const b of ALL_25_BAUSTEINE) delete next[b.selector];
      saveElementRules(next);
      return next;
    });
  };

  const modifiedCount = ALL_25_BAUSTEINE.filter((b) => {
    const r = rules[b.selector];
    return Boolean(r && Object.keys(r).length > 0);
  }).length;

  return (
    <div className="grid gap-3 p-3 lg:grid-cols-12" data-testid="baustein-25-editor">
      {/* Linke Spalte: Alle 25 echten Bausteine in 5 Gruppen */}
      <div className="space-y-3 lg:col-span-5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
            Alle 25 Bausteine einzeln wählen
          </span>
          {modifiedCount > 0 && (
            <Button size="xs" variant="ghost" onClick={resetAll25}>
              <RotateCcw className="h-3 w-3" aria-hidden />
              Alle ({modifiedCount}) zurücksetzen
            </Button>
          )}
        </div>

        <div className="max-h-[440px] space-y-2.5 overflow-y-auto pr-1">
          {GROUPS.map((grp) => (
            <div key={grp} className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ds-text-muted)]">
                {grp}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_25_BAUSTEINE.filter((b) => b.group === grp).map((b) => {
                  const isSel = b.id === active.id;
                  const rule = rules[b.selector];
                  const isMod = Boolean(rule && Object.keys(rule).length > 0);
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedId(b.id)}
                      data-testid={`baustein-select-${b.id}`}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--ds-radius-md)] border px-2 py-1 text-[11px] font-medium transition",
                        isSel
                          ? "border-[var(--ds-accent)] bg-[var(--accent-soft)] text-[var(--ds-accent)]"
                          : "border-[var(--ds-border)] bg-[var(--ds-bg-page)] text-[var(--ds-text-secondary)] hover:border-[var(--ds-border-strong)] hover:text-[var(--ds-text-primary)]",
                      )}
                    >
                      <span>{b.label}</span>
                      {isMod && <span className="h-1.5 w-1.5 rounded-full bg-[var(--ds-accent)]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Rechte Spalte: Echte Live-Vorschau + Regler genau für diesen Baustein */}
      <div className="space-y-3 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-3 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ds-border)] pb-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[var(--ds-text-primary)]">{active.label}</span>
            <Badge tone="neutral" className="font-mono text-[10px]">
              {active.selector}
            </Badge>
          </div>
          {Object.keys(props).length > 0 && (
            <Button size="xs" variant="ghost" onClick={resetCurrent}>
              <RotateCcw className="h-3 w-3" aria-hidden />
              Baustein zurücksetzen
            </Button>
          )}
        </div>

        {/* Live-Beispiel des ausgewählten Bausteins */}
        <div className="rounded-[var(--ds-radius-md)] border border-dashed border-[var(--ds-border-strong)] bg-[var(--ds-bg-subtle)]/40 p-3">
          <div className="mb-2 font-mono text-[9.5px] uppercase tracking-wider text-[var(--ds-text-muted)]">
            Live-Beispiel ({active.selector})
          </div>
          <LiveBausteinPreview
            id={active.id}
            demoTab={demoTab}
            setDemoTab={setDemoTab}
            demoSwitch={demoSwitch}
            setDemoSwitch={setDemoSwitch}
          />
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <label className="flex items-center justify-between gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-[var(--ds-text-primary)]">Hintergrund</span>
            <input
              type="color"
              value={props["background-color"]?.startsWith("#") ? props["background-color"] : "#ffffff"}
              onChange={(e) => setProp("background-color", e.target.value)}
              className="h-6 w-8 cursor-pointer rounded border border-[var(--ds-border)] bg-transparent p-0.5"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-[var(--ds-text-primary)]">Textfarbe</span>
            <input
              type="color"
              value={props["color"]?.startsWith("#") ? props["color"] : "#0f172a"}
              onChange={(e) => setProp("color", e.target.value)}
              className="h-6 w-8 cursor-pointer rounded border border-[var(--ds-border)] bg-transparent p-0.5"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-[var(--ds-text-primary)]">Rahmenfarbe</span>
            <input
              type="color"
              value={props["border-color"]?.startsWith("#") ? props["border-color"] : "#e2e8f0"}
              onChange={(e) => setProp("border-color", e.target.value)}
              className="h-6 w-8 cursor-pointer rounded border border-[var(--ds-border)] bg-transparent p-0.5"
            />
          </label>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <label className="flex flex-col gap-1 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-2">
            <div className="flex justify-between text-[11px]">
              <span>Eckenradius</span>
              <span className="font-mono text-[10px] text-[var(--ds-text-muted)]">
                {props["border-radius"] || "Standard"}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={28}
              value={parsePx(props["border-radius"], 10)}
              onChange={(e) => setProp("border-radius", `${e.target.value}px`)}
              className="w-full accent-[var(--ds-accent)]"
            />
          </label>

          <label className="flex flex-col gap-1 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-2">
            <div className="flex justify-between text-[11px]">
              <span>Rahmenstärke</span>
              <span className="font-mono text-[10px] text-[var(--ds-text-muted)]">
                {props["border-width"] || "Standard"}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={4}
              value={parsePx(props["border-width"], 1)}
              onChange={(e) => setProp("border-width", `${e.target.value}px`)}
              className="w-full accent-[var(--ds-accent)]"
            />
          </label>

          <label className="flex flex-col gap-1 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-2">
            <div className="flex justify-between text-[11px]">
              <span>Innenabstand (Padding)</span>
              <span className="font-mono text-[10px] text-[var(--ds-text-muted)]">
                {props["padding"] || "Standard"}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={32}
              value={parsePx(props["padding"], 12)}
              onChange={(e) => setProp("padding", `${e.target.value}px`)}
              className="w-full accent-[var(--ds-accent)]"
            />
          </label>

          <label className="flex flex-col gap-1 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-2">
            <div className="flex justify-between text-[11px]">
              <span>Schriftgröße</span>
              <span className="font-mono text-[10px] text-[var(--ds-text-muted)]">
                {props["font-size"] || "Standard"}
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={22}
              value={parsePx(props["font-size"], 13)}
              onChange={(e) => setProp("font-size", `${e.target.value}px`)}
              className="w-full accent-[var(--ds-accent)]"
            />
          </label>
        </div>

        <div className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ds-text-muted)]">
            Schatten (Box-Shadow)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {SHADOW_PRESETS.map((sp) => (
              <button
                key={sp.label}
                type="button"
                onClick={() => setProp("box-shadow", sp.value)}
                className={cn(
                  "cursor-pointer rounded-[var(--ds-radius-md)] border px-2.5 py-1 text-[11px] transition",
                  (props["box-shadow"] || "") === sp.value
                    ? "border-[var(--ds-accent)] bg-[var(--accent-soft)] text-[var(--ds-accent)] font-semibold"
                    : "border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-secondary)]",
                )}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
