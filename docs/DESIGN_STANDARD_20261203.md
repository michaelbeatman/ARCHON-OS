# DESIGN-STANDARD 20261203 — Konsolidierung der Design-Systeme (SSOT)

**Status:** Von micha freigegeben am 03.12.2026 (Fragerunde, verbindliche Antworten).
**Ziel:** EINE Designsprache mit sich wiederholenden Elementen (Bausteinen), Themes und Live-Bearbeitung — statt 5 konkurrierender Systeme.

---

## 1. Die drei Ebenen (von unten nach oben)

| Ebene | Was | Wo | Wer darf ändern |
|---|---|---|---|
| **1. Tokens** | Farben, Radien, Abstände, Typo-Skalen, z-Index | `static/css/design_system_v2.css` (`--archon-*`) | Nur die Engine schreibt; Themes sind reine Token-Sets |
| **2. Bausteine + Varianten** | 16 Komponenten (`os-workspace`, `os-sidebar`, `os-island`, `os-card`, `os-btn-primary/secondary`, `os-input`, `os-badge`, `os-pill`, `os-console`, `os-modal`, `os-kanban-col`, `os-kanban-card`, `os-island-header`, `os-nav-btn`, `os-logo`, + Varianten) je mit `normal/hover/active` | `config/design_themes.json` (pro Theme, light/dark) | Bausteine-Engine + CSS Live Studio (gekoppelt) |
| **3. Views** | Markup nutzt AUSSCHLIESSLICH Baustein-Klassen + Layout-Utilities (flex/grid/spacing) | `static/views/*.html` | Migration: `os-*`-Klassen rein, visuelle Einzelfixes raus |

**Regel:** Visuelle Eigenschaften gehören in Ebene 1 oder 2 — nie mehr als Inline-Style, freier CSS-Selektor oder Tailwind-Farb/Shadow-Utility im Markup.

## 2. CSS Live Studio = Bearbeitungswerkzeug auf Ebene 2 (kein eigenes Regelsystem mehr)

- Studio-Änderung auf einem Element schreibt in die **Baustein-Regel**, die dem Element zugeordnet ist — nicht in einen freien Selektor.
- **Freiform-Selektoren ohne ID-Anker werden systematisch unmöglich** (damit ist die 283px-Klasse von Fehlern tot).
- Der bestehende Server-Store (`/app/data/theme_live_overrides.json`) wird ausgedient: Bestandsregeln werden beim Migrieren entweder Bausteinen zugeordnet oder verworfen (micha prüft die Liste).

### Neue Studio-Features (micha-Vorgabe 03.12.2026)

1. **Objekt-Identifikation:** Beim Auswählen eines Elements zeigt das Studio an, welcher Baustein es ist und wo er sonst noch verwendet wird.
2. **Baustein kopieren = Variante:** Kopieren erzeugt `os-<baustein>--v<N>` (automatisch nummeriert, Umbenennen erlaubt). Die Variante **erbt vom Mutter-Baustein und überschreibt nur explizit Geändertes** (Änderungen am Mutter-Baustein ziehen durch, außer bei Überschreibungen). Die Varianten-Klasse liegt nur auf Elementen, die sie explizit tragen.
3. **Verwendungs-Karte (Usage-Map):** Im Studio-Panel, pro Baustein/Variante: View + Element-Anzahl (live aus dem DOM gezählt, nicht statisch gepflegt).

## 3. Migration (micha-Entscheidungen)

- **Markup:** ALLE Views in einem Rutsch (micha-Entscheidung). Sicherung: pro View ein Render-/Klick-Check; Stop-Marken bei sichtbaren Brüchen.
- **themes.css:** Die ~45 `!important`-Höhen werden in Bausteine/Token migriert, danach ausgedünnt. Kein Sofort-Löschen.
- **theme_custom.json** (alte Global-Tokens) und die archivierten 21 Design-Subtabs: Werte wandern in Token-Layer/Bausteine, danach stilllegen.
- **design_system_v2.css** wird zur Pflicht-Token-Quelle erweitert (Farben + Abstände + Typo).

## 4. Themes

- **Theme 1 = `archon_current`** (Ist-Zustand, gesichert).
- **Theme 2 = Posteo-Naturpalette** (micha-Geschmack: flache Karten ohne Rand/Schatten auf nicht-klickbaren Boxen, Hover nur auf Klickbarem, Inset-Schatten für Mulden). Annahme, solange micha nichts anderes sagt.

## 5. Umsetzungsreihenfolge (Meilensteine, je mit Verifikation)

1. **M1 Engine-Kern:** Varianten + Vererbung im `design_themes.json`-Schema; Apply-Logik schreibt Varianten-Override als zusätzliche Klasse.
2. **M2 Studio-UI:** Identifikation, Kopieren, Umbenennen, Usage-Map im Panel (Settings→DESIGN).
3. **M3 Studio-Kopplung:** Live-Studio schreibt in Bausteine; Freiform-Speicherpfad abgeschaltet.
4. **M4 Markup-Migration:** alle Views auf `os-*`, je View Render-Check.
5. **M5 Altlasten:** themes.css-Höhen migrieren + ausdünnen; `theme_custom.json` + Live-Store stilllegen.
6. **M6 Themes:** Theme 1 sichern, Posteo-Palette bauen.

**Jeder Meilenstein endet mit live verifiziertem Zustand (Browser-Messung), nie mit Behauptungen.**
