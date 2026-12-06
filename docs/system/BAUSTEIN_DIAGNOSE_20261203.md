# Baustein-Diagnose — warum Baustein-Änderungen nicht ankommen

Erzeugt am 03.12.2026. Quelle: `config/design_themes.json` (Bausteine) gegen
`static/css/themes.css` + `static/custom.css` (Alt-Regeln).

Eine Regel ist ein **Konflikt**, wenn sie (a) die Baustein-Klasse im Selektor führt,
(b) dieselbe Eigenschaft setzt und (c) `!important` benutzt.

## `os-workspace` — keine Konflikte

## `os-sidebar` — keine Konflikte

## `os-nav-btn` — keine Konflikte

## `os-island` — 1 Konflikt(e)

| Quelle | Selektor | Eigenschaft | Alt-Regel | Baustein-Wert |
|---|---|---|---|---|
| themes.css | `.shadcn-card.os-island:not([class*="h-full"]):not([class*="h-1/2"]):no` | height | `auto` | `auto` |

## `os-island-header` — keine Konflikte

## `os-card` — keine Konflikte

## `os-kanban-col` — 5 Konflikt(e)

| Quelle | Selektor | Eigenschaft | Alt-Regel | Baustein-Wert |
|---|---|---|---|---|
| themes.css | `div#ops-kanban-columns-container > .os-kanban-col,
div#ops-kanban-colu` | border-width | `1px` | `1px` |
| themes.css | `div#ops-kanban-columns-container > .os-kanban-col,
div#ops-kanban-colu` | border-style | `solid` | `solid` |
| themes.css | `div#ops-kanban-columns-container > .os-kanban-col > div.flex-1,
div#op` | border-width | `0px` | `1px` |

## `os-kanban-card` — keine Konflikte

## `os-btn-primary` — keine Konflikte

## `os-btn-secondary` — keine Konflikte

## `os-input` — keine Konflikte

## `os-badge` — keine Konflikte

## `os-pill` — keine Konflikte

## `os-console` — keine Konflikte

## `os-modal` — keine Konflikte

## Übersicht

| Baustein | Eigenschaften | Konflikte |
|---|---|---|
| `os-workspace` | 12 | 0 |
| `os-sidebar` | 5 | 0 |
| `os-nav-btn` | 7 | 0 |
| `os-island` | 14 | 1 |
| `os-island-header` | 5 | 0 |
| `os-card` | 7 | 0 |
| `os-kanban-col` | 4 | 5 |
| `os-kanban-card` | 11 | 0 |
| `os-btn-primary` | 8 | 0 |
| `os-btn-secondary` | 7 | 0 |
| `os-input` | 6 | 0 |
| `os-badge` | 8 | 0 |
| `os-pill` | 8 | 0 |
| `os-console` | 7 | 0 |
| `os-modal` | 7 | 0 |
## Teil 2 — Wo hängen die Baustein-Klassen wirklich?

Auszählung über 21 Markup-Dateien + alle JS-Renderer:

| Baustein | Treffer im Code | Status |
|---|---|---|
| `os-workspace` | 1 | aktiv |
| `os-sidebar` | 1 | aktiv |
| `os-nav-btn` | 5 | aktiv |
| `os-island` | 6 | aktiv |
| `os-island-header` | 1 | aktiv |
| `os-card` | 2 | aktiv |
| `os-kanban-col` | 7 | aktiv |
| `os-kanban-card` | 3 | aktiv |
| `os-btn-primary` | 5 | aktiv |
| `os-btn-secondary` | 3 | aktiv |
| `os-input` | 2 | aktiv |
| `os-badge` | 4 | aktiv |
| `os-pill` | 4 | aktiv |
| `os-console` | 3 | aktiv |
| `os-modal` | 5 | aktiv |
| `os-logo` | 1 | aktiv |
| `os-workspace--v2` | 0 | **nicht vorhanden** |

**Befund:** 14 von 17 Bausteinen kommen im Code nicht vor. Der Editor bearbeitet
Klassen, die kein Element trägt — Änderungen können nicht sichtbar werden.

