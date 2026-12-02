# WORKBUDDY PROMPT 20 — Import-Zyklen Teil 2: `backend/db_paths.py` als echtes Layer-0-Blatt

- **Modell:** DeepSeek 4.1 Flash geeignet
- **Reihenfolge:** **Erst NACH Prompt `19` starten!** (Kein Konflikt mit `core_dispatcher.py`, `17`, `18`, `21`)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` sein.
2. **KEIN `git commit` und KEIN `git push`!** (Koordinator committet am Ende der Runde zentral.)
3. **Nie anfassen:** `core_dispatcher.py`, `main.py`, `config/architecture_budget.json`, `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Ratchets halten:**
   - `backend/db_paths.py`: aktuell `434` (Ratchet **`434`** — muss `<= 434` bleiben!)
   - `backend/tenant_context.py`: aktuell `1008` (Ratchet **`1030`** — muss `<= 1030` bleiben!)
   - Prüfe den Ratchet von `backend/db_consolidation.py` in `config/architecture_budget.json` vor dem Editieren!
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `backend/db_paths.py` — suche ALLE Stellen, die `backend.db_consolidation` oder `backend.tenant_context` importieren (auch innerhalb von Funktionen!).
2. `backend/tenant_context.py` und `backend/db_consolidation.py` — prüfe, wo sie `backend.db_paths` importieren und wie die aufgerufenen Funktionen aussehen.

## Aufgabe (Schritt für Schritt)
1. **Entkoppeln der 2 ausgehenden Zyklus-Kanten in `backend/db_paths.py` (`<= 434` LOC):**
   - `backend.db_paths -> backend.tenant_context`
   - `backend.db_paths -> backend.db_consolidation`
   - Ersetze beide direkten/lazy Importe durch explizite Callback-Registrierungen in `backend/db_paths.py`:
     - `register_tenant_resolver(fn)` (liefert aktiven Tenant / Tenant-DB-Pfad)
     - `register_consolidation_resolver(fn)` (liefert konsolidierte DB-Mapping-Funktion)
   - Registriere beide Callbacks beim Modul-Import in `backend/tenant_context.py` und `backend/db_consolidation.py` (je 1–2 Zeilen).
   - **Wichtig für Tests, die nur `db_paths` importieren:** Wenn ein Test `resolve_db(...)` ruft, ohne zuvor `tenant_context` importiert zu haben, muss das bestehende Default-Verhalten (z. B. `ARCHON_DATA_DIR` / `data/` Fallback) 100 % erhalten bleiben!
2. **Tests in `tests/test_p20_db_paths_leaf.py`:**
   - AST-Test: `backend/db_paths.py` hat **0** `Import`/`ImportFrom`-Knoten auf `backend.tenant_context` oder `backend.db_consolidation`.
   - Funktionstest: `resolve_db("agentic_memory.db")` funktioniert sowohl standalone als auch nach Import von `backend.tenant_context` + `backend.db_consolidation`.
   - Bestehende Tenant-/DB-Tests laufen unverändert grün.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p20_db_paths_leaf.py tests/test_audit_quickwins_20261202.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/db_paths.py backend/tenant_context.py backend/db_consolidation.py tests/test_p20_db_paths_leaf.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/db_paths.py backend/tenant_context.py backend/db_consolidation.py tests/test_p20_db_paths_leaf.py }
```

## Abschluss
**KEIN `git commit`!** Melde kurz: LOC-Werte der 3 Dateien und alle Test-/MyPy-/Ruff-Ergebnisse.
