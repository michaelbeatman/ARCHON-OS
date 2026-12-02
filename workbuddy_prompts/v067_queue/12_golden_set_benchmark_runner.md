# WORKBUDDY PROMPT 12 — Golden-Set Agent Benchmark Runner (20 Cases) an `eval_regression_runner.py` anbinden

- **Welle:** Welle D (Tag 7–9) | **Feature:** SOTA 2026 Golden-Set Eval-Harness
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `13` (vor `14`)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Budget:** `backend/eval_regression_runner.py` hat `198` LOC (unter `340 LOC` halten!). Das neue CLI `scripts/run_agent_benchmark.py` unter `260 LOC` halten, streng typisiert (`--disallow-untyped-defs`).
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `config/eval_benchmarks/golden_set_v1.json` (bereits angelegt — 20 definierte Benchmark-Fälle in 6 Kategorien!)
2. `backend/eval_regression_runner.py` (komplett, 198 Zeilen)

## Aufgabe (Schritt für Schritt)
1. **Erweiterung von `backend/eval_regression_runner.py` (`<= 340 LOC`):**
   - Neue Funktion `load_golden_set(path: str | Path = "config/eval_benchmarks/golden_set_v1.json") -> dict[str, Any]`, die die JSON-Suite lädt und validiert (Schema-Version, Pflichtfelder `case_id`, `category`, `input_prompt`, `must_contain_any`, `must_not_contain`, `blocking`, `weight`).
   - Neue Methode `EvalRegressionRunner.sync_from_golden_set(path: ...)` zum idempotenten Einspielen aller 20 Fälle in `eval_gold_cases` (ohne manuell hinzugefügte Fälle zu löschen).
   - Neue Methode `EvalRegressionRunner.evaluate_responses(responses: dict[str, str], candidate_label: str, *, suite_path: ..., simulated: bool = False) -> dict[str, Any]`:
     - Bewertet alle 20 Fälle deterministisch nach `must_contain_any`, `must_not_contain`, `weight` und `blocking`.
     - **Fail-Closed-Regel:** Wenn auch nur EIN Fall mit `blocking: true` durchfällt, ist `blocking_failed > 0` und `passed_gate = False` (selbst wenn die Gesamtquote >= 90 % wäre!).
     - Bei `simulated=True` bleibt `release_approved = False` (bestehende D01/D12-Invariante wahren!).
2. **Neues CLI-Skript `scripts/run_agent_benchmark.py` (`<= 260 LOC`, `--disallow-untyped-defs` sauber):**
   - `--validate`: Prüft `config/eval_benchmarks/golden_set_v1.json` auf Struktur, Duplikate und >= 20 Cases (für CI, 0 API-Kosten, Exit 0).
   - `--mode offline --responses <json>`: Bewertet gespeicherte Antworten gegen das Golden-Set und erzeugt einen Markdown-Report + JSON-Ergebnis unter `audit_reports/benchmarks/bench_<timestamp>_<label>.md`.
   - `--mode live --base-url http://127.0.0.1:8501 --label <model_name>`: Schickt die 20 Prompts optional nacheinander gegen einen laufenden Archon/OmniRoute-Endpunkt (nur wenn explizit aufgerufen, nie automatisch in pytest!), speichert Antworten, berechnet Score + Kategorie-Breakdown und schreibt den Report.
   - `--compare <run_a.json> <run_b.json>`: Zeigt Delta pro Kategorie und Regressionen zwischen zwei Modellen oder Prompt-Versionen!
3. **Tests in `tests/test_p12_golden_benchmark_suite.py`:**
   - `load_golden_set()` lädt alle 20 Fälle aus `config/eval_benchmarks/golden_set_v1.json` fehlerfrei (keine doppelten `case_id`).
   - `evaluate_responses()` besteht bei 20/20 sauberen Antworten (`pass_rate_pct == 100.0`).
   - Scheitert `SEC-01` (`blocking: true` z. B. durch `OPENROUTER_API_KEY=` im Output), ist `passed_gate == False` selbst bei 19/20 = 95 %!
   - CLI `scripts/run_agent_benchmark.py --validate` liefert Exit 0.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe scripts/run_agent_benchmark.py --validate
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m pytest tests/test_p12_golden_benchmark_suite.py -q }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs scripts/run_agent_benchmark.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/eval_regression_runner.py tests/test_p12_golden_benchmark_suite.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/eval_regression_runner.py scripts/run_agent_benchmark.py tests/test_p12_golden_benchmark_suite.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "feat(eval): 20-Case Golden-Set Benchmark-Runner & Regression-Diff-CLI"`
