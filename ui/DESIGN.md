# Archon OS — Design System & UI Specification (`ui/DESIGN.md`)

Verbindliche Leitplanke für alle UI-Komponenten, Views, Modals und Agenten-Änderungen in `ui/src/`.

## 1. Kernprinzip: Modulares Baustein-System (Single Source of Truth)

Änderungen an einem Baustein (z. B. **Card**, **Liste**, **Modal**) über **Einstellungen → Design** oder das **CSS-Live-Studio** müssen **sofort global** auf alle Instanzen in der gesamten App wirken.

- **Keine Rohfarben oder starren Tailwind-Flächen** (`bg-white`, `border-slate-200`, `rounded-xl`) in Views oder Primitives.
- **Baustein-Klassen (`.os-*`) sind Pflicht** auf wiederverwendbaren Bausteinen:
  - `.os-card` (`<Card>`), `.os-kpi-tile` (`<KpiTile>`), `.os-list` / `.os-table-wrap` (`<DataTable>`, `<KeyValueList>`), `.os-modal` (`<Modal>`), `.os-drawer` (`<Drawer>`), `.os-btn` (`<Button>`), `.os-page-header` (`<PageHeader>`).
- **Bidirektionale Token-Brücke (`ui/src/lib/tokenOverrides.ts`):**
  - Jede Änderung an `--ds-*` spiegelt automatisch die zugehörigen Legacy-Variablen (`--surface-card`, `--card`, `--border`, `--border-subtle`, `--border-default`, `--radius-*` usw.), sodass auch noch nicht migrierte Views sofort mitziehen.
  - Dedizierte Baustein-Tokens:
    - **Cards:** `--ds-card-bg`, `--ds-card-border`, `--ds-card-radius`, `--ds-card-shadow`
    - **Listen & Tabellen:** `--ds-list-bg`, `--ds-list-border`, `--ds-list-hover`, `--ds-list-radius`
- **CSS-Live-Studio Regel:** Beim Anklicken eines Elements mit `.os-*`-Klasse ist **„Baustein global“** standardmäßig aktiviert (Einzel-Selektor nur per bewusstem Abwählen).

## 2. Typografie & Theme-Standard

- **Default-Theme:** `light` (`data-theme="dark"` und `.dark` für Dark-Mode; niemals einen ungefilterten `:root`-Block nach `[data-theme="dark"]` platzieren).
- **Verbindliche 3-Font-Familie:**
  1. **Display / Seitentitel:** `Outfit` (`--font-display`)
  2. **UI-Fließtext & Controls:** `Inter` (`--font-sans`)
  3. **Code, Logs, KPI-Werte, IDs:** `JetBrains Mono` (`--font-mono`)
- Keine weiteren Webfonts in Komponenten hardcodieren.

## 3. M97 — Einheitliche Modals, Overlays, Header & Z-Index-Leiter

Alle Dialoge und Slide-Over-Panels nutzen `<Modal>` oder `<Drawer>` mit einheitlichem Backdrop (`var(--archon-modal-backdrop-color, rgba(0, 0, 0, 0.72))` + `backdrop-filter: blur(var(--archon-modal-blur, 4px))`).

- **Z-Index-Leiter (M97):**
  - Inhalt: `0`
  - Header / Sticky Bars: `20`
  - Modal-/Drawer-Backdrop: `100` (`.archon-modal-layer.archon-modal-shade`)
  - Modal-Dialog-Inhalt: `110`
  - Toasts / Notifications: `130`
- **Verboten:** Doppel-Backdrops (eigener Wrapper + eigenes `fixed inset-0` im Kind-Dialog) sowie beliebige `z-[2000]`-Werte.
- **Header:** Jede Top-Level-View nutzt `<PageHeader>` (`80px` Höhe, `Outfit` `28px/500`).

## 4. Agent-Lesbarkeit & Testbarkeit (Rune-Prinzip)

Jede neue oder überarbeitete Komponente erfüllt folgende semantische Mindestanforderungen, damit E2E-Tests und UI-Agenten die Oberfläche ohne fragile DOM-Pfade lesen und bedienen können:

- **Stabile Selektoren:** `data-testid="<domain>.<component>.<action|slot>"` auf Primitives, Navigation, Modals, Formularen und Hauptaktionen.
- **Zustand sichtbar machen:** `data-state="open|closed|active|inactive"` auf Toggles, Tabs und Dialogen.
- **ARIA-Pflicht:**
  - Jeder `role="dialog"` trägt `aria-modal="true"` und `aria-labelledby`.
  - Tab-Leisten nutzen `<Tabs>` (`role="tablist"` / `role="tab"` / `role="tabpanel"`).
  - Asynchrone Status-Updates (Toasts, Streams, Task-Fortschritt) liegen in `aria-live="polite"`-Regionen.
