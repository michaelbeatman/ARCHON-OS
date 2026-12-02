# WORKBUDDY PROMPT 02 — LLM `finish_reason` / Truncation-Guard & Anti-Slop-Default-Fix

- **Welle:** Welle A (Tag 1–2) | **Audit-IDs:** `12-01`, `12-07`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `01`, `03`, `04` (disjunkte Dateien)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei 100 % grünen Gates.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Ratchet-Regel:** `backend/agent_router.py` (Ratchet `2282`) und `backend/eval_gates.py` (Ratchet `798`) stehen auf ihrem Ratchet. Schreibe die neue Prüflogik in ein neues Modul `backend/llm_finish_guard.py` (`<= 150 LOC`, strikt typisiert) und halte `agent_router.py <= 2282` sowie `eval_gates.py <= 798`!
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `backend/agent_router.py` — suche nach `choices`, `parse_omniroute_response`, `content` und Rückgabe-Dicts der LLM-Aufrufe.
2. `backend/eval_gates.py` Zeilen 255–315 (Anti-Slop-Score-Default `100.0`).

## Aufgabe (Schritt für Schritt)
1. **Neues Modul `backend/llm_finish_guard.py` (`<= 150 LOC`, `--disallow-untyped-defs` sauber):**
   - `extract_finish_reason(payload: Any) -> str`: extrahiert normalisiert (lowercase) `finish_reason` (OpenAI/OmniRoute: `choices[0].finish_reason`) oder `stop_reason` (Anthropic: `stop_reason`) oder `done_reason` (Ollama: `done_reason`). Gibt `""` zurück, wenn keines vorhanden.
   - `TRUNCATION_REASONS = frozenset({"length", "max_tokens", "token_limit", "content_filter"})`
   - `is_truncated_reason(reason: str) -> bool`
   - `inspect_llm_completion(payload: Any, text: str) -> dict[str, Any]`: liefert `{"finish_reason": str, "truncated": bool, "warning": Optional[str]}` und loggt eine klare `WARNING`, sobald `truncated is True` (inkl. Reason und Textlänge).
2. **Verdrahtung in `backend/agent_router.py` (LOC `<= 2282`!):**
   - Im Response-Parser (`parse_omniroute_response` bzw. zentralen Completion-Pfad) `inspect_llm_completion()` aufrufen.
   - Wenn `truncated` erkannt wird: im Metadaten-/Result-Objekt (bzw. Logging + gut sichtbarem Marker `[TRUNCATED: finish_reason=length]` oder Attribut, ohne bestehende Return-Typ-Verträge zu brechen) festhalten, damit Truncation niemals still als fehlerfreier Abschluss durchgeht.
3. **Fix `12-07` in `backend/eval_gates.py` (Zeilen ~277–280, LOC `<= 798`!):**
   - Wenn kein Anti-Slop-Score berechnet werden konnte (`None`), darf der Fallback **nicht** `100.0` (perfekter Score!) sein, sondern `0.0` (fail-closed) bzw. expliziter Hinweis `score_missing=True` — prüfe zuerst bestehende Tests auf `eval_gates.py`, damit kein gewollter Test bricht; falls ein alter Test `100.0` erwartet, prüfe warum und dokumentiere sauber.
4. **Tests in `tests/test_p02_finish_reason_and_eval_default.py`:**
   - OpenAI `finish_reason="length"` → `truncated=True`.
   - Anthropic `stop_reason="max_tokens"` → `truncated=True`.
   - Ollama `done_reason="length"` → `truncated=True`.
   - Normales `finish_reason="stop"` / `"end_turn"` → `truncated=False`.
   - `eval_gates` mit fehlendem Anti-Slop-Score liefert keinen blinden `100.0`-Freifahrtschein mehr.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p02_finish_reason_and_eval_default.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs backend/llm_finish_guard.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/agent_router.py backend/eval_gates.py tests/test_p02_finish_reason_and_eval_default.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/llm_finish_guard.py backend/agent_router.py backend/eval_gates.py tests/test_p02_finish_reason_and_eval_default.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "fix(reliability): LLM finish_reason Truncation-Guard & fail-closed Anti-Slop-Default (12-01/07)"`
