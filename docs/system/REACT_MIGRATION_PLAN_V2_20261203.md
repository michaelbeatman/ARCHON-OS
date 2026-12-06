# React-Migration — Plan v2 (03.12.2026)

Grundlage: gemessener Ist-Zustand + `docs/system/nav_structure.json` (exakt aus `static/index.html` extrahiert).

## 1. Ist-Zustand

| Kennzahl | Wert |
|---|---|
| React-Dateien `ui/src` | 288 |
| eigenständige Views (`*View.tsx`) | **19** (alle registriert) |
| Navigationspunkte klassisch | **18** in 4 Säulen (+ Dashboard am Logo) |

**Fehlt in React komplett (0 Dateien):** Dashboard/Mission Control, Adressen & CRM, Vorgänge & Verträge, EU AI Act, Skills-Markt.
**Nur Fragmente:** Artikel (5), Rechnungswesen (2), Plugins (2), Autonomie (8), Token Guard (2), Bibliothek (6).

**Bewertung:** Gerüst, kein Port. Flache Navigation, kein Dashboard, kein CRM/ERP. Als Arbeitsfläche unbrauchbar. AI-Boardroom bleibt vorerst unangetastet.

## 2. Referenz (die Wahrheit)

| Element | Quelle |
|---|---|
| Navigation (4 Säulen, 18 Punkte) | `static/index.html` → `<nav>`; Daten: `docs/system/nav_structure.json` |
| Header (80 px, Titel + ? + Untertitel) | `#operations-global-header`, `#mission-control-global-header` |
| Icon-Tab-Menü rechts | `#ops-subtab-projects`, `-chat`, `-kanban`, `-org`, `-automation`, `-usecase` |
| Dashboard am Logo | `#sidebar-logo-wrapper` → `setTab('mission-control')` |
| Design-Tokens | `ui/src/styles/tokens.css` (42 hell / 33 dunkel) |

### Verbindliche Navigation

**Säule 1 — Operative Steuerung (6):** Operations · Master Chat · Eingang · Agenten-Kader · Workflow-Engine · Showroom

**Säule 2 — Kognition & Wissen (4):** Internet-Watchdog · Research Lab · Zentralbibliothek · AI-Boardroom

**Säule 3 — Wirtschaft & ERP (4):** Adressen & CRM · Artikel & Leistungen · Vorgänge & Verträge · Rechnungswesen

**Säule 4 — Infrastruktur & Governance (4):** Plugins · Autonomie & Freigaben · Token Guard · Telemetrie & Logs

Dashboard ist kein Navigationspunkt — es liegt auf dem Logo.

## 3. Phasen

### Phase 0 — Shell (2–3 Tage)
1. `AppShell` in `ui/src/components/layout/`: Sidebar 200 px, Logo-Header 80 px, Main.
2. Säulen aus `nav_structure.json`: Überschrift 9,5 px mono/uppercase/opacity .8; Einträge mit Icon, Titel, Untertitel, Hover, Aktiv-Markierung.
3. Logo klickbar → Dashboard-Route.
4. Header: 80 px, links Titel + hochgestelltes „?" + Untertitel darunter, rechts Icon-Tab-Streifen.
5. Operations-Icon-Tabs exakt: Operations, Master Chat, KANBAN, Organisation, n8n-Automation, Usecase-Katalog (Bilder aus `static/img/cadre_icons/`).
6. Routing: alle 18 Ziele; nicht migrierte Views = Platzhalter mit korrektem Titel/Untertitel + „Noch nicht migriert".
7. `npm run build`; `/app` läuft weiter.

**Abnahme:** 18 Punkte in 4 Säulen, korrekte Titel/Untertitel, Logo → Dashboard-Platzhalter, 6 Icon-Tabs, keine Konsolenfehler, Build grün.

### Phase 1 — Dashboard / Mission Control (2–3 Tage)
KPI-Zeile, Katalog-Spalte, Kanban-Board, Live-Audit. Keine erfundenen Werte.

### Phase 2 — Wirtschaft & ERP (8–12 Tage)
CRM → Artikel → Vorgänge → Rechnungswesen. Je Bereich: Liste, Suche/Filter, Detail/Drawer, Formular, CRUD.

### Phase 3 — restliche Bereiche (6–10 Tage)
EU AI Act, Skills-Markt, Plugins, Autonomie, Token Guard, Bibliothek, Watchdog, Research, Settings, Calendar.

### Phase 4 — Design-Parität (3–5 Tage)
Screenshot-Vergleich je Bereich gegen klassisch.

## 4. Umschalten
`/` → React, `/legacy` bleibt 6 Wochen. Kriterium: alle 18 Punkte + Dashboard abgenommen.

## 5. Aufwand

| Szenario | Dauer |
|---|---|
| sequenziell, sauber | 4–6 Wochen |
| parallel (mehrere Agenten) | 2–3 Wochen, höheres Risiko |
| nur Phase 0 + 1 | 4–6 Tage → React fühlt sich erstmals „wie Archon" an |

## 6. Entscheidungen (03.12.2026, Nutzer)

1. **Reihenfolge:** Phase 0 → 1 → 2 → 3 → 4, sequenziell, mit Abnahme nach jeder Phase.
2. **Neubau, kein Einbetten:** Die Legacy-Views werden in React **neu gebaut**; keine HTML-Fragmente/iframes aus `static/`.
3. **Token-Konsolidierung erst danach:** Die 208 CSS-Variablen werden **nach** der Migration zusammengeführt und für das Design-Studio nutzbar gemacht (ursprüngliches Ziel des Vorhabens).
4. **Arbeitsteilung:** Externer Agent baut nach `AGENT_PROMPT_PHASE0.md`; Hermes prüft gegen `ABNAHME_PHASE0.md` und das Original.

## 7. Nicht verhandelbar
- `static/` wird **nicht** verändert (Referenz bleibt unberührt).
- Keine erfundenen Daten, keine Fake-APIs.
- Keine neuen Farben/Radien außerhalb der Tokens.
- AI-Boardroom bleibt vorerst unangetastet.
- Kein Umschalten von `/` ohne Abnahme.
