# WORKBUDDY PROMPT 14 — CI-Null-Gate reparieren, `architecture_budget.json` & Gate-Pins synchronisieren

- **Welle:** Welle D (Tag 7–9) | **Audit-IDs:** `09-01`, `09-02`, `09-03`, `09-04` + Entschlackungs-Check
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Reihenfolge:** **Erst NACH Prompts `01`–`13` ausführen**, damit alle Gate-Pins und Kennzahlen auf dem neuesten Stand landen!
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **Ehrliche Messung:** Niemals Ratchets blind anheben oder Tests mit `skip` abschalten — echte Kennzahlen aus `scripts/check_arch_boundaries.py` messen und dokumentieren.
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `.github/workflows/ci.yml` Zeilen 875–935 (`--emit-baseline ... || true` Null-Gate).
2. `config/architecture_budget.json` (Kopf + `audit_context` + `allowlists.mypy_errors` / `mypy_meta`).
3. `tests/test_fix_all_m9_ci.py`, `tests/test_m10_docs_fixes.py`, `tests/test_open_domain09_boundaries.py` (prüfe, welche Assertions dort rot sind!).
4. `scripts/sync_release_artifacts.py` (`sync_pins_to_head()`).

## Aufgabe (Schritt für Schritt)
1. **Fix `09-04` in `.github/workflows/ci.yml` (Zeilen ~892–916):**
   - Entferne wirkungsloses `|| true` am Architecture-/Baseline-Check, sodass ein echter Budget-Verstoß den CI-Job tatsächlich fehlschlagen lässt (statt immer grün zu melden).
2. **Fix `09-02` & `09-03` in `config/architecture_budget.json` & `docs/system/ARCHITECTURE_BUDGET_2026.md`:**
   - Prüfe, warum `test_m9_ratchets_were_remessured_with_the_real_gate` ggf. ein fehlendes `allowlists.mypy_meta` oder veraltete `audit_context`-Zahlen bemängelt, und ergänze/synchronisiere die real gemessenen Werte (Zyklen, `type: ignore`, `scope_files`, `mypy_meta`).
   - Widerspruch `finding_71` („kein Full-MyPy-Gate“) auflösen, da `ci.yml` den Full-Run-Ratchet tatsächlich ausführt.
3. **Fix `09-01` — Gate-Pins ehrlich nachziehen:**
   - Führe `.\.venv\Scripts\python.exe scripts/sync_release_artifacts.py --pins` aus (bzw. prüfe die Pin-Tests danach) und sorge dafür, dass alle 3 Gate-Testdateien (`test_fix_all_m9_ci.py`, `test_m10_docs_fixes.py`, `test_open_domain09_boundaries.py`) komplett grün sind.
4. **API-Surface-Telemetrie-Report (nur Read-Only-Snapshot):**
   - Führe `.\.venv\Scripts\python.exe scripts/audit_api_surface.py` (falls vorhanden) aus und notiere die Anzahl der `deprecated=True` Routen im Commit-Bericht, damit wir in v0.7.0 die 30 `/api/v2/content-machine/*` Routen gezielt abklemmen können.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe scripts/check_arch_boundaries.py
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m pytest tests/test_fix_all_m9_ci.py tests/test_m10_docs_fixes.py tests/test_open_domain09_boundaries.py tests/test_d2_main_characterization.py -q }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_doc_version_sync.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "fix(ci): CI-Null-Gate geschlossen, architecture_budget.json & Gate-Pins synchronisiert (09-01..04)"`
