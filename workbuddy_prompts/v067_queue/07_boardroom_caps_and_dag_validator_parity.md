# WORKBUDDY PROMPT 07 — Boardroom Slot-Caps / Duplikat-Schutz & M121/DAG-Validator-Parität

- **Welle:** Welle B (Tag 3–4) | **Audit-IDs:** `13-02`, `14-01`, `02-02`, `02-03`, `02-04`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `05`, `06`, `08` (disjunkte Dateien)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Ratchet-Regel:** `archon/routers/boardroom.py` steht auf Ratchet `1369` (`<= 1369` halten!). `backend/dag_spec_tools.py` liegt bei `322` LOC (unter `360` halten!). `backend/dag_validation.py` steht auf Ratchet `421` (`<= 421` halten!).
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `archon/routers/boardroom.py` Zeilen 70–115 (Request-Model mit `slots`) und Zeilen 705–755 (Slot-Validierung & Doppelbesetzung).
2. `backend/dag_spec_tools.py` Zeilen 190–322 und `backend/dag_validation.py` Zeilen 170–230 (`max_budget_eur`, `max_nodes`, `plugin`-Handling).
3. `tests/test_m121_dag_spec_tools.py` (muss grün bleiben!).

## Aufgabe (Schritt für Schritt)
1. **Fix `13-02` & `14-01` in `archon/routers/boardroom.py` (LOC `<= 1369`!):**
   - Setze auf `slots` im Pydantic-Request-Model eine harte Obergrenze (`max_length=12`, plus `rounds` gedeckelt z. B. `ge=1, le=6`, falls noch unbegrenzt), damit `slots × rounds` niemals unbegrenzt LLM-Calls auslösen kann.
   - Verhindere Doppelbesetzung derselben `profile_id` in mehreren Slots einer Debatte (HTTP `400` mit klarer Meldung bei doppelter `profile_id`).
2. **Fix `02-02`, `02-03`, `02-04` in `backend/dag_spec_tools.py` (LOC `<= 360`!):**
   - Prüfe `max_budget_eur` im strikten DAG-Validator (`validate_dag_strict`): wenn `max_budget_eur` fehlt oder `<= 0` oder `> MAX_DAG_BUDGET_EUR` (gleicher Grenzwert wie in `backend/dag_validation.py`), melde einen klaren Validierungsfehler (RFC-6901 Pointer `/max_budget_eur`) — oder bei optionalem `require_budget_cap: bool = True` standardmäßig strikt!
   - Entferne jede falsche Aussage zu nicht-existentem Plugin-Support (`02-02`): wenn ein `plugin`-Knotentyp nicht unterstützt wird, liefere einen ehrlichen Validierungsfehler statt Scheinsupport.
   - Synchronisiere `max_nodes` (`100`) und Pflicht-Prüfungen mit `backend/dag_validation.py`.
3. **Tests in `tests/test_p07_boardroom_and_dag_parity.py`:**
   - Boardroom-Request mit 13 Slots → `422` (Pydantic `max_length=12`).
   - Boardroom-Request mit doppelter `profile_id` in zwei Slots → `400`.
   - `validate_dag_strict` lehnt DAG ohne `max_budget_eur` (oder mit `max_budget_eur <= 0`) und nicht unterstützte `plugin`-Nodes sauber mit JSON-Pointer ab.
   - `tests/test_m121_dag_spec_tools.py` bleibt 100 % grün (ggf. Test-Fixtures um `max_budget_eur: 1.0` ergänzen, falls sie das Feld vorher ausließen).

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p07_boardroom_and_dag_parity.py tests/test_m121_dag_spec_tools.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy archon/routers/boardroom.py backend/dag_spec_tools.py tests/test_p07_boardroom_and_dag_parity.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check archon/routers/boardroom.py backend/dag_spec_tools.py tests/test_p07_boardroom_and_dag_parity.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "fix(orchestration): Boardroom Slot-Cap/Duplikat-Guard & M121-DAG-Validator-Paritaet (13-02/14-01/02-02..04)"`
