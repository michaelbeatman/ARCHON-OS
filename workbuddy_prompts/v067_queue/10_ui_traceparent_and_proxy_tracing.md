# WORKBUDDY PROMPT 10 — End-to-End W3C-`traceparent` in React UI, Reverse-Proxy & Security-Header

- **Welle:** Welle C (Tag 5–6) | **Audit-IDs:** `16-01`, `16-02`, `16-04`, `16-05`, `09-Med (Security-Header)`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `09` (**MUSS vor Prompt `11` laufen**, da beide `ui/src/lib/api.ts` berühren!)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **LOC-Ratchet-Regel:** `backend/trace_context.py` steht auf Ratchet `1002` (`<= 1002` halten!). `utils/reverse_proxy.py` hat `255` LOC (unter `300` halten).
4. **UI-Hygiene:** 0 × `any`, 0 × `dangerouslySetInnerHTML`, 0 × `style={{` in `ui/src/`.
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `ui/src/lib/api.ts` Zeilen 1–120 (zentraler `request` / `apiFetch` Helper).
2. `utils/reverse_proxy.py` Zeilen 1–30 und 95–240 (Header-Weiterleitung & entfernte Security-Header).
3. `backend/trace_context.py` Zeilen 195–250 (Ingress-Span-Fork).

## Aufgabe (Schritt für Schritt)
1. **Fix `16-05` in `ui/src/lib/trace.ts` (neu, `<= 45 LOC`) + Einbindung in `ui/src/lib/api.ts`:**
   - Schreibe einen winzigen W3C-TraceContext-Generator `createTraceparent(): string` (nutzt `crypto.getRandomValues`, erzeugt `00-<32-hex-trace-id>-<16-hex-span-id>-01`).
   - Sende bei jedem API-Call in `ui/src/lib/api.ts` den Header `traceparent` mit (sofern nicht bereits explizit gesetzt).
2. **Fix `16-04` & `09-Med` in `utils/reverse_proxy.py`:**
   - Propagiere eingehende `traceparent`, `tracestate` und `X-Trace-Id` Header an das Upstream-Ziel weiter und spiegele `X-Trace-Id`/`traceparent` aus der Antwort zurück.
   - Prüfe Zeile ~9: entferne Security-Header (`X-Content-Type-Options`, `Referrer-Policy`) **nicht** pauschal auf Archon-eigenen Responses — setze zumindest `X-Content-Type-Options: nosniff` und `Referrer-Policy: strict-origin-when-cross-origin` (Embed-Header `X-Frame-Options` nur dort entfernen, wo iframe-Embed explizit für lokale Embed-UIs gewünscht ist, und dokumentiere dies klar).
3. **Fix `16-01/02` in `backend/trace_context.py` (LOC `<= 1002`!):**
   - Stelle sicher, dass beim Ingress-Übernehmen eines gültigen `traceparent` immer eine **neue** lokale Server-`span_id` erzeugt wird (Parent bleibt die Client-`span_id`, `trace_id` bleibt unverändert) und Response-Header diese reale Server-`span_id` tragen. Prüfe bestehende Trace-Tests (`tests/test_r3_f9_tracing.py` o. ä.), damit kein bestehender Vertrag bricht!
4. **Tests in `tests/test_p10_tracing_and_proxy.py`:**
   - Ingress mit eingehendem `traceparent` behält `trace_id`, erzeugt aber eine abweichende `span_id`.
   - `reverse_proxy` reicht `traceparent`/`X-Trace-Id` weiter.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p10_tracing_and_proxy.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/trace_context.py utils/reverse_proxy.py tests/test_p10_tracing_and_proxy.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/trace_context.py utils/reverse_proxy.py tests/test_p10_tracing_and_proxy.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
if ($LASTEXITCODE -eq 0) { Push-Location ui; npm run typecheck; if ($LASTEXITCODE -eq 0) { npm run build }; $u=$LASTEXITCODE; Pop-Location; exit $u }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "feat(tracing): W3C-traceparent in React UI, Reverse-Proxy-Propagation & Ingress-Fork (16-01/04/05)"`
