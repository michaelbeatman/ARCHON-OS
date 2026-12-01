# Archon OS Next UI — Migration Guide (`ui/`)

Strangler-Fig-Migration parallel zum bestehenden UI (`/` -> `static/index.html`).
Das klassische UI sowie `static/` bleiben unverändert lauffähig.

## Ordnerstruktur
- `ui/src/styles/tokens.css` — Zentrales Design-Token-System (Light + Dark, Radien, Farben, Fokus-Ringe).
- `ui/src/components/ui/` — Wiederverwendbare Primitives (`Button`, `Card`, `Badge`, `Tabs`, `Input`, `Select`, `Skeleton`, `EmptyState`).
- `ui/src/components/chat/` — Gemeinsamer Chat-Baukasten (`ChatPanel`, `ChatThread`, `ChatComposer`, `ChatMessageBubble`), geteilt von `/app/chat` und dem Direkt-Chat in `/app/profiles`.
- `ui/src/lib/api.ts` — Zentraler `fetch`-Wrapper (`credentials: "include"`, `ApiError`, `AbortSignal`).
- `ui/src/lib/i18n.tsx` — Lädt die bestehenden 11 Locales aus `/static/locales/<lang>.json` (SSOT).
- `ui/src/lib/theme.tsx` — Light/Dark-Theme-State (`data-theme` + `.dark`).
- `ui/src/views/` — 18 migrierte Views (`logs`, `watchdog`, `usecases`, `approvals`, `guardian`, `credentials`, `research`, `inbox`, `showroom`, `library`, `profiles`, `operations`, `calendar`, `org`, `chat`, `boardroom`, `settings`, `workflows`) und zentrale Routen-Registry (`registry.tsx`).
- `ui/scripts/smoke-routes.mjs` — Playwright-Smoke-Suite (`npm run smoke`) für alle registrierten `/app/*`-Routen in headless Chromium.

## Namenskonventionen & Modularität
- Views: PascalCase + Suffix `View.tsx` (z. B. `LogStreamView.tsx`, `KanbanView.tsx`).
- **Dateigröße (<= 400 Zeilen/Datei):** Komplexe Views mit mehreren Sub-Tabs oder Formularen in einen eigenen Ordner aufteilen (z. B. `ui/src/views/watchdog/WatchdogView.tsx`, `RadarTab.tsx`, `FreeTierTab.tsx`, `SourcesTab.tsx`), damit keine neuen Monolithen entstehen.
- Komponenten: PascalCase (`AuditDetailModal.tsx`), Utilities/Hooks: camelCase (`useI18n`, `apiFetch`).
- Keine zweite Übersetzungsdatei: bestehende Keys aus `static/locales/*.json` über `t(key, fallback, params)` (inkl. `{var}`-Interpolation) nutzen.
- Keine `dangerouslySetInnerHTML` ohne Sanitizer; keine Secrets/Tokens loggen; keine `style={{...}}`-Inline-Styles.

## Neue View registrieren
1. Endpunkte und Datenstrukturen aus `static/views/*` und `static/index.html` bzw. `static/js/*` prüfen (nicht raten).
2. Typen ggf. mit `npm run gen:types` (gegen `http://127.0.0.1:8501/openapi.json`) aktualisieren oder in `src/lib/api.ts` ergänzen.
3. View unter `ui/src/views/<Name>View.tsx` mit den Primitives aus `@/components/ui` und Tokens aus `tokens.css` bauen.
4. Route in `ui/src/views/registry.tsx` per `lazy(() => import(...))` in `APP_ROUTES` eintragen (Pfad ohne `/app`-Präfix, z. B. `"/kanban"`), damit jede View als eigener Code-Splitting-Chunk geladen wird.
5. Client-Routing, Theme-Wechsel (Light/Dark) und Sprachwechsel (DE/EN) prüfen.

## Entwicklung & Build
- Dev-Server: `cd ui; npm run dev` (Port `5173`, Proxy `/api`, `/ws`, `/static` -> `http://127.0.0.1:8501`).
- Production-Build: `cd ui; npm run build` (Output nach `ui/dist/`, ausgeliefert unter `http://127.0.0.1:8501/app/`).

## Pflicht-Checks vor Abschluss
1. `cd ui; npm run typecheck` -> 0 Fehler.
2. `cd ui; npm run build` -> 0 Fehler.
3. `cd ui; npm run smoke` -> alle 18 `/app/*`-Routen grün (0 `pageerror`, 0 `console.error`, Theme-Toggle & Sidebar-Scroll PASS).
4. Hygiene: 0 × `dangerouslySetInnerHTML`, 0 × inline `style={{...}}` in `ui/src/`.
5. Python-Regressionen (PowerShell, kein `&&`):
   `.\.venv\Scripts\python.exe -m pytest tests/test_med2_g_frontend.py tests/test_d2_main_characterization.py tests/test_d2_router_special_blocks.py -q`
