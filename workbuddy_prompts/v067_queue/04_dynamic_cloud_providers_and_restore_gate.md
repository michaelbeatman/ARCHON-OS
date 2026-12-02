# WORKBUDDY PROMPT 04 — Dynamischer Cloud-Provider-Egress-Guard, Restore-Pflichtmenge & Audit-Anchor-Eskalation

- **Welle:** Welle A (Tag 1–2) | **Audit-IDs:** `04-03`, `03-02`, `07-01`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `01`, `02`, `03` (disjunkte Dateien)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Ratchet-Regel:** Prüfe zuerst die Ratchets in `config/architecture_budget.json` für `backend/llm_egress_guard.py` (`1079`) und `backend/audit_log.py` (`2528`). Beide müssen **<= Ratchet** bleiben (Kommentare straffen oder kleine Hilfsfunktion kompakt halten).
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `backend/llm_egress_guard.py` Zeilen 45–110 und 345–410 (`_CLOUD_PROVIDERS` und `_is_local_model_name`).
2. `scripts/automated_restore_test.py` Zeilen 775–855 (`any(...)` im Restore-Gate).
3. `backend/audit_log.py` Zeilen 985–1025 (Anchor-Schreibfehler-Eskalation bei `ENVIRONMENT`).

## Aufgabe (Schritt für Schritt)
1. **Fix `04-03` in `backend/llm_egress_guard.py`:**
   - Statt nur 8 statischer Cloud-Provider (`_CLOUD_PROVIDERS`) gilt **Default-Cloud (Fail-Closed)**:
     - Ergänze fehlende gängige Cloud-Provider (`groq`, `together`, `fireworks`, `mistral`, `cohere`, `perplexity`, `xai`, `grok`, `deepseek`, `bedrock`, `vertex`, `azure`, `openrouter`, `openai`, `anthropic`, `google`, `gemini`).
     - Definiere eine explizite Allowlist rein lokaler Provider (`_LOCAL_PROVIDERS = frozenset({"ollama", "local", "lmstudio", "vllm", "llamacpp", "llama.cpp", "omniroute_local"})`). Jeder unbekannte Provider, der nicht lokal ist und keinen Loopback-Endpunkt nutzt, wird im Zero-Egress-Modus **als Cloud behandelt und blockiert**!
2. **Fix `03-02` in `scripts/automated_restore_test.py` (Zeilen ~795–836):**
   - Ersetze `any(...)` bei der Prüfung der Tenant-/Kern-Replikate durch eine echte **Pflichtmenge** (alle vorhandenen erwarteten DBs wie `ops.db`, `business.db`, `memory.db` bzw. alle entdeckten Tenant-DBs müssen verifiziert sein, nicht bloß eine einzige). Achte darauf, bestehende CI-Restore-Test-Fixtures nicht zu brechen — lies dazu kurz `.github/workflows/ci.yml` rund um `automated_restore_test.py`!
3. **Fix `07-01` in `backend/audit_log.py` (Zeilen ~1003–1007):**
   - Anchor-Schreibfehler dürfen nicht nur bei `ENVIRONMENT in {"production", "prod", "live"}` eskalieren, sondern immer wenn ein externer Anchor explizit konfiguriert ist (außer wenn ausdrücklich `ARCHON_AUDIT_ANCHOR_SOFT_FAIL=1` gesetzt ist — Default ist fail-closed / laute Eskalation + Error-Log).
4. **Tests in `tests/test_p04_egress_restore_anchor.py`:**
   - Zero-Egress blockiert sowohl bekannte neue Provider (`groq`, `mistral`, `cohere`, `xai`) als auch einen völlig unbekannten Provider `"new_cloud_2027"`; `ollama` bleibt lokal erlaubt.
   - Restore-Gate schlägt fehl, wenn nur 1 von 3 Pflicht-DBs ein Replikat hat, und besteht erst bei vollständiger Menge.
   - Audit-Anchor-Schreibfehler eskaliert auch ohne `ENVIRONMENT=production`.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p04_egress_restore_anchor.py tests/test_zero_egress_and_dispatch_audit.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/llm_egress_guard.py scripts/automated_restore_test.py backend/audit_log.py tests/test_p04_egress_restore_anchor.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/llm_egress_guard.py scripts/automated_restore_test.py backend/audit_log.py tests/test_p04_egress_restore_anchor.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "fix(security): Fail-Closed Cloud-Provider-Liste, Restore-Pflichtmenge & Anchor-Eskalation (04-03/03-02/07-01)"`
