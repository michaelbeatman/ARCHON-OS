/**
 * DesignSystemCatalog — Live-Vorschau aller 25 DS-Bausteine (DS-1).
 *
 * Jeder Baustein wird in seinen Varianten gerendert; Modal, ConfirmDialog,
 * Drawer, Switch, Tabs, ActionMenu und Copy-Buttons sind voll interaktiv
 * testbar — im Hell- wie im Dunkel-Modus (Theme-Umschalter oben im Design-Tab).
 */
import { useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  Boxes,
  Check,
  Copy,
  Download,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import {
  ActionMenu,
  Badge,
  Banner,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  CodeBlock,
  ConfirmDialog,
  DataTable,
  Drawer,
  EmptyState,
  FilterBar,
  FilterPill,
  FormField,
  Input,
  KeyValueList,
  KpiStrip,
  KpiTile,
  MarkdownView,
  Modal,
  PageHeader,
  PageShell,
  Select,
  Skeleton,
  SplitPane,
  Switch,
  Tabs,
  Textarea,
  Toolbar,
  type TabItem,
} from "@/components/ui";

function Section({ nr, name, group, hint, children }: { nr: number; name: string; group: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4">
      <div className="mb-3 flex flex-wrap items-baseline gap-2">
        <span className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-accent)]">{group}</span>
        <h5 className="text-sm font-bold text-[var(--ds-text-primary)]">
          {nr}. {name}
        </h5>
        {hint ? <span className="text-xs text-[var(--ds-text-muted)]">— {hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

const DEMO_TABS: TabItem<string>[] = [
  { id: "a", label: "Übersicht" },
  { id: "b", label: "Details", badge: 3 },
  { id: "c", label: "Verlauf" },
];

const MD_SAMPLE = [
  "# Dossier-Titel",
  "Ein Absatz mit **fetter** Betonung, `inline code` und einem [Link](https://example.org).",
  "",
  "- Erster Listenpunkt",
  "- Zweiter Punkt mit **Mut**",
  "",
  "> Ein kurzes Zitat aus dem Vorgang.",
  "",
  "1. Schritt eins",
  "2. Schritt zwei",
].join("\n");

export function DesignSystemCatalog() {
  const [segTab, setSegTab] = useState("a");
  const [underTab, setUnderTab] = useState("a");
  const [tileTab, setTileTab] = useState("a");
  const [pill, setPill] = useState("all");
  const [switchOn, setSwitchOn] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmResult, setConfirmResult] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuAction, setMenuAction] = useState<string | null>(null);
  const [bannerVisible, setBannerVisible] = useState(true);
  const [inputValue, setInputValue] = useState("");

  const rows = useMemo(
    () => [
      { id: "1", name: "Archon Systems GmbH", status: "Aktiv", seats: "12" },
      { id: "2", name: "Muster Bau GmbH", status: "Prüfung", seats: "4" },
      { id: "3", name: "Freelance Studio", status: "Inaktiv", seats: "1" },
    ],
    [],
  );

  return (
    <div data-design-catalog="1" className="space-y-3">
      <p className="text-xs leading-snug text-[var(--ds-text-muted)]">
        Alle 25 Bausteine live — interaktive Elemente (Modal, Dialoge, Drawer, Menü, Schalter, Tabs, Kopieren)
        funktionieren. Theme in Hell/Dunkel/System oben umschalten und die Vorschau erneut betrachten.
      </p>

      {/* Gruppe 1 — Seiten-Rahmen */}
      <Section nr={1} name="PageShell" group="G1 Seiten-Rahmen" hint="fester Header + scrollbarer Body">
        <div className="h-56 overflow-hidden rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
          <PageShell
            padded
            header={
              <div className="border-b border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-4 py-2 text-xs font-semibold">
                PageShell-Kopf (fix)
              </div>
            }
          >
            <p className="text-xs text-[var(--ds-text-secondary)]">
            Der Body scrollt unabhängig vom Kopf. Mit <code className="font-mono font-sans!">padded</code> gilt der
              Seitenabstand <code className="font-mono font-sans!">var(--ds-page-px)</code>; mit <code className="font-mono font-sans!">noScroll</code> verwalten Split-Views ihre Scrollbereiche selbst.
            </p>
            <Skeleton className="mt-3 h-4 w-3/4" />
            <Skeleton className="mt-2 h-4 w-1/2" />
          </PageShell>
        </div>
      </Section>

      <Section nr={2} name="PageHeader" group="G1 Seiten-Rahmen" hint="80px, Trennlinie, Statuspunkt, Hilfe, Tabs, Aktionen">
        <div className="overflow-hidden rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
          <PageHeader
            title="Mission Control"
            subtitle="Alle laufenden Vorgänge auf einen Blick"
            statusDot="success"
            badge={<Badge tone="accent">Live</Badge>}
            helpTitle="Hilfe zu Mission Control"
            onHelp={() => setMenuAction("Hilfe-Klick aus PageHeader")}
            actions={
              <>
                <Button size="sm" variant="secondary"><Download className="h-3.5 w-3.5" /> Export</Button>
                <Button size="sm" variant="primary"><Plus className="h-3.5 w-3.5" /> Neuer Vorgang</Button>
              </>
            }
            tabs={<Tabs variant="underline" items={DEMO_TABS} value={underTab} onChange={setUnderTab} />}
          />
          <p className="p-3 text-xs text-[var(--ds-text-muted)]">
            Aktiver Unter-Tab: <span className="font-mono font-sans!">{underTab}</span>
            {menuAction ? <> · Zuletzt: <span className="font-mono font-sans!">{menuAction}</span></> : null}
          </p>
        </div>
      </Section>

      <Section nr={3} name="SplitPane" group="G1 Seiten-Rahmen" hint="konfigurierbare Breite, unabhängiges Scrollen">
        <div className="h-44 overflow-hidden rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
          <SplitPane
            leftWidth={220}
            left={
              <div className="space-y-2 p-3">
                <p className="text-xs font-semibold">Linke Spalte (220px)</p>
                <p className="text-xs text-[var(--ds-text-muted)]">Eigenständiger Scrollbereich — z. B. Listen- oder Baumansichten.</p>
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-4/5" />
                <Skeleton className="h-6 w-3/5" />
              </div>
            }
            right={
              <div className="space-y-2 p-3">
                <p className="text-xs font-semibold">Rechte Spalte (flexibel)</p>
                <p className="text-xs text-[var(--ds-text-muted)]">Detailbereich. Unterhalb von „lg“ stapeln beide Spalten vertikal.</p>
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            }
          />
        </div>
      </Section>

      <Section nr={4} name="Card" group="G1 Seiten-Rahmen" hint="Header/Title/Description/Content/Footer + Padding">
        <div className="grid gap-3 md:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Vertrag #2026-104</CardTitle>
                <CardDescription>Zuletzt bearbeitet von M. Beispiel</CardDescription>
              </div>
              <Badge tone="success">Bezahlt</Badge>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-[var(--ds-text-secondary)]">Vollständige Card-Komposition mit Kopf, Inhalt und Fußzeile.</p>
            </CardContent>
            <CardFooter>
              <Button size="sm" variant="secondary">Ansehen</Button>
              <Button size="sm" variant="primary">Freigeben</Button>
            </CardFooter>
          </Card>
          <Card padding="md">
            <CardTitle>Kompakte Card</CardTitle>
            <p className="mt-1 text-xs text-[var(--ds-text-secondary)]">
              Mit <span className="font-mono font-sans!">padding=&quot;md&quot;</span> direkt ohne CardContent nutzbar (sm/md/none).
            </p>
          </Card>
        </div>
      </Section>

      {/* Gruppe 2 — Navigation & Filter */}
      <Section nr={5} name="Tabs" group="G2 Navigation" hint="segmented (Standard) · underline · tiles">
        <div className="space-y-3">
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-muted)]">segmented (bisheriger Default)</p>
            <Tabs items={DEMO_TABS} value={segTab} onChange={setSegTab} aria-label="Segmented-Demo" />
            <p className="mt-1 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">Aktiv: {segTab} (Pfeiltasten möglich)</p>
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-muted)]">underline</p>
            <Tabs variant="underline" items={DEMO_TABS} value={underTab} onChange={setUnderTab} aria-label="Underline-Demo" />
          </div>
          <div>
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-muted)]">tiles</p>
            <Tabs
              variant="tiles"
              items={[
                { id: "a", label: "Übersicht", icon: <LayoutGrid className="h-4 w-4" /> },
                { id: "b", label: "Details", icon: <Boxes className="h-4 w-4" />, badge: 3 },
                { id: "c", label: "Verlauf", icon: <Activity className="h-4 w-4" /> },
              ]}
              value={tileTab}
              onChange={setTileTab}
              aria-label="Tiles-Demo"
            />
          </div>
        </div>
      </Section>

      <Section nr={6} name="FilterBar + FilterPill" group="G2 Navigation">
        <div className="overflow-hidden rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
          <FilterBar actions={<Button size="sm" variant="secondary"><Plus className="h-3.5 w-3.5" /> Filter</Button>}>
            <FilterPill active={pill === "all"} onClick={() => setPill("all")} count={12}>Alle</FilterPill>
            <FilterPill active={pill === "open"} onClick={() => setPill("open")} count={5}>Offen</FilterPill>
            <FilterPill active={pill === "done"} onClick={() => setPill("done")}>Erledigt</FilterPill>
          </FilterBar>
          <p className="p-3 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">Aktiv: {pill}</p>
        </div>
      </Section>

      <Section nr={7} name="Toolbar" group="G2 Navigation" hint="left/right, Trennlinie, Compact">
        <div className="overflow-hidden rounded-[var(--ds-radius-md)] border border-[var(--ds-border)]">
          <Toolbar
            compact
            left={
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                <Search className="h-3.5 w-3.5 text-[var(--ds-text-muted)]" /> Suchleiste links
              </span>
            }
            right={
              <>
                <Button size="sm" variant="ghost">Zurücksetzen</Button>
                <Button size="sm" variant="primary">Anwenden</Button>
              </>
            }
          />
          <p className="p-3 text-xs text-[var(--ds-text-muted)]">Toolbar im Compact-Modus mit Trennlinie unten.</p>
        </div>
      </Section>

      {/* Gruppe 3 — Formulare */}
      <Section nr={8} name="Button" group="G3 Formulare" hint="Varianten × Größen inkl. icon">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary">Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button variant="success">Success</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="xs">XS</Button>
            <Button size="sm">SM</Button>
            <Button size="md">MD</Button>
            <Button size="icon" variant="primary" aria-label="Hinzufügen"><Plus className="h-4 w-4" /></Button>
            <Button size="icon" aria-label="Bearbeiten"><Pencil className="h-4 w-4" /></Button>
            <Button disabled>Deaktiviert</Button>
          </div>
        </div>
      </Section>

      <Section nr={9} name="Input" group="G3 Formulare">
        <div className="grid gap-2 md:grid-cols-2">
          <Input value={inputValue} onChange={(e) => setInputValue(e.target.value)} placeholder="Normaler Input" />
          <Input leadingIcon={<Search className="h-3.5 w-3.5" />} placeholder="Mit Leading-Icon" />
          <Input disabled placeholder="Deaktiviert" />
          <Input value={inputValue} readOnly placeholder={`Wert: ${inputValue || "—"}`} />
        </div>
      </Section>

      <Section nr={10} name="Textarea" group="G3 Formulare" hint="mono optional">
        <div className="grid gap-2 md:grid-cols-2">
          <Textarea placeholder="Mehrzeiliger Text …" rows={3} />
          <Textarea mono placeholder={'{\n  "mono": true\n}'} rows={3} />
        </div>
      </Section>

      <Section nr={11} name="Select" group="G3 Formulare">
        <Select defaultValue="crm" className="w-56">
          <option value="crm">CRM Standard</option>
          <option value="slate">Modern Slate</option>
          <option value="obsidian">Archon Obsidian</option>
        </Select>
      </Section>

      <Section nr={12} name="Switch" group="G3 Formulare" hint="role=switch, klickbar auf Label">
        <div className="flex flex-wrap gap-x-8 gap-y-3">
          <Switch checked={switchOn} onCheckedChange={setSwitchOn} label="Live-Daten aktiv" description="Aktualisiert die Ansicht automatisch." />
          <Switch checked={false} onCheckedChange={() => undefined} label="Deaktiviert (aus)" description="Nicht schaltbar." disabled />
        </div>
        <p className="mt-2 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">Zustand: {switchOn ? "an" : "aus"}</p>
      </Section>

      <Section nr={13} name="FormField" group="G3 Formulare" hint="label · hint · error · required">
        <div className="grid gap-3 md:grid-cols-3">
          <FormField label="Anzeigename" htmlFor="ds-f1" hint="Wird in der Sidebar gezeigt." required>
            <Input id="ds-f1" placeholder="z. B. Archon Admin" />
          </FormField>
          <FormField label="E-Mail" htmlFor="ds-f2" error="Bitte eine gültige E-Mail eintragen." required>
            <Input id="ds-f2" defaultValue="kein-at-zeichen" />
          </FormField>
          <FormField label="Notiz" htmlFor="ds-f3">
            <Textarea id="ds-f3" rows={2} placeholder="Optional …" />
          </FormField>
        </div>
      </Section>

      {/* Gruppe 4 — Daten & Status */}
      <Section nr={14} name="KpiTile + KpiStrip" group="G4 Daten & Status" hint="responsives Grid für 2–5 Tiles">
        <KpiStrip>
          <KpiTile label="Offene Vorgänge" value="128" hint="+4 heute" icon={<Activity className="h-3.5 w-3.5" />} />
          <KpiTile label="Aktive Agenten" value="7" hint="2 im Gespräch" icon={<Users className="h-3.5 w-3.5" />} />
          <KpiTile label="Umsatz Monat" value="48.200 €" hint="Ziel: 55.000 €" />
        </KpiStrip>
      </Section>

      <Section nr={15} name="DataTable" group="G4 Daten & Status">
        <DataTable
          columns={[
            { key: "name", header: "Gesellschaft", render: (r) => <span className="font-medium">{r.name}</span> },
            { key: "status", header: "Status", render: (r) => <Badge tone={r.status === "Aktiv" ? "success" : r.status === "Prüfung" ? "warning" : "neutral"}>{r.status}</Badge> },
            { key: "seats", header: "Plätze", render: (r) => <span className="font-mono font-sans!">{r.seats}</span> },
          ]}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={(r) => setMenuAction(`Zeile geklickt: ${r.name}`)}
        />
        {menuAction ? <p className="mt-2 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{menuAction}</p> : null}
      </Section>

      <Section nr={16} name="Badge" group="G4 Daten & Status">
        <div className="flex flex-wrap gap-2">
          <Badge tone="neutral">Neutral</Badge>
          <Badge tone="success">Erfolg</Badge>
          <Badge tone="warning">Warnung</Badge>
          <Badge tone="danger">Fehler</Badge>
          <Badge tone="info">Info</Badge>
          <Badge tone="accent">Akzent</Badge>
        </div>
      </Section>

      <Section nr={17} name="Banner" group="G4 Daten & Status" hint="Töne · Titel · Aktion · Dismiss (deckt 503-Admin-Hinweise ab)">
        <div className="space-y-2">
          <Banner tone="info" title="Synchrondienst läuft" description="Letzter Abgleich vor 2 Minuten erfolgreich." />
          <Banner tone="success" title="Gespeichert" description="Änderungen wurden übernommen." action={<Button size="xs" variant="secondary">Ansehen</Button>} />
          <Banner tone="warning" title="Admin-Session erforderlich" description="In dieser Umgebung (503) steht die Funktion nur mit Admin-Session bereit." />
          <Banner tone="danger" title="Fehler beim Laden" description="Bitte später erneut versuchen." onDismiss={() => undefined} />
          {bannerVisible ? (
            <Banner tone="info" title="Schließbarer Hinweis" description="Mit onDismiss — Klick auf das × entfernt ihn." onDismiss={() => setBannerVisible(false)} />
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setBannerVisible(true)}>Hinweis zurückholen</Button>
          )}
        </div>
      </Section>

      <Section nr={18} name="EmptyState" group="G4 Daten & Status">
        <EmptyState
          icon={<Boxes className="h-5 w-5" />}
          title="Keine Vorgänge gefunden"
          description="Sobald Daten vorhanden sind, erscheinen sie hier. Filter zurücksetzen oder neuen Vorgang anlegen."
          action={<Button size="sm" variant="primary"><Plus className="h-3.5 w-3.5" /> Neuer Vorgang</Button>}
        />
      </Section>

      <Section nr={19} name="Skeleton" group="G4 Daten & Status">
        <div className="space-y-2">
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </Section>

      {/* Gruppe 5 — Overlays & Inhalt */}
      <Section nr={20} name="Modal" group="G5 Overlays & Inhalt" hint="Backdrop · Esc · Titel · Footer · sm–2xl">
        <Button variant="primary" onClick={() => setModalOpen(true)}>Modal öffnen</Button>
        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          size="md"
          title="Beispiel-Modal"
          subtitle="size=md · Esc oder Backdrop schließt"
          footer={
            <>
              <Button variant="secondary" size="sm" onClick={() => setModalOpen(false)}>Schließen</Button>
              <Button variant="primary" size="sm" onClick={() => setModalOpen(false)}><Check className="h-3.5 w-3.5" /> Fertig</Button>
            </>
          }
        >
          <p className="text-xs leading-relaxed text-[var(--ds-text-secondary)]">
            Zentraler Dialog mit Kopf (Titel + Untertitel + ×), scrollbarer Mitte und Footer-Aktionen.
            Größen: sm · md · lg · xl · 2xl.
          </p>
        </Modal>
      </Section>

      <Section nr={21} name="ConfirmDialog" group="G5 Overlays & Inhalt" hint="tone default/danger · async loading">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => { setConfirmOpen(true); }}>Löschen bestätigen</Button>
          {confirmResult ? <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{confirmResult}</span> : null}
        </div>
        <ConfirmDialog
          open={confirmOpen}
          onClose={() => setConfirmOpen(false)}
          title="Vorgang wirklich löschen?"
          description="Diese Aktion kann nicht rückgängig gemacht werden. Der Vorgang wird endgültig entfernt."
          confirmLabel="Endgültig löschen"
          tone="danger"
          onConfirm={async () => {
            await new Promise((r) => window.setTimeout(r, 700));
            setConfirmOpen(false);
            setConfirmResult("Bestätigt (Demo) — Löschvorgang würde jetzt laufen.");
          }}
        />
      </Section>

      <Section nr={22} name="Drawer" group="G5 Overlays & Inhalt" hint="rechter Slide-Over · Esc/Backdrop">
        <Button variant="secondary" onClick={() => setDrawerOpen(true)}>Drawer öffnen</Button>
        <Drawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          title="Vorgang #2026-104"
          subtitle="Detailansicht im Slide-Over"
          footer={
            <>
              <Button variant="secondary" size="sm" onClick={() => setDrawerOpen(false)}>Schließen</Button>
              <Button variant="primary" size="sm" onClick={() => setDrawerOpen(false)}>Speichern</Button>
            </>
          }
        >
          <p className="text-xs leading-relaxed text-[var(--ds-text-secondary)]">
            Einheitlicher rechter Slide-Over mit Titel, Untertitel, Scroll-Body und optionalem Footer —
            z. B. für Detail- und Bearbeitungsansichten. Schließen per ×, Backdrop oder Escape.
          </p>
          <Skeleton className="mt-3 h-4 w-full" />
          <Skeleton className="mt-2 h-4 w-2/3" />
        </Drawer>
      </Section>

      <Section nr={23} name="MarkdownView" group="G5 Overlays & Inhalt" hint="zentralisiert · React-Elemente statt HTML">
        <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-page)] p-3">
          <MarkdownView text={MD_SAMPLE} />
        </div>
      </Section>

      <Section nr={24} name="KeyValueList" group="G5 Overlays & Inhalt" hint="mono + Copy-Button">
        <KeyValueList
          items={[
            { label: "Vorgang", value: "#2026-104" },
            { label: "Session-ID", value: "9f2c…a41d (gekürzt)", mono: true, copyValue: "9f2c51aa41d7beef03c9d44f1a72b8e0" },
            { label: "Speicherort", value: "/data/archon/vault/vorgang-104.md", mono: true, copyValue: "/data/archon/vault/vorgang-104.md" },
            { label: "Status", value: <Badge tone="warning">Prüfung</Badge> },
          ]}
        />
      </Section>

      <Section nr={25} name="CodeBlock + ActionMenu" group="G5 Overlays & Inhalt" hint="Copy-Buttons · Dropdown mit Outside-Click/Esc">
        <div className="grid gap-3 lg:grid-cols-2">
          <CodeBlock
            title="einstellungen.json"
            language="json"
            code={'{\n  "theme": "system",\n  "live_daten": true,\n  "max_sitzungen": 5\n}'}
          />
          <div className="flex h-full flex-col gap-2">
            <div className="flex items-center gap-2">
              <ActionMenu
                trigger={
                  <Button variant="secondary" size="sm" aria-label="Aktionen">
                    <MoreHorizontal className="h-4 w-4" /> Aktionen
                  </Button>
                }
                items={[
                  { label: "Bearbeiten", icon: <Pencil className="h-3.5 w-3.5" />, onClick: () => setMenuAction("Aktion: Bearbeiten") },
                  { label: "Kopieren", icon: <Copy className="h-3.5 w-3.5" />, onClick: () => setMenuAction("Aktion: Kopieren") },
                  { divider: true, label: "" },
                  { label: "Endgültig löschen", icon: <Trash2 className="h-3.5 w-3.5" />, danger: true, onClick: () => setMenuAction("Aktion: Löschen") },
                ]}
              />
              {menuAction ? <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">{menuAction}</span> : null}
            </div>
            <p className="text-xs text-[var(--ds-text-muted)]">
              Menü schließt bei Klick außerhalb oder Escape. CodeBlock kopiert per Kopfzeilen-Knopf in die Zwischenablage.
            </p>
            <CodeBlock language="yaml" code={"theme: system\nlive_daten: true\nmax_sitzungen: 5"} />
          </div>
        </div>
      </Section>
    </div>
  );
}
