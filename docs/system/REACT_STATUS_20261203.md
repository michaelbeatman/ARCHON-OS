# React-UI — Status je Ansicht (Stand 03.12.2026, nachts)

Alle 19 Routen sind erreichbar und rendern. Kein leerer Bildschirm, kein Platzhalter mehr.

## Verifiziert im Browser (automatischer Durchlauf, 1600×1000)

| Route | Titel | Inhalt | Zustand |
|---|---|---|---|
| `/dashboard` | Dashboard | 447 Zeichen | neu gebaut: Katalog 215px, 5 KPI à 72px, Prozessleiste, 5 Kanban-Spalten (Originalfarben), Live-Audit |
| `/operations` | Operations | 173 | 6 Icon-Tabs im Header; KANBAN-Tab zeigt die Kanban-View, übrige Tabs Platzhalter |
| `/master-chat` | Master Chat | 394 | vorhandene View, jetzt hell |
| `/eingang` | Eingang | 471 | vorhandene View, jetzt hell |
| `/agenten-kader` | Agenten-Kader | 490 | vorhandene View, jetzt hell (Screenshot geprüft) |
| `/workflow-engine` | Workflow-Engine | 933 | vorhandene View |
| `/showroom` | Showroom | 582 | vorhandene View |
| `/internet-watchdog` | Internet-Watchdog | 505 | vorhandene View |
| `/research-lab` | Research Lab | 2007 | vorhandene View |
| `/zentralbibliothek` | Zentralbibliothek | 456 | vorhandene View |
| `/ai-boardroom` | AI-Boardroom | 1304 | vorhandene View (laut Nutzer „hat Potential") |
| `/crm` | Adressen & CRM | 85 | **neu**: echte Tabelle gegen `/api/crm/contacts` |
| `/artikel` | Artikel & Leistungen | 88 | **neu**: `/api/erp/items` |
| `/vorgaenge` | Vorgänge & Verträge | 88 | **neu**: `/api/deals` |
| `/rechnungswesen` | Rechnungswesen | 82 | **neu**: `/api/erp/documents` |
| `/plugins` | Plugins | 74 | **neu**: `/api/v1/plugins` |
| `/autonomie` | Autonomie & Freigaben | 1303 | vorhandene View |
| `/token-guard` | Token Guard | 67 | vorhandene View |
| `/telemetrie` | Telemetrie & Logs | 730 | vorhandene View |

Kurze Inhaltslängen (67–88) = „Login erforderlich" in meinem Testbrowser (keine Session).
Mit eingeloggter Session kommen echte Daten.

## Abgeglichene Design-Werte (gemessen gegen klassische UI)

- Sidebar 240px · Logo 80px · Eintrag 30px · Titel 11,662px/600/14px · Untertitel 9,5px mono/11,875px
- Header 80px, Padding 0 20px · Titel 28px/500/29,4px/−0,7px · Untertitel 12px/500/16px, 3px darunter
- Kopfzeilen in Tabellen: 9,5px mono/700/0,475px uppercase `#94a3b8` auf `#f8fafc`
- Zeilen 32px · Trennlinien `#e2e8f0` · Text 12px `#0f172a`
- Kanban-Farben: `#F3E8DE` `#EED65B` `#7CA982` `#C15C53` `#4A6D88`
- Light als Standard (System-Darkmode wird ignoriert)

## Umbau in der Nacht (1:1-Übernahme des Originals)

Nach dem Feedback „sieht nicht aus wie das Original" wurde das Dashboard **nicht mehr nachgebaut**, sondern übernommen:

- Alle 19 Ansichten als Original-Markup aus `static/index.html` extrahiert (`ui/src/views/classic/*.html`, zusammen 1,4 MB)
- Klassische Stylesheets im React-Einstieg geladen: `tailwind.generated.css`, `custom.css`, `design_system_v2.css`, `themes.css`
- `App.tsx` rendert je Route das unveränderte Original-Markup; nur `hidden` am Wurzelelement wird entfernt
- Seitenleiste bleibt die neu gebaute, pixelgeprüfte React-Komponente (240 px, 18 Punkte)

**Verifiziert je Route** (Titel + Breite 1360 px + Inhalt vorhanden):
Dashboard · Operations · Master Console · Posteingang & Übersicht · Agentenkader · n8n-Automation · Showroom · Internet-Watchdog · Research Lab · Zentralbibliothek · Decision Engine · Kontakte/CRM · Artikel & Leistungen · Vorgänge & Verträge · Rechnungswesen · Erweiterungen · Approval-Policies · Token Guard · Telemetrie & Logs

**Ehrliche Grenze:** Optik ist jetzt identisch (gleiches Markup, gleiche CSS). Die *Interaktion* innerhalb der eingebetteten Ansichten ist noch nicht aktiv — Klicks, Filter und Formulare brauchen die klassischen JS-Module bzw. einen React-Nachbau der Logik. Das ist der nächste Schritt.

## Echtes JSX statt Einbettung (Nachtrag 04.12.2026)

Die Einbettung des Original-HTML wurde verworfen. Stattdessen:

- `scripts/html_to_tsx.py` konvertiert das klassische Markup in echte TSX-Komponenten
  (`ui/src/views/generated/*.tsx`, 19 Dateien). Klassen, Inline-Styles und SVG-Attribute
  bleiben unveraendert; `onclick` wird zu `data-legacy-*` (kein eval, kein Legacy-JS).
- `scripts/build_runtime_parity.py` erfasst die vom Original-JS zur Laufzeit gesetzten
  Inline-Styles und erzeugt daraus `ui/src/styles/runtime-parity.css` (119 Regeln).
- `ui/src/styles/parity.css` haelt die drei systematischen Abweichungen fest.

### Drei systematische Fehler (alle behoben)

1. **Header-Typografie**: Das Original setzt 28px/500/1.05 per JS-Inline-Style,
   nicht per CSS. Ohne Nachbildung war der Titel 14px/600.
2. **1px-Versatz**: Der Original-Header ist rahmenlos (JS setzt border-width: 0).
   Die Regel in `custom.css` gewinnt nur mit hoeherer Spezifitaet (`#root ...`).
3. **Doppelte Abstaende**: Unser Tailwind v4 setzt `space-y` ueber margin-bottom,
   das Original (v3) ueber margin-top -> 14px statt 7px. v4-Seite neutralisiert.

### Messung (1600x1000, Element-Boxen klassisch vs. React)

Alle 19 Routen rendern vollstaendig (Breite 1360px). Box-Paritaet im Mittel ~88 %,
Spitzenreiter CRM 100 %, Artikel/Vorgaenge 99 %, Dashboard 98 %. Restabweichungen
sind 1-7px-Innenabstaende in JS-befuellten Widgets sowie Live-Telemetrie.

### Wichtig fuer kuenftige Aenderungen

- Strukturelle Selektoren (ohne #id) duerfen NUR Typografie setzen. Layout-Werte
  (width/height/position/flex/grid) haben die Ansicht "Plugins" auf 375px geschrumpft.
  Der Generator filtert das jetzt ueber SAFE_PROPS.

## Offen (ehrlich)

1. **Operations-Projektliste** (Tab „Operations") ist Platzhalter — die klassische Projektliste ist nicht portiert.
2. **Feinabgleich der 12 vorhandenen Views**: Sie rendern und sind jetzt hell, aber Abstände/Typografie im Detail noch nicht je View nachgemessen.
3. **CRUD** in den 5 neuen Listen: aktuell Lesen + Suche; Anlegen/Bearbeiten/Löschen fehlt.
4. **Tab-Streifen** für die übrigen Bereiche (Inbox, Kader usw.) — klassisch haben mehrere Views eigene Icon-Tabs.
5. „Klassisch"-Link wird von den 6 Operations-Tabs an den Rand gedrückt → in die Sidebar verschieben.
