# WORKBUDDY PROMPT 19 — Import-Zyklen Teil 1: `trace_context` & `autonomy_settings` als saubere Layer-0-Blätter

- **Modell:** DeepSeek 4.1 Flash geeignet
- **Parallel laufbar mit:** Prompt `17`, `18`, `21` (**VOR Prompt `20`**)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` sein.
2. **KEIN `git commit` und KEIN `git push`!** (Parallele Arbeit aktiv — der Koordinator committet zentral und zieht danach die gesunkenen Zyklus-Ratchets in `config/architecture_budget.json` sauber nach.)
3. **Nie anfassen:** `core_dispatcher.py`, `main.py`, `backend/db_paths.py`, `config/architecture_budget.json`, `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Ratchets halten:**
   - `backend/trace_context.py`: aktuell `1000` (Ratchet `1002` — muss `<= 1002` bleiben!)
   - `backend/autonomy_settings.py`: aktuell `469` (Ratchet `469` — muss `<= 469` bleiben!)
5. **Das Callback-Muster:** Genau wie bei `warrant_registry.set_warrant_verifier(...)` werden Rück-Importe aus höheren Modulen durch eine kleine Callback-Registrierung ersetzt (`register_..._hook(fn)`), die das höhere Modul beim Import aufruft! Das höhere Modul importiert das Basis-Modul bereits — das Basis-Modul importiert das höhere Modul **gar nicht mehr** (weder oben noch lazy in einer Funktion, denn der AST-Checker zählt beides!).
6. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. Suche in `backend/trace_context.py` alle Import-Zeilen von:
   - `backend.metrics_collector`
   - `backend.otel_tracer`
   - `backend.trace_bridge`
2. Suche in `backend/autonomy_settings.py` alle Import-Zeilen von:
   - `backend.audit_log`
   - `backend.context_compactor`
   - `backend.privacy_router`
3. Prüfe die Zielmodule (`metrics_collector.py`, `otel_tracer.py`, `trace_bridge.py`, `audit_log.py`, `context_compactor.py`, `privacy_router.py`), ob sie jeweils schon `trace_context` bzw. `autonomy_settings` importieren — dort jeweils den 1-Zeiler `register_...` aufrufen (LOC-neutral bleiben!).

## Aufgabe (Schritt für Schritt)
1. **Entkoppeln von `backend/trace_context.py` (`<= 1002` LOC):**
   - Entferne die **3 ausgehenden Importe** nach `backend.metrics_collector`, `backend.otel_tracer` und `backend.trace_bridge`.
   - Ersetze sie durch saubere Callback-Registrierungen (z. B. `register_trace_error_sink(fn)`, `register_otel_span_hook(fn)`, `register_trace_bridge_hook(fn)` — Default `None` mit sicherem No-Op/Fallback).
   - Registriere die Hooks beim Modul-Import in den jeweiligen Zielmodulen (je max. 1–2 Zeilen; achte auf deren LOC-Ratchets in `config/architecture_budget.json`!).
2. **Entkoppeln von `backend/autonomy_settings.py` (`<= 469` LOC):**
   - Entferne die **3 ausgehenden Importe** nach `backend.audit_log`, `backend.context_compactor` und `backend.privacy_router`.
   - Ersetze sie durch kleine Hook-Callbacks (z. B. `register_autonomy_audit_hook(fn)`, `register_autonomy_change_listener(fn)`), die von den Zielmodulen registriert werden.
3. **Tests in `tests/test_p19_layer0_cycle_breakers.py`:**
   - AST-Test: `backend/trace_context.py` enthält **0** `Import`/`ImportFrom`-Knoten auf `backend.metrics_collector`, `backend.otel_tracer`, `backend.trace_bridge`.
   - AST-Test: `backend/autonomy_settings.py` enthält **0** `Import`/`ImportFrom`-Knoten auf `backend.audit_log`, `backend.context_compactor`, `backend.privacy_router`.
   - Verhaltenstest: Registrierte Hooks werden bei Trace-/Settings-Änderung tatsächlich aufgerufen; ohne registrierten Hook crasht nichts.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p19_layer0_cycle_breakers.py tests/test_p10_tracing_and_proxy.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/trace_context.py backend/autonomy_settings.py tests/test_p19_layer0_cycle_breakers.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/trace_context.py backend/autonomy_settings.py tests/test_p19_layer0_cycle_breakers.py }
```

## Abschluss
**KEIN `git commit`!** Melde kurz: welche 6 Kanten entfernt wurden, LOC-Werte aller berührten Dateien und alle Test-/MyPy-/Ruff-Ergebnisse.
