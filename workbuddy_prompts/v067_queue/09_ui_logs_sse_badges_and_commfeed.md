# WORKBUDDY PROMPT 09 — React-UI Live-UX: `/app/logs` SSE-Stream, Kanban-Badges & CommFeed-Refresh

- **Welle:** Welle C (Tag 5–6) | **Audit-IDs:** `01-01`, `01-02`, `01-03`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `10` (**vor** Prompt `11`)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **UI-Hygiene (hart!):** **0 × `dangerouslySetInnerHTML`**, **0 × `style={{`**, **0 × `any`** in `ui/src/`. Jede geänderte Datei unter `450 LOC` halten.
4. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
5. PowerShell 5.1: kein `&&`, Node/npm immer im Ordner `ui/`.

## Pflicht-Lektüre vor dem Schreiben
1. `ui/src/views/logs/useLogStream.ts` (komplett, 251 Zeilen) + prüfe im Backend, ob ein SSE-Endpunkt wie `/api/v1/logs/stream` oder `/api/logs/stream` bereits existiert!
2. `ui/src/views/operations/shared.ts` Zeilen 165–210 (`STATUS_BADGES`).
3. `ui/src/views/operations/CommFeedTab.tsx` (oder `ui/src/views/` Suche nach `CommFeedTab.tsx`).

## Aufgabe (Schritt für Schritt)
1. **Fix `01-01` in `ui/src/views/logs/useLogStream.ts`:**
   - Prüfe zuerst per Grep im Backend (`archon/routers/`), unter welchem Pfad der echte Log-SSE-Stream (`text/event-stream`) bereitsteht.
   - Nutze in `useLogStream.ts` primär `EventSource` (bzw. `fetch`-Stream falls Auth-Header nötig) gegen den echten Backend-SSE-Stream mit sauberem `onerror` → automatischem Fallback auf das bestehende Polling (`2.5s`), sodass `/app/logs` live streamt und bei Proxy-/Netzwerk-Unterbrechung trotzdem nie leer hängt. Clean `es.close()` im `useEffect`-Cleanup!
2. **Fix `01-03` in `ui/src/views/operations/shared.ts` (Zeilen ~180–190):**
   - Ergänze `STATUS_BADGES` um die echten Kanban-Backend-Statuswerte `todo`, `in_progress`, `review`, `done` (zusätzlich zu den bestehenden Einträgen, damit nichts bricht), mit sauberer deutscher Beschriftung und Token-Klassen aus dem Design-System.
3. **Fix `01-02` in `CommFeedTab.tsx`:**
   - Statt nur einmal bei Mount zu laden: ergänze einen sauberen Intervall-Refresh (z. B. alle 10s, pausiert bei `document.hidden`) plus manuellen „Aktualisieren“-Button mit Loading-Zustand und sauberem Cleanup beim Unmount.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
Push-Location ui
npm run typecheck
if ($LASTEXITCODE -eq 0) { npm run build }
if ($LASTEXITCODE -eq 0) { npm run smoke }
$uiExit = $LASTEXITCODE
Pop-Location
Write-Host "ui_exit=$uiExit"
if ($uiExit -eq 0) { .\.venv\Scripts\python.exe -m pytest tests/test_med2_g_frontend.py -q }
```
*Hinweis:* Für `npm run smoke` muss `ARCHON-OS` auf `http://127.0.0.1:8501` laufen (läuft normalerweise im Docker-Container). Alle 18/18 Routen müssen `PASS` melden (`0 pageerror`, `0 console.error`).

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "feat(ui): Live-SSE fuer /app/logs, Kanban-Status-Badges & CommFeed-Auto-Refresh (01-01/02/03)"`
