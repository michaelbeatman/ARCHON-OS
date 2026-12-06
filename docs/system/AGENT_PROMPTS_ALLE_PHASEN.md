# Agenten-Prompts — pro Phase EIN Prompt

**Immer nur einen Block auf einmal an den Agenten geben.** Erst wenn Phase 0 abgenommen ist, Phase 1 starten.
Jeder Block ist selbstständig — der Agent braucht keinen Kontext aus den anderen Blöcken.

Gemeinsame Leitplanken (gelten für alle Phasen, stehen deshalb in jedem Block):
`static/` ist Referenz und wird NICHT verändert · Backend NICHT anfassen · keine Fake-Daten ·
nur Tokens aus `ui/src/styles/tokens.css` · am Ende `cd ui && npm run build` (muss grün sein).

---

## PROMPT PHASE 0 — Shell (Sidebar + Header + Routing)

```text
Projekt: Archon OS, Repo C:\.Antigravity-projekte\AgenticOS-2026
React-App: ui/ (Vite, TypeScript, Tailwind), gebaut nach ui/dist, ausgeliefert unter /app.
Referenz (NICHT ändern, nur lesen): static/index.html

AUFTRAG — nur Phase 0: App-Shell nachbauen. KEINE View-Inhalte.

NAVIGATION (4 Säulen, 18 Punkte, exakt diese Reihenfolge und Wortlaute):
Säule 1 "Operative Steuerung": Operations ("Projekte, Chat & Kanban"), Master Chat
("Zentraler Dialog & Agenten"), Eingang ("Triage & Intake"), Agenten-Kader
("Profile & Disposition"), Workflow-Engine ("n8n Automation"), Showroom ("Artefakte & Apps")
Säule 2 "Kognition & Wissen": Internet-Watchdog ("Web-Radar & Monitoring"), Research Lab
("Deep Search & Wissensbeschaffung"), Zentralbibliothek ("AnythingLLM, Erfasser & Vault"),
AI-Boardroom ("C-Level Debatten & Beschlüsse")
Säule 3 "Wirtschaft & ERP": Adressen & CRM ("Kunden, Lieferanten & Netz"), Artikel &
Leistungen ("Katalog, Preise & Marge"), Vorgänge & Verträge ("Angebote, Pipeline & SLA"),
Rechnungswesen ("Belege, OCR & Mahnwesen")
Säule 4 "Infrastruktur & Governance": Plugins ("Katalog & Fachbereiche"), Autonomie &
Freigaben ("Schwellen, Regeln & Module"), Token Guard ("Raten- & Budgetwächter"),
Telemetrie & Logs ("Live-Audit")
Dashboard ist KEIN Navigationspunkt — es öffnet sich per Klick auf das Logo.

SIDEBAR: 200px fix, 100vh, rechts 1px Rahmen. Logo-Header 80px mit static/archon_os_logo.png,
klickbar. Säulen-Überschrift 9,5px monospace bold uppercase opacity .8.
Eintrag: lucide-Icon 16px + Titel 13px/600 + Untertitel 9,5px mono gedämpft, 2px Abstand.
Hover --surface-muted; Aktiv Fläche + 2px Rahmen --border-strong + Akzentfarbe.

HEADER: 80px, border-bottom 1px, --surface-card. Links Titel 28px/500/line-height 1.15,
hochgestelltes "?"-Icon (margin-top:-2px), darunter Untertitel 12px (margin-top:2px).
Rechts Icon-Tab-Streifen; für Operations exakt 6 Tabs: Operations, Master Chat, KANBAN,
Organisation, n8n-Automation, Usecase-Katalog (Bilder aus static/img/cadre_icons/).

Alle 18 Ziele per URL erreichbar. Nicht migrierte Views: Platzhalter mit Titel + Untertitel
+ Hinweis "Noch nicht migriert".

FERTIG WENN: 18 Punkte in 4 Säulen mit korrekten Titeln/Untertiteln · Logo → Dashboard-Platzhalter ·
Operations zeigt 6 Icon-Tabs · jede Route per Direkt-URL · keine Konsolenfehler · Build grün ·
static/ unverändert (git status prüfen) · geänderte Dateien auflisten.
```

---

## PROMPT PHASE 1 — Dashboard / Mission Control

