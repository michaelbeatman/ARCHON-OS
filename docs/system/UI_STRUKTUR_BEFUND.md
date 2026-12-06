# Befund: Warum die Unter-Ansichten nicht auffielen

Stand 04.12.2026. Alle Zahlen im Browser gemessen (1600×1000), nicht geschätzt.

## Kurzfassung

Die klassische UI hat **keinen einheitlichen Vertrag für Unter-Ansichten**. Es gibt drei
verschiedene Muster, und nur eines davon hinterlässt Spuren im DOM, die man beim Extrahieren
automatisch findet. Deshalb sah die Zählung nach „19 Ansichten" aus, obwohl es rund 138 sind.

## Die drei Muster (gemessen)

### Muster A — echte Panes (alles bleibt im DOM, wird nur ein-/ausgeblendet)

| Ansicht | Umschalter | Panes im DOM |
|---|---|---|
| Agentenkader | 8 (Übersicht, Chat, Operations, Screen, Fähigkeiten, SOUL, Personalakte, Marktplatz) | 9 (`#agent-pane-*`) |
| Operations | 8 (Operations, Master Chat, KANBAN, Organisation, Workflows, n8n-Automation …) | 8 |
| Finance | 5 (Belege, Analytics, Verträge, Mahnwesen, Treasury) | 2 |
| Log-Stream | 5 (Container, Agenten, Audit, Event-Bus, Kommunikation) | 2 |
| Showroom | 5 | 1 |
| Plugins | — | 1 |

→ Diese Views waren beim Extrahieren **vollständig** dabei, nur eben mit versteckten Panes.

### Muster B — Content-Replacement (kein Pane im DOM)

Betroffen: **Inbox, Watchdog, Research, Library, AI-Mastermind, Items, Operations-ERP,
Approval-Policies, Guardian** (9 von 17).

Beim Klick wird der Inhalt **eines** Containers ersetzt. Die anderen Unter-Ansichten
**existieren vor dem Klick nicht im DOM**. Eine Container-Extraktion erwischt deshalb
nur die Standard-Ansicht — der Rest war schlicht unsichtbar.

Nachgewiesen: `v.querySelectorAll('[id*="pane"]').length === 0` bei allen neun, obwohl
jeweils 3–6 Umschalter vorhanden sind.

### Muster C — ohne jede Kennung

`#mission-control` und `#view-plugins` haben **null** `*-header-tile`-Elemente;
Guardian nutzt `<div>`-Kacheln ohne IDs. Diese Views fallen aus jeder automatischen
Zählung heraus.

## Namens-Wildwuchs bei den Umschaltern

Gefundene ID-Schemata, alle im selben Produkt:

- `ops-subtab-projects`, `ops-subtab-chat` … (`#operations`)
- `agent-tab-btn-overview`, `agent-tab-btn-soul` … (`#agent-profiles`)
- `library-tab-btn-rag`, `addresses-tab-btn-kontakte` … (`*-tab-btn-*`)
- `watchdog-subtab-btn-*`, `research-subtab-btn-*`, `finance-subtab-btn-*` (`*-subtab-btn-*`)
- `boardroom-subtab-*`, `ops-erp-subtab-btn-*` (`*-subtab-*`)
- Guardian: **keine IDs**

Die einzige annähernd verlässliche Gemeinsamkeit ist die **CSS-Klasse**:
`[class*="header-tile"]` (78 Umschalter über 17 Ansichten), aktiv markiert durch
`active-cadre-tab`. Es gibt **kein** `role="tab"`, `role="tablist"` oder `role="tabpanel"`
in der gesamten klassischen UI (0 Treffer).

## Sollte man das gerade ziehen? Ja — und es ist billig

Der Wildwuchs ist kein Schönheitsfehler, sondern die Ursache dafür, dass Migration und
Automatisierung immer wieder Unter-Ansichten übersehen. Vorschlag für einen einheitlichen
Vertrag (rein semantisch, **keine optische Änderung**):

```html
<div role="tablist" data-archon-tabs="agent-profiles">
  <button role="tab" data-tab="soul" aria-selected="true" aria-controls="agent-pane-soul">SOUL</button>
</div>
<section role="tabpanel" data-pane="soul" id="agent-pane-soul">…</section>
```

Retrofit als Nachtrag im Legacy-Code (eine Funktion, die beim Rendern die Attribute setzt):

