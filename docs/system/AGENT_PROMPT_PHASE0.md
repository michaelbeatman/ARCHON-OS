# Prompt für den externen Agenten — Phase 0 (Shell)

Kopiere alles zwischen den Linien in den Agenten.

---

**Projekt:** Archon OS, Repo `C:\.Antigravity-projekte\AgenticOS-2026`
**Stack:** FastAPI (Backend, nicht anfassen) + zwei Frontends:
- `static/` = klassische UI (LIVE, **Referenz, nicht ändern**)
- `ui/` = React/Vite/TypeScript/Tailwind (`ui/src`, gebaut nach `ui/dist`, ausgeliefert unter `/app`)

## Auftrag
Baue **ausschließlich die App-Shell** der React-UI so nach, dass sie wie die klassische aussieht und navigiert. **Keine** View-Inhalte, keine Business-Logik, keine erfundenen Daten.

## Verbindliche Navigationsstruktur (4 Säulen, 18 Punkte)

**Säule 1 „Operative Steuerung" (6):**
1. Operations — „Projekte, Chat & Kanban"
2. Master Chat — „Zentraler Dialog & Agenten"
3. Eingang — „Triage & Intake"
4. Agenten-Kader — „Profile & Disposition"
5. Workflow-Engine — „n8n Automation"
6. Showroom — „Artefakte & Apps"

**Säule 2 „Kognition & Wissen" (4):**
7. Internet-Watchdog — „Web-Radar & Monitoring"
8. Research Lab — „Deep Search & Wissensbeschaffung"
9. Zentralbibliothek — „AnythingLLM, Erfasser & Vault"
10. AI-Boardroom — „C-Level Debatten & Beschlüsse"

**Säule 3 „Wirtschaft & ERP" (4):**
11. Adressen & CRM — „Kunden, Lieferanten & Netz"
12. Artikel & Leistungen — „Katalog, Preise & Marge"
13. Vorgänge & Verträge — „Angebote, Pipeline & SLA"
14. Rechnungswesen — „Belege, OCR & Mahnwesen"

**Säule 4 „Infrastruktur & Governance" (4):**
15. Plugins — „Katalog & Fachbereiche"
16. Autonomie & Freigaben — „Schwellen, Regeln & Module"
17. Token Guard — „Raten- & Budgetwächter"
18. Telemetrie & Logs — „Live-Audit"

**Dashboard** ist KEIN Navigationspunkt. Es öffnet sich beim Klick auf das Logo im Sidebar-Header.

## Sidebar-Spezifikation
- Breite 200 px, fix; Höhe 100 vh; rechts 1 px Rahmen
- Logo-Header 80 px hoch, Logo-Bild `static/archon_os_logo.png`, zentriert, klickbar
- Navigationsliste scrollbar, `padding 0 8px`
- Säulen-Überschrift: 9,5 px, monospace, bold, uppercase, letter-spacing weit, opacity 0.8, `padding 4px 8px`
- Eintrag: Icon (lucide, 16 px) + Titel (13 px, 600) + Untertitel (9,5 px, mono, gedämpft), Zeilenhöhe kompakt, Abstand 2 px
- Hover: Fläche `--surface-muted`; Aktiv: Fläche + 2 px Rahmen in `--border-strong` + Akzentfarbe

## Header-Spezifikation (pro View)
- Höhe 80 px, `border-bottom 1 px`, Fläche `--surface-card`
- Links: Titel 28 px / Gewicht 500 / line-height 1.15, daneben hochgestelltes „?"-Icon (`margin-top: -2px`), darunter Untertitel 12 px, `margin-top: 2px`
- Rechts: Icon-Tab-Streifen (Kacheln mit Bild + Label), für Operations exakt 6 Tabs:
  Operations, Master Chat, KANBAN, Organisation, n8n-Automation, Usecase-Katalog — Bilder aus `static/img/cadre_icons/`
- Aktiver Tab hervorgehoben

## Technische Vorgaben
- Nur Tokens aus `ui/src/styles/tokens.css` verwenden (`--surface-*`, `--text-*`, `--border-*`, `--accent-*`, `--radius-*`, `--shadow-*`). Keine neuen Farben.
- Schrift: `--font-sans` (Outfit), Mono nur für Untertitel/Zähler.
- Routing: React Router oder vorhandene Registry — alle 18 Ziele müssen per URL erreichbar sein.
- Nicht migrierte Views: Platzhalter-Komponente mit Titel + Untertitel + Hinweis „Noch nicht migriert" (kein leerer Bildschirm).
- `static/` nicht anfassen. Backend nicht anfassen. Keine neuen API-Endpunkte.
- Keine Fake-Daten, keine Dummy-Zahlen, keine „Lorem"-Inhalte.
- Am Ende: `cd ui && npm run build` — Build muss fehlerfrei durchlaufen.

## Definition of Done (prüfbar)
1. `/app` zeigt Sidebar mit 4 Säulen und 18 Einträgen, Titel + Untertitel korrekt
2. Klick auf Logo öffnet Dashboard-Platzhalter
3. Operations-Ansicht zeigt 6 Icon-Tabs im Header, Umschalten funktioniert visuell
4. Jede der 18 Routen per URL direkt erreichbar (Deep-Link), keine 404
5. Keine Fehler in der Browser-Konsole
6. `npm run build` grün; `ui/dist` aktualisiert
7. Geänderte/neue Dateien am Ende auflisten (Pfad + Zweck)

## Ausdrücklich NICHT
- Keine View-Inhalte bauen (kein CRM, kein ERP, kein Dashboard-Inhalt)
- Keine Navigation erfinden oder Punkte weglassen
- Keine globalen CSS-Dateien überschreiben, die die klassische UI betreffen
- Kein Refactoring bestehender React-Views

---
