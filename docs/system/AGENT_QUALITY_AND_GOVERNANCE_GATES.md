# Archon OS — Agent-Qualität, Governance & Anti-Drift-Gates (Block 1 Spec & Doku)

**Status:** Implementiert (Kern-Bausteine 1A) + Architektur-Leitplanke · **Datum:** 20.12.2026  
**Betroffene Module:** `backend/tool_permission_manager.py`, `local_memory_bridge.py`, `archon/core/dispatch_parsing.py`, `backend/kanban_verifier.py`

---

## 1. Skill- & Tool-Supply-Chain-Schutz (`find-skills`-Lehre)

**Regel:** Kein Agent darf fremde Pakete, Skills oder Skripte mit blinden Auto-Confirm-Flags oder Shell-Pipes installieren.

- **Implementiert in `backend/tool_permission_manager.py`:**
  - `_validate_install_command()` blockt hart:
    - Auto-Confirm-/Force-Flags: `-y`, `--yes`, `--assume-yes`, `--force`, `-f`, `--no-confirm`, `--noconfirm`
    - Shell-Metazeichen & Pipes: `|`, `&&`, `||`, `;`, `$(`, `` ` ``, Zeilenumbrüche (blockt `curl | sh`, `wget | bash` u. Ä.)
    - Inline-Code (`python -c`) und nicht freigegebene Binaries.
  - Die Prüfung läuft jetzt **sowohl beim Einreichen** (`propose_tool_installation()`) **als auch bei der Ausführung** (`resolve_proposal()`).

---

## 2. Napkin-Fehlerlog (`learnings` mit `memory_tier="anti_pattern"`)

**Regel:** Agenten dürfen denselben Fehler nicht wiederholen. Neben Erfolgen werden wiederkehrende Fehler strukturiert festgehalten und priorisiert zurückgespiegelt.

- **Implementiert in `local_memory_bridge.py`:**
  - `record_mistake(agent_id, pattern, root_cause, corrective_rule, severity, tenant_id, project_id)` schreibt Anti-Patterns in die bestehende `learnings`-Tabelle (`category="napkin_mistake"`, `memory_tier="anti_pattern"`).
  - Wiederkehrende Muster werden automatisch dedupliziert und in `importance` (+1, max. 10) sowie `accesses` hochgestuft.
  - `get_active_mistakes(agent_id, limit=3, tenant_id, project_id)` liefert die Top-N Regeln (Standard: max. 3) zur Injektion vor allgemeinen Learnings.

---

## 3. Prompt-Cache-Hygiene & Tool-Minimalismus

**Hintergrund (Audit 20.12.2026):** 60 von 73 Agent-Profilen in `agent_profiles.json` tragen aktuell >10 Tools (Ø 14,1, Spitze 19). Zudem wurden Prompt-Cache-Tokens bisher nicht erfasst.

- **Implementiert in `archon/core/dispatch_parsing.py`:**
  - `extract_usage_with_cache()` liest zusätzlich zu Input/Output-Tokens auch `cache_read_input_tokens`, `cache_creation_input_tokens` (Anthropic) sowie `prompt_tokens_details.cached_tokens` (OpenAI/OpenRouter) und berechnet `cache_hit_ratio`.
  - `detect_cache_breakers(static_system_prompt)` erkennt volatile ISO-Timestamps, UUIDs oder Uhrzeit-Strings im statischen Prompt-Präfix, die das Prompt-Caching bei jedem Turn zerstören.
- **Zielwert Tool-Minimalismus (Token Economizer / Philipp Schmid):**
  - Ziel: **≤ 5–8 Kern-Tools** pro Agent-Profil, restliche Fähigkeiten bedarfsgesteuert über Skills nachladen.

---

## 4. Spec-Kit Preflight Gate & AQuA-Qualitätsschleife

**Regel:** Keine Tokens an unklare oder unprüfbare Kanban-Tasks verschwenden.

- **Implementiert in `backend/kanban_verifier.py`:**
  - `validate_card_spec_preflight()` prüft *vor* dem Dispatch: aussagekräftiger Titel, Beschreibung, optional Akzeptanzkriterien sowie ein erlaubtes, metazeichenfreies `proof_command`.
- **Nächster Ausbau (AQuA-Loop / MCP 2.0):**
  - Verifier-Fehlschläge aus `operations_execution.py` automatisch in `record_mistake()` einspeisen und periodisch clustern (Sample → Review → Cluster → Verify).
  - MCP-2.0-Mapping: *Elicitation* → Kanban-HITL, *Long-Running Tasks* → Effect-Ledger.