- Umschalter: `role="tab"`, `data-tab`, `aria-selected`, `aria-controls`
- Panes: `role="tabpanel"`, `data-pane`
- Muster B bleibt Muster B, bekommt aber `data-pane` am Container und `aria-selected`
  am Umschalter — dann ist der aktive Zustand maschinell lesbar.

Nutzen: React kann deterministisch schalten, Screenreader funktionieren, und jede künftige
Zählung ist vollständig. Aufwand: ein kleiner Patch, kein Layout-Risiko.

## Retrofit umgesetzt: `static/js/archon_tabs_contract.js`

Der einheitliche Vertrag liegt jetzt in der klassischen UI. Das Modul setzt **ausschließlich
Attribute** — keine Klassen, kein Layout, kein Text. Damit ist die Optik per Konstruktion
unverändert.

| Was | Attribut |
|---|---|
| Container der Umschalter | `role="tablist"` + `data-archon-tabs="<view-id>"` |
| Umschalter | `role="tab"` + `data-tab="<slug>"` + `aria-selected` + `aria-controls` |
| Pane (Muster A) | `role="tabpanel"` + `data-pane` + `aria-hidden` |
| Inhalt (Muster B) | `role="tabpanel"` + `data-pane` (spiegelt aktiven Umschalter) |

Technische Details:

- Umschalt-Funktionen werden **umhüllt, nicht ersetzt**: `setTab`, `setOperationsTab`,
  `setAgentSubTab`, `setBoardroomTab`, `setGallerySubTab`, `setBrainStudioTab`,
  `openLiveTabFromModal`.
- Aktualisierung per `requestAnimationFrame` (gebündelt) + `MutationObserver` auf
  `class`/`style`, damit `aria-selected` jedem Wechsel folgt.
- `aria-controls` wird aus der Umschalter-ID abgeleitet
  (`*-tab-btn-x` / `*-subtab-btn-x` / `*-subtab-x` → `*-pane-x`).
- Nur Blatt-Panes werden markiert, sonst zählen verschachtelte Container mit.
- Fehler werden geschluckt — das Modul darf die UI nie blockieren.

### Verifikation

| Prüfung | Ergebnis |
|---|---|
| `node --check` | OK |
| eingebunden in `static/index.html` | `?v=2026120402` |
| vom Server geliefert | HTTP 200, 8078 Bytes (identisch zur Datei) |
| Laufzeit (Agentenkader, eingeloggt) | 1 tablist, 8 tabs, 9 panels, 1× `aria-selected=true`, Slugs korrekt (`uebersicht`, `chat`, `soul`, `personalakte`, `marktplatz` …) |

### Offen (braucht eingeloggte Session)

- `aria-controls` bleibt bei **Operations** und **Finance** leer — dort folgen die Pane-IDs
  nicht dem `*-pane-*`-Muster. Nach Login nachsehen und Muster ergänzen.
- Panel-Zählung in einzelnen Views zu hoch (z. B. 11 bei 8 Tabs) — die Blatt-Filterung ist
  eingebaut, aber nach dem Session-Ablauf nicht mehr nachgemessen.
- Sichtprüfung (Optik unverändert) steht aus.

## Unter-Ansichten verdrahtet (04.12.2026)

### Architektur-Entscheidung nach Fehlversuch

Erster Ansatz war ein Portal in den Pane der Basis-Ansicht. Der Screenshot zeigte **doppelten
Header**: die erfassten Unter-Ansichten sind **komplette View-Snapshots** inklusive eigener
Tab-Leiste, kein Pane-Inhalt. Richtig ist, die ganze Ansicht zu ersetzen — `SubStateSwitch`
(`ui/src/views/SubStateSwitch.tsx`) rendert entweder die Basis oder die erfasste Unter-Ansicht.

### Kette

1. Basis-View rendert (Gerüst + Tab-Leiste aus dem Original-Markup).
2. Klick auf `[role="tab"]` → `data-tab` wird zum Slug.
3. `matchSubState()` ordnet Slug → Datei über Suffix-Vergleich (die Erfassung hat Umlaute
   verloren: `bersicht` statt `uebersicht`).
4. Vorhanden → Unter-Ansicht ersetzt die Ansicht; sonst bleibt die Basis stehen.

Kein `dangerouslySetInnerHTML`, kein Legacy-JS.

### Verifiziert im Browser