```text
Projekt: Archon OS, Repo C:\.Antigravity-projekte\AgenticOS-2026
React-App: ui/, ausgeliefert unter /app. Referenz: static/index.html (NICHT ändern),
Kennung #view-mission-control und #mission-control-global-header.

AUFTRAG — nur Phase 1: Dashboard / Mission Control als React-View bauen.
Bereiche: KPI-Zeile (Flottenlast, Durchsatz, Kostenwächter, Stabilität, Approval Gate),
Katalog-Spalte ("Aktive Agenten", "Aktive Aufgaben"), Kanban-Board (To Do, In Bearbeitung,
Review, Blocked, Done), Live-Audit-/Telemetrie-Panel.

REGELN: echte API-Daten, keine Dummy-Zahlen, keine erfundenen Tool-Listen. Fehlt eine
Datenquelle, Ladezustand oder ehrlicher Leerzustand ("Keine Telemetrie") — niemals Platzhalterwerte.
Kanban-Farben wie klassisch (todo #F3E8DE, in_progress #EED65B, review #7CA982,
blocked #C15C53, done #4A6D88). Nur Tokens aus ui/src/styles/tokens.css.

FERTIG WENN: Informationsdichte wie klassisch · alle 5 KPI-Karten, 5 Kanban-Spalten,
Katalog und Audit-Panel vorhanden · echte Daten oder ehrlicher Leerzustand · Build grün ·
static/ unverändert · Dateiliste am Ende.
```

---

## PROMPT PHASE 2 — Wirtschaft & ERP (einzeln, in dieser Reihenfolge)

```text
Projekt: Archon OS, Repo C:\.Antigravity-projekte\AgenticOS-2026
React-App: ui/, ausgeliefert unter /app.

AUFTRAG — nur EINE dieser Views pro Durchlauf, in dieser Reihenfolge:
1) Adressen & CRM   → Referenz static/views/view_addresses.html + static/js/crm_studio.js
2) Artikel & Leistungen → static/views/view_items.html
3) Vorgänge & Verträge  → static/views/view_operations_erp.html
4) Rechnungswesen       → static/views/view_finance.html + static/js/finance_controller.js

Baue für die gewählte View: Listenansicht mit Suche/Filter, Detailansicht (Drawer oder Modal),
Formular zum Anlegen/Bearbeiten, Löschen mit Bestätigung. Felder und Validierung exakt wie in
der Referenz. Daten ausschließlich über die bestehenden APIs (keine neuen Endpunkte).

FERTIG WENN: CRUD vollständig · Feldparität zur Referenz nachgewiesen (Liste der Felder) ·
Suche/Filter funktioniert · Build grün · static/ unverändert · Dateiliste am Ende.
Nach Abschluss NICHT mit der nächsten View weitermachen — auf Freigabe warten.
```

---

## PROMPT PHASE 3 — restliche Bereiche (einzeln)

```text
Projekt: Archon OS, Repo C:\.Antigravity-projekte\AgenticOS-2026
React-App: ui/, ausgeliefert unter /app.

AUFTRAG — nur EINER dieser Bereiche pro Durchlauf:
Plugins → static/views/view_plugins.html
Autonomie & Freigaben → static/views/view_approval_policies.html
Token Guard → static/views/view_guardian.html + static/js/guardian.js
Telemetrie & Logs → static/views/log_stream_view.html
Internet-Watchdog → static/views/watchdog_view.html
Research Lab → static/views/view_research.html
Zentralbibliothek → static/views/library_view.html

Vorgehen: Struktur der Referenz übernehmen (Sektionen, Tabellen, Aktionen), echte APIs nutzen,
keine erfundenen Daten. Kein Redesign — gleiche Informationsdichte.

FERTIG WENN: alle Sektionen der Referenz vorhanden · Aktionen funktionieren oder sind mit
Begründung deaktiviert · Build grün · static/ unverändert · Dateiliste am Ende.
Nach Abschluss auf Freigabe warten.
```

---

## PROMPT PHASE 4 — Design-Parität

```text
Projekt: Archon OS, Repo C:\.Antigravity-projekte\AgenticOS-2026

AUFTRAG — nur Phase 4: Design-Parität zwischen React-UI (/app) und klassischer UI (/).
Vorgehen: Für jede bereits migrierte View beide Oberflächen bei gleicher Fensterbreite
(1600px) vergleichen. Abweichungen bei Schriftgröße, Abständen, Rahmen, Radien, Farben
und Zeilenhöhe dokumentieren und in der React-Seite korrigieren.

REGELN: ausschließlich Tokens aus ui/src/styles/tokens.css verwenden; keine Einzelwerte
hartkodieren; keine neuen Farben erfinden — bei Abweichung den Token-Wert der klassischen
UI als Wahrheit nehmen.

FERTIG WENN: Tabelle "View | Abweichung | Korrektur" vollständig · Build grün ·
Screenshots je View (vorher/nachher) · static/ unverändert.
```

---

## Wichtig für Dich

- Der Sammel-Text, den Du vorhin eingefügt hast, enthält den **ganzen Plan** (Phasen 0–4). Wenn der Agent darauf läuft, baut er zu viel auf einmal und liefert wieder ein Gerüst. Brich ihn ab und gib nur **Phase 0**.
- Nach jeder Phase meldest Du Dich — ich prüfe gegen `ABNAHME_PHASE0.md` (und analogen Listen für die Folgeschritte) und sage Dir verifiziert/nicht verifiziert, bevor die nächste Phase startet.
