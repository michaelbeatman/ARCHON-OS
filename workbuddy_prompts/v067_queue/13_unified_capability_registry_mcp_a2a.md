# WORKBUDDY PROMPT 13 — Einheitliche Capability-Registry für MCP, A2A Agent Card & M119 Egress-Preview

- **Welle:** Welle D (Tag 7–9) | **Audit-IDs:** `06-Med (MCP Tool-Set-Drift)` + SOTA Idee 5
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `12` (vor `14`)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Ratchet-Regel:** `backend/mcp_gateway.py` steht exakt auf Ratchet `1158` (`<= 1158` halten!). `backend/a2a_agent_card.py` hat `279` LOC (`<= 300` halten!). Das neue Modul `backend/capability_registry.py` muss **stdlib-only**, `<= 220 LOC` und `--disallow-untyped-defs` sauber sein (keine Imports aus `archon.*`!).
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `backend/mcp_gateway.py` Zeilen 1–110 (`TOOL_SCOPE_MAP` / Tool-Definitionen) und `get_tool_definitions()`.
2. `backend/a2a_agent_card.py` (komplett, 279 Zeilen) — Allowlist-Projektion & Secret-Redaction nicht abschwächen!
3. `backend/egress_spec_extractor.py` Zeilen 1–90 (welche Metadaten M119 ausliest).

## Aufgabe (Schritt für Schritt)
1. **Neues Modul `backend/capability_registry.py` (`<= 220 LOC`, stdlib-only, `--disallow-untyped-defs` sauber):**
   - Definiert eine typisierte `CapabilitySpec` (`name`, `description`, `scope`, `hitl_required`, `domain`, `egress_risk`, `expose_in_mcp`, `expose_in_a2a`).
   - Funktion `build_capability_catalog(mcp_tools: Sequence[Mapping[str, Any]], scope_map: Mapping[str, Mapping[str, Any]]) -> list[dict[str, Any]]`, die MCP-Tool-Definitionen und `TOOL_SCOPE_MAP` **deterministisch** aus einer gemeinsamen Datenstruktur projiziert und Drift (Tool ohne Scope-Eintrag oder verwaiste Scope-Einträge ohne Tool) sofort meldet (`detect_capability_drift(...) -> list[str]`).
   - Projektions-Helper `project_a2a_capabilities(catalog)` liefert strikte Allowlist-Metadaten (nur `name`, `description`, `hitl_required`, `scope` — niemals System-Prompts, interne Pfade oder Secrets!).
2. **Integration (minimal-invasiv, LOC-neutral):**
   - In `backend/mcp_gateway.py` (`<= 1158` LOC): eine lesende Hilfsmethode `get_capability_catalog()` ergänzen (oder über `capability_registry.build_capability_catalog` abrufbar machen), ohne bestehende MCP-JSON-RPC-Antworten zu verändern.
   - Prüfe `detect_capability_drift()` gegen die realen Tools in `backend/mcp_gateway.py` — falls aktuell Drift besteht (ein Tool ohne Scope-Map-Eintrag oder umgekehrt), korrigiere ihn sauber.
3. **Tests in `tests/test_p13_capability_registry.py`:**
   - `detect_capability_drift()` gegen den echten `mcp_gateway` liefert `[]` (0 Drift!).
   - Künstliches Tool ohne Scope-Eintrag wird von `detect_capability_drift()` zuverlässig erkannt.
   - `project_a2a_capabilities()` entfernt alle Nicht-Allowlist-Felder (z. B. `system_prompt`, `api_key`, `internal_path`).
   - `tests/test_m120_agent_card.py` und `tests/test_m119_egress_spec_extractor.py` bleiben 100 % grün.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p13_capability_registry.py tests/test_m120_agent_card.py tests/test_m119_egress_spec_extractor.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs backend/capability_registry.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/mcp_gateway.py backend/a2a_agent_card.py tests/test_p13_capability_registry.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/capability_registry.py backend/mcp_gateway.py backend/a2a_agent_card.py tests/test_p13_capability_registry.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "feat(interop): Einheitliche Capability-Registry & MCP/A2A Drift-Gate"`