| Ansicht | Klick | Ergebnis |
|---|---|---|
| Agentenkader | SOUL, Personalakte, Chat, Übersicht | alle 4 schalten, ein View im DOM |
| Inbox | Webhooks, E-Mail | schalten |
| Operations | KANBAN, Organisation | schalten |
| Operations | Master Chat, n8n-Automation, Workflows | schalten (Master Console / n8n / Workflows) |
| Finance | Analytics | schaltet; Treasury fehlt (nicht erfasst) |

### Master Chat ist kein Menüpunkt mehr

- Eintrag aus `ui/src/nav/navigation.ts` entfernt (Sidebar zeigt 18 Punkte, kein „Master Chat").
- `/app/master-chat` leitet per `replaceState` auf `/app/operations` um.
- Inhalt ist Operations-Tab `master-chat` (verifiziert: „Master Console · Zentraler Dialog").

### Abdeckung

87 erfasste Zustände über 16 Ansichten (Adressen 11, Kader 8, Automation 8, Master-Chat 8,
Operations 8, Inbox 6, Showroom 5, Watchdog 5, Log-Stream 5, Finance 4, Items 4, Bibliothek 3,
Research 3, ERP 3, AI-Boardroom 3, Guardian 3). Dashboard und Plugins haben keine Unter-Tabs.

**Offen:** Finance/Treasury fehlt als Capture; Interaktion (Formulare, Filter, API-Schreibpfade)
ist weiterhin nicht verdrahtet.

## Workflow-Engine ebenfalls Unter-Tab (04.12.2026)

Gleiche Behandlung wie Master Chat:

- Navigationseintrag `automation` (`/workflow-engine`, „Workflow-Engine / n8n Automation") entfernt.
- Sidebar hat jetzt **16 Punkte**; weder „Master Chat" noch „Workflow-Engine" sind eigene Menüpunkte.
- `/app/workflow-engine` und `/app/master-chat` leiten per `replaceState` auf `/app/operations` um (verifiziert).
- Inhalt liegt im Operations-Tab `n8n-automation` — verifiziert: „n8n-Automation · Workflow-Engine, Webhook-Pipelines & Prozess-Ketten", inkl. geladenem n8n-iframe.

### Capture-Falle: versteckte Ziel-Pane

Der n8n-Zustand rendert zunächst leer, weil die Ziel-Pane im Capture noch `hidden` war
(Umschaltung beim Erfassen nicht durch). Lösung: `SubStateSwitch` aktiviert die Pane nach dem
Mount über den Tab-Vertrag (`tile.click()`), statt das Markup zu verbiegen. Ein Regex-Versuch,
`hidden`/`display:none` direkt im HTML zu entfernen, hat ein `<iframe>` zerschnitten
(`TS1109`) und wurde zurückgenommen.

### Verifiziert im eingeloggten Pane

| Prüfung | Ergebnis |
|---|---|
| Sidebar | 16 Punkte, keine Doppel-Einträge |
| `/app/master-chat` | → `/app/operations`, Chat-Oberfläche (Hermes Orchestrator, Provider/Modell, Senden) |
| `/app/workflow-engine` | → `/app/operations`, n8n-iframe lädt |
| Agentenkader Basis | Profil-Editor + Provider-Auswahl + SOUL-Karten mit Daten |
| Unter-Tab-Wechsel | ersetzt die ganze Ansicht, genau 1 View im DOM |

**Offen:** Finance/Treasury ohne Capture; Interaktion (Formulare, Filter) weiterhin nicht verdrahtet.

## Was bereits gesichert ist

`workspace/substates/` — **87 Unter-Ansichten** als HTML, 5,4 MB, je `{view}__{label}.html`.
Damit ist jede Unter-Ansicht mindestens einmal im Originalzustand abrufbar und kann durch
denselben Konverter (`scripts/html_to_tsx.py`) laufen.

## Gesamtinventar (korrigiert)

| Ebene | Anzahl |
|---|---|
| Haupt-Tabs | 19 |
| Unter-Ansichten (Umschalter) | 78 |
| Dialoge (`role="dialog"`) | 41 |
| **Summe eigenständiger Ansichten** | **≈ 138** |

Stand der Migration: 19 Haupt-Tabs als echtes JSX, 41 Dialoge konvertiert (nicht verdrahtet),
87 Unter-Ansichten erfasst (nicht konvertiert), Interaktion überall offen.
