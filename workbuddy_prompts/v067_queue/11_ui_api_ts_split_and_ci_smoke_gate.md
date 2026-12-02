# WORKBUDDY PROMPT 11 — `ui/src/lib/api.ts` (2.624 LOC) modular splitten, `RadarTab` Memoization & CI-Smoke-Job

- **Welle:** Welle C (Tag 5–6) | **Audit-IDs:** `08-07`, `08-08`, `09-Med (UI-Smoke in CI)`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Reihenfolge:** **Erst NACH Prompt `10` ausführen!**
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **100 % Abwärtskompatibilität:** Kein einziger Import in `ui/src/views/**` darf brechen! `ui/src/lib/api.ts` bleibt als Barrel-Datei (`export * from "./api/..."`), sodass alle bestehenden Imports aus `../../lib/api` ohne Änderung weiterfunktionieren.
4. **UI-Hygiene:** 0 × `any`, 0 × `dangerouslySetInnerHTML`, 0 × `style={{` in `ui/src/`. Jedes neue Submodul in `ui/src/lib/api/` `<= 400 LOC`.
5. PowerShell 5.1: kein `&&`.

## Pflicht-Lektüre vor dem Schreiben
1. `ui/src/lib/api.ts` — Sektionsübersicht (alle `export` Funktions- und Typgruppen kartieren).
2. `ui/src/views/watchdog/RadarTab.tsx` (oder Suche nach `RadarTab` in `ui/src/views/`).
3. `.github/workflows/ci.yml` — Job `1b` (wo aktuell `ui/` `npm run typecheck` und `npm run build` laufen).

## Aufgabe (Schritt für Schritt)
1. **Fix `08-07` — `ui/src/lib/api.ts` sauber zerlegen:**
   - Verschiebe den Core-HTTP-Client (`apiFetch`, `ApiError`, Error-Parsing, `traceparent`-Header) nach `ui/src/lib/api/client.ts`.
   - Gruppiere die Domain-Endpoints sauber in 6–8 thematische Module (`<= 400 LOC` je Datei), z. B.:
     - `ui/src/lib/api/system.ts` (Settings, Backup, Update, Health, Auth, Credentials)
     - `ui/src/lib/api/operations.ts` (Kanban, Calendar, Org, Workflows, Usecases)
     - `ui/src/lib/api/agents.ts` (Profiles, Chat, Boardroom)
     - `ui/src/lib/api/security.ts` (Approvals, Guardian, Watchdog, Egress)
     - `ui/src/lib/api/knowledge.ts` (Library, Research, Showroom, Inbox)
     - `ui/src/lib/api/logs.ts` (Telemetry & Logs)
   - `ui/src/lib/api.ts` wird ein sauberer Barrel (`<= 60 LOC`), der alle Symbole unverändert re-exportiert.
2. **Fix `08-08` — `RadarTab` Render-Optimierung:**
   - Finde `RadarTab` in `ui/src/views/` und wrappe teure Filter-/Sortier-Berechnungen mit `useMemo` sowie Listen-Zeilen/Subkarten mit `React.memo`, wo unnötige Re-Renders entstehen.
3. **Fix `09-Med` — CI-Verifikation für `ui/` schärfen:**
   - Prüfe `.github/workflows/ci.yml` Job `1b`: stelle sicher, dass `npm run typecheck`, `npm run build` und eine Hygiene-Prüfung (0 × `dangerouslySetInnerHTML` / `style={{` im echten Code) hart als CI-Step laufen, und dokumentiere den `npm run smoke` Workflow-Step (optional hinter laufendem Test-Server oder als dedizierter Step, ohne bestehende CI-Jobs ohne laufenden Backend-Server rot werden zu lassen).

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
Push-Location ui
npm run typecheck
if ($LASTEXITCODE -eq 0) { npm run build }
if ($LASTEXITCODE -eq 0) { npm run smoke }
$uiExit = $LASTEXITCODE
Pop-Location
Write-Host "ui_exit=$uiExit"
if ($uiExit -eq 0) { .\.venv\Scripts\python.exe -m pytest tests/test_med2_g_frontend.py tests/test_w7_a_ui.py -q }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "refactor(ui): api.ts modular gesplittet, RadarTab memoisiert & UI-CI-Checks gehaertet (08-07/08)"`