## Teil 3 — Vorschlag: Bausteine aus dem echten Code ableiten

| Neuer Baustein | zugrunde liegende Klasse | Vorkommen |
|---|---|---|
| `os-sidebar-item` | `.archon-nav-item` | 21 |
| `os-view` | `.shadcn-view` | 15 |
| `os-panel-card` | `.prof-panel-card` | 25 |
| `os-card` | `.shadcn-card` | 15 |
| `os-box-card` | `.prof-box-card` | 9 |
| `os-btn-primary` | `.shadcn-btn-primary` | 6 |
| `os-btn-secondary` | `.shadcn-btn-outline` | 13 |
| `os-badge` | `.shadcn-badge` | 12 |
| `os-badge-outline` | `.shadcn-badge-outline` | 7 |
| `os-tag` | `.archon-tag` | 6 |
| `os-modal` | `.archon-modal-layer` | 38 |
| `os-modal-shade` | `.archon-modal-shade` | 41 |
| `os-header-tile` | `.ops-header-tile` | 11 |
| `os-demo-card` | `.archon-demo-card` | 11 |
| `os-cat-btn` | `.prof-cat-btn` | 6 |
| `os-kanban-col` | `.os-kanban-col` | 7 |
| `os-title` | `.prof-title` | 6 |

Diese 17 Bausteine existieren nachweislich im Code. Sie ersetzen die bisherige
Liste (os-workspace, os-console, os-pill, os-island-header …), die nirgends greift.

---

## Teil 4 — VOLLSTÄNDIGER Scan inkl. React-UI (03.12.2026)

Vorheriger Scan (21 Dateien) war **unvollständig**: Die React-UI unter `ui/src` war nicht erfasst.

### Abdeckung jetzt

| Quelle | Dateien |
|---|---|
| `ui/src` (React, .tsx/.ts) | 288 |
| davon View-Dateien | 247 |
| davon Modal/Dialog/Drawer/Sheet | 14 |
| `static/index.html` + `static/views/*.html` (Legacy) | 21 |
| `static/js/*.js` (Legacy-Renderer) | ~60 |

### Echte Bausteine der React-UI (Nutzungszahlen)

| Komponente | Verwendungen | Varianten |
|---|---|---|
| `Button` | 346 | primary, secondary, ghost, danger, success × xs, sm, md, icon |
| `Badge` | 305 | laut Badge.tsx |
| `Skeleton` | 148 | — |
| `Input` | 127 | — |
| `Card` / `CardHeader` | 89 / 31 | — |
| `EmptyState` | 65 | — |
| `Select` | 53 | — |
| `Tabs` | 16 | — |
| `ChatPanel` | 5 | ChatComposer/ChatThread/ChatMessageBubble je 1 |
| Modal-Familie | 14 Dateien | ModalShell + 13 Dialoge (AuditDetail, NewTask, PluginConfig, TaskDetailDrawer …) |

### Design-Tokens

**41 CSS-Variablen** steuern die React-UI, u. a. `--accent-primary`, `--accent-primary-hover`,
`--accent-soft`, `--border-subtle/-default/-strong`, `--radius-sm/-md/-lg/-full`,
`--surface-card`, `--shadow-xs`, `--text-primary/-secondary`.

### Konsequenz für das Baustein-Studio

Die React-Komponenten stylen sich über **CSS-Variablen und TS-Varianten-Maps** — nicht über
CSS-Klassen wie `shadcn-card`. Ein Studio, das CSS-Klassen schreibt, kann die React-UI
**prinzipiell nicht** verändern. Genau deshalb blieben Baustein-Änderungen wirkungslos.

Zwei Ebenen sind zu trennen:

1. **Tokens (41)** — als CSS-Variablen schreibbar → wirken in React **und** Legacy. Studio-fähig.

2. **Komponenten-Varianten** (Button/Badge/Card/…) — stehen in `.tsx`-Dateien → Änderung ist Code + Rebuild, kein Studio-Thema.
