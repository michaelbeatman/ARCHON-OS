# WORKBUDDY PROMPT 06 — Audit-Events für Warrants, `AuditDispatchError`-Propagierung & Warrant-Lookup

- **Welle:** Welle B (Tag 3–4) | **Audit-IDs:** `05-01`, `05-02`, `04-02`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `05`, `07`, `08` (disjunkte Dateien)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Ratchet-Regel:** `backend/agent_router.py` (`2282`) und `archon/routers/v2_capabilities.py` (`1419`) stehen auf ihrem Ratchet — halte beide `<= Ratchet`! Prüfe auch den Ratchet von `backend/tool_warrants.py` in `config/architecture_budget.json`.
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `backend/agent_router.py` Zeilen 1690–1730 (`AuditDispatchError` und `ZeroEgressBlockedError` im `except`-Block).
2. `archon/routers/v2_capabilities.py` Zeilen 175–230 (Warrant-Issue und Warrant-Verify Endpunkte).
3. `backend/tool_warrants.py` Zeilen 80–145 (Warrant-Lookup pro `(session, tool)`).

## Aufgabe (Schritt für Schritt)
1. **Fix `05-01` in `backend/agent_router.py` (Zeilen ~1703–1710, LOC `<= 2282`!):**
   - Der `except`-Block im Modell-Fallback re-raised aktuell nur `ZeroEgressBlockedError`, sodass `AuditDispatchError` still in den nächsten Fallback-Provider durchfällt.
   - Re-raise `AuditDispatchError` (zusammen mit `ZeroEgressBlockedError`) **sofort** — ein Audit-Verstoß darf niemals still über ein Fallback-Modell umgangen werden!
2. **Fix `05-02` in `archon/routers/v2_capabilities.py` (Zeilen ~186–213, LOC `<= 1419`!):**
   - Schreibe bei jedem Warrant-Issue und jedem Warrant-Verify (Erfolg UND Ablehnung) ein strukturiertes Event via `audit_log.record_event(...)` (Event-Typen z. B. `warrant_issued`, `warrant_verified`, `warrant_denied`, ohne Secrets im Klartext).
3. **Fix `04-02` in `backend/tool_warrants.py` (Zeile ~104):**
   - Prüfe den Lookup pro `(session, tool)`: Wenn eine explizite `warrant_id` übergeben wird, ausschließlich diesen exakten Warrant prüfen (kein Fallback auf „neuesten Treffer“); wenn nur `(session, tool)` gesucht wird, ausschließlich **aktive, ungenutzte, nicht abgelaufene** Warrants mit passendem `tool` und `session_id` akzeptieren und bei Mehrdeutigkeit/Widerruf fail-closed ablehnen.
4. **Tests in `tests/test_p06_warrant_audit_and_dispatch_error.py`:**
   - `AuditDispatchError` im primären Provider-Call wird durchgereicht und löst keinen Fallback-Call aus.
   - Warrant-Issue und Warrant-Verify schreiben nachweisbar ein Audit-Event (via Spy/Mock auf `record_event`).
   - Abgelaufener oder widerrufener Warrant wird im Lookup nicht still durch einen anderen Treffer ersetzt.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p06_warrant_audit_and_dispatch_error.py tests/test_m3_audit_chain_egress_rbac.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/agent_router.py archon/routers/v2_capabilities.py backend/tool_warrants.py tests/test_p06_warrant_audit_and_dispatch_error.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/agent_router.py archon/routers/v2_capabilities.py backend/tool_warrants.py tests/test_p06_warrant_audit_and_dispatch_error.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "fix(audit): AuditDispatchError-Propagierung, Warrant-Audit-Events & strikter Lookup (05-01/02, 04-02)"`
