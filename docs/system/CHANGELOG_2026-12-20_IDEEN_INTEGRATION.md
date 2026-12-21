# Archon OS — Changelog & Integrations-Übersicht (20.12.2026)

Konsolidierte Dokumentation der Umsetzung aus der Ideen-Auswertung (12.12., 15.12. und 20.12.2026, insgesamt 159 geprüfte Einträge) in der vereinbarten Reihenfolge **Block 4 → Block 3 → Block 1 → Block 2**.

---

## Block 4 — UI, Modulares Design-System & M97-Härtung

- **Neues Design-Manifest:** `ui/DESIGN.md` (3-Font-Standard: `Outfit` Display, `Inter` UI, `JetBrains Mono` Code; Light-Default; M97-Z-Index-Leiter; Rune-`data-testid`/ARIA-Pflicht).
- **Modulares Baustein-System (alle 25 Bausteine in 5 Gruppen global steuerbar):**
  - `ui/src/styles/tokens.css`: Vollständige Baustein-Tokens für alle 5 Gruppen (`G1` Cards/Kacheln `--ds-card-*`, `G2` Navigation `--ds-tab-*` & `--ds-filter-*`, `G3` Formulare `--ds-btn-radius` & `--ds-input-*`, `G4` Listen/Tabellen/Badges `--ds-list-*` & `--ds-badge-radius`, `G5` Overlays `--ds-modal-*` & `--ds-drawer-bg`) plus fehlende Schatten-/Status-Aliases (`--ds-shadow-*`, `--ds-*-border`).
  - `ui/src/lib/tokenOverrides.ts`: Bidirektionales Mirroring auf Legacy-Variablen (`--surface-card`, `--card`, `--border-subtle`, `--radius-lg` usw.), sodass Änderungen sofort in allen Views und Primitives wirken.
  - `ui/src/components/ui/`: Alle 25 Bausteine (inkl. `Badge`, `Button`, `FilterBar`, `Input`, `Select`, `EmptyState`, `Skeleton`, `Switch`, `FormField`, `ActionMenu`, `ConfirmDialog`, `MarkdownView`, `Tabs`, `Modal`, `Drawer`, `Card`, `KpiTile`, `DataTable`, plus `SyncHeaderButton` & `ProviderModelPicker`) zu 100 % auf `--ds-*` + `.os-*`-Klassen verdrahtet.
  - `ui/src/views/`: 15 Views mit hardcodierten neutralen Tailwind-Flächen (`ContactDrawer`, `AddressesView`, `InboxView`, `ApiKeysTab`, `PluginsView`, `GatewayManagerDialog`, `SettingsCorporateTab`, `OperationsErpView`, `PrivacySettingsDialog` u. a.) auf `--ds-*` umgestellt.
  - `ui/src/views/settings/SettingsDesignTab.tsx`: Live-Editor mit Gruppen-Umschalter für alle 5 Baustein-Gruppen (synchron zum CSS-Live-Studio).
  - `ui/src/views/CssLiveStudio.tsx`: Klick auf `.os-*`-Bausteine aktiviert überall in der App standardmäßig „Baustein global“; alle 5 Gruppen im Token-Tab verfügbar.
  - `ui/src/lib/applyStudioOverrides.ts`: `@desktop|`/`@tablet|`/`@mobile|`-Media-Query-Präfixe werden beim Reload korrekt geparst.
- **CSS- & M97-Fixes:**
  - `ui/src/styles/legacy-aliases.css`: Dark-Mode-Clobbering durch `:root:not([data-theme="dark"])` behoben.
  - `ui/src/styles/parity.css`: Globale Tailwind-v4-`space-y`/`space-x`-Blockade entfernt.
  - `ui/src/shell/DialogHost.tsx`, `ui/src/views/settings/SystemSettingsModal.tsx`, `ui/src/components/ui/Modal.tsx`, `Drawer.tsx`: Doppel-Backdrop auf `SystemSettingsModal` beseitigt, einheitlicher M97-Backdrop-Blur & Z-Index-Leiter.
- **Verifikation:** `npm run build` (`tsc --noEmit && vite build`) grün (0 Fehler, 1.976 Module).

---

## Block 3 — Zero-Egress, Lokale Kanäle & Media-Pipeline

- **Security-Fix:** `apollo_voice_engine.py` leitet `edge_tts` jetzt zwingend durch `_gate_cloud_voice_dispatch` (Zero-Egress-Bypass geschlossen).
- **Lokale 3-Stufen-Inferenz:** `backend/privacy_router.py` ergänzt `DEFAULT_LOCAL_TIERS` (`cpu_1bit` → `bitnet.cpp`, `laptop_mid` → `magnitude`/`bonsai-2`, `gpu_full` → `ollama`) und `resolve_local_tier()`.
- **Free-Tier-Sandbox:** `backend/llm_egress_guard.py` erkennt `bitnet`/`magnitude`/`bonsai` als lokal und blockt über `enforce_free_tier_sandbox()` externe `:free`-/`free-forever`-Modelle für sensible Datenkategorien hart mit `FREE_TIER_SANDBOX_VIOLATION` + Audit-Proof.
- **Lokaler STT-Hook & Cicada-Ingest:**
  - `backend/voice_pipeline.py`: SSRF-geschützter lokaler STT-Adapter (`LOCAL_STT_URL` / `privacy.local_stt_url`), der auch im strikten Zero-Egress-Modus greift.
  - `archon/routers/inbox_tools.py`: Neuer Endpunkt `POST /api/inbox/meetings` für lokale Meeting-Transkripte (Cicada) mit deterministischer Action-Item-Extraktion.
- **Architektur-Spec:** `docs/system/LOCAL_MEDIA_STORYBOARD_PIPELINE_SPEC.md` (Storyboard-HITL-Gate, kommerzielles Lizenz-Gate, lokale Render-Adapter Phase 1 & 2).
- **Verifikation:** `tests/test_block3_zero_egress_and_channels.py` (5 Tests grün).

---

## Block 1 — Agent-Qualität, Governance & Anti-Drift

- **Supply-Chain-Schutz:** `backend/tool_permission_manager.py` blockt Auto-Confirm-/Force-Flags (`-y`, `--yes`, `--force`, `--noconfirm`) und Shell-Metazeichen/Pipes bereits bei Antragseinreichung (Fail-Closed Intake).
- **Napkin-Fehlerlog:** `local_memory_bridge.py` ergänzt `record_mistake()` und `get_active_mistakes()` (`memory_tier="anti_pattern"`) mit automatischer Deduplizierung und Importance-Boost.
- **Prompt-Cache-Hygiene:** `archon/core/dispatch_parsing.py` ergänzt `extract_usage_with_cache()` (Anthropic + OpenAI/OpenRouter Cache-Tokens + `cache_hit_ratio`) und `detect_cache_breakers()` (ISO-Timestamps/UUIDs im statischen Präfix).
- **Spec-Kit Preflight Gate:** `backend/kanban_verifier.py` ergänzt `validate_card_spec_preflight()` zur Prüfung von Titel, Beschreibung und `proof_command` *vor* dem Token-Verbrauch.
- **Dokumentation:** `docs/system/AGENT_QUALITY_AND_GOVERNANCE_GATES.md`.
- **Verifikation:** `tests/test_block1_quality_and_governance.py` (4 Tests grün).

---

## Block 2 — Boardroom-Upgrade & Distribution-/GEO-Loops

- **Boardroom-Guardrails & Frameworks:**
  - `archon/core/dispatch_boardroom_guards.py`: `evaluate_skeptic_veto()` (formales Skeptiker-Veto + REM-Evidenzpflicht) und `build_customer_panel_prompt_pack()` (`customer_panel_audit`).
  - `archon/core/dispatcher_frameworks.py`: Beide neuen Frameworks (`Customer-Panel & Competitor-Pain-Audit` sowie `Skeptiker-Veto & REM-Evidenz-Audit`) in DE & EN im offiziellen Boardroom-Katalog registriert (sofort wählbar über `/api/boardroom/frameworks` und im Boardroom-UI).
  - `ui/src/views/boardroom/VerdictCard.tsx`: Auf `.os-card` + `--ds-*` umgestellt und um automatische Skeptiker-/Evidenz-Veto-Banner-Erkennung (`VETO:` / `[VETO]` / `UNBELEGTE BEHAUPTUNG`) erweitert.
- **Dokumentation:** `docs/system/BOARDROOM_AND_DISTRIBUTION_LOOPS_SPEC.md` (Boardroom-Modi + 4 Distribution-/GEO-Loops mit Kanban-HITL und § 7 UWG-Schutz).
- **Ideen-Auswertung:** `distribution-intern/Archon_Ideen_Tabelle_2026-12-20.md` und `.xlsx`.
- **Verifikation:** `tests/test_block2_boardroom_and_evidence.py`.

---

## Live-Verdrahtung, Tool-Minimalismus & Workflow-Module (Schritte 1–3)

- **Schritt 1 (Block 1 im Live-Dispatch):**
  - `archon/core/dispatch_llm_prepare.py`: Injiziert Top-3 Napkin-Anti-Patterns (`get_active_mistakes`) vor jedem Agent-Run und prüft den statischen System-Prompt mit `detect_cache_breakers()`.
  - `backend/operations_execution.py`: Schreibt Kanban-Verifier-Blocks/-Retries automatisch ins Napkin-Fehlerlog (`record_mistake`).
  - `archon/routers/context_meter.py`: Gibt `cache_hygiene`-Status im `/api/chat/context-status`-Endpunkt mit aus.
- **Schritt 2 (Tool-Minimalismus / Token Economizer):**
  - `agent_profiles.json`: 60 Profile auf **≤ 8 rollenpassende Kern-Tools** verschlankt (Ø von 14,1 auf **6,95 Tools**, Max 8); 522 nicht-essentielle Tools verlustfrei in `deferred_tools` ausgelagert.
- **Schritt 3 (Media-Gate & Distribution-Loops):**
  - `backend/workflow_nodes/media_nodes.py`: `validate_storyboard_and_license_gate()` + automatische HITL-/Lizenz-Sperre in `execute_media_node()` (blockt unfreigegebene Storyboards und nicht-kommerzielle Voice-Modelle).
  - `backend/distribution_loops.py`: HARO/SoS-Pitch-Matcher (`pitch_bank_haro_sos.md`), GSC Seite-2- & Kaufabsichts-Filter, Google-Forums-GEO-Targets und harter § 7 UWG-Guard gegen Cold-Email-Autopilot.
- **Verifikation:** `tests/test_step1_2_3_live_wiring.py` (gesamt **15 Tests grün** über alle 4 neuen Test-Suites).

---

## Core-Hardening — Behebung der 6 Audit-Risse (P0–P2)

- **P0-1 (`backend/approval_policy_engine.py`):** Invertierte Schwellenwert-Berechnung (`max` → `min`) korrigiert — ein DB-Override kann die YAML-SSOT jetzt niemals öffnen, nur verschärfen.
- **P0-2 (`backend/tool_warrants.py`, `backend/warrant_registry.py`):** `verify_warrant_for_call()` prüft zwingend `is_warrant_revoked()`; Widerrufe werden zusätzlich persistent in `ops.db` (`revoked_tool_warrants`, WAL) gespeichert und überleben Prozess-Neustarts.
- **P0-3 (`backend/otel_tracer.py`, `backend/llm_prices.py`, `backend/deep_research_lab.py`, `archon/routers/usecase_catalog.py`):** Alle 4 direkten `urllib`-Nebenpfade gegen `zero_egress_strict` abgedichtet; `tests/test_p04_egress_restore_anchor.py` auf lokale 1-Bit-/MoE-Tiers synchronisiert.
- **P1-4 (`backend/dispatch_chokepoint.py`, `backend/agent_router.py`, `backend/image_generate.py`):** BudgetBank-Reservation-Leaks bei Teilfehlern geschlossen + Cloud-Bildgenerierung an BudgetBank angebunden.
- **P1-5 (`backend/event_mesh.py`):** Rückgabewert von `effect_ledger.reserve()` wird aktiv ausgewertet (harte Duplikat-Sperre).
- **P2-6 (`backend/module_registry.py`, `archon/routers/router_registry.py`, `archon/services/startup_security.py`):** `content_media_studio` & `trading_desk` im Modul-Katalog registriert; `register_standard_routers()` und `startup_security.py` respektieren `is_module_enabled()` (`ARCHON_CORE_ONLY=1` überspringt alle optionalen Router sauber).
- **Verifikation:** `tests/test_core_hardening_p0_p2.py` + `tests/test_m11_strict_budget.py` + `tests/test_p04_egress_restore_anchor.py` + `tests/test_m138_governance_proofs.py` (**100 % grün**).

---

## Archon Extension Standard (AEX v1 — Live-Integration)

- **Spezifikation & Loader (`docs/system/ARCX_EXTENSION_STANDARD_SPEC.md`, `backend/arcx_loader.py`):** Einheitliches `aex.json`-Manifest (`expose_as: ["workflow_node", "agent_tool"]`), zweistufiges Trust-Modell (`sandboxed` / `host_verified`), Supply-Chain-Härtung (keine `-y`/`--yes`-Flags oder Shell-Metazeichen), OmniRoute-Proxy-Umgebung für externe CLI-Agenten (`OPENAI_BASE_URL`/`ANTHROPIC_BASE_URL`) sowie zweistufiger GitHub-Import (`Inspect` → `Approve`).
- **Starter-Bausteine (`plugins/arcx/ffmpeg-transcode/aex.json`, `plugins/arcx/opencode-agent/aex.json`):** Sofort einsatzbereite Beispiel-Manifeste für lokale Medienverarbeitung und externe Coding-Agenten.
- **FastAPI-Router (`archon/routers/arcx.py`, `archon/routers/__init__.py`):** Endpunkte `GET /api/aex`, `POST /api/aex/inspect-github` und `POST /api/aex/approve` live gemountet (100 % typisierte Pydantic-Models, Admin-HITL-geschützt).
- **Workflow-Studio-Palette (`backend/workflow_node_plugins.py`):** `_load_third_party_node_plugins()` lädt automatisch alle validen AEX-Manifeste mit `expose_as: ["workflow_node"]` inkl. typisierter Parameter-Schemas (`aex:<id>`).
- **Plugins-UI (`ui/src/views/plugins/ArcxExtensionsSection.tsx`, `ui/src/views/plugins/ArcxConfigDialog.tsx`, `ui/src/views/plugins/PluginsView.tsx`):** Einheitliche Liste aller 9 AEX-Plugins mit Toggle (Ein/Aus), baustein-spezifischem Konfigurations-Modal (Einstellungen, Übergabeparameter, Adapter), Entfernen, manuellem Plugin-Formular sowie GitHub-Repo-Importer (`Inspect → Approve`).
- **AEX-Runtime-Executor (`backend/arcx_runtime.py`, `backend/workflow_node_plugins.py`):** Echte Ausführung von `cli`-, `http`-, `python_module`- und `mcp`-AEX-Nodes im isolierten Projekt-Artefakt-Verzeichnis (`01_PROJEKTE/<id>/02_Arbeitsdaten/<run_id>/`) inkl. OmniRoute-Proxy-Umleitung, Zero-Egress-Prüfung, Timeout-Guard und Audit-Log.
- **Workflow-Studio & Legacy-UI-Parität:** Zahnrad-Button + 3-Tab-Stations-Konfigurations-Modal (`WorkflowStationConfigModal.tsx`), persistenter Matrix-Tab-Zustand + `sessionStorage`-Draft, 1:1 Legacy-Farben & Detail-Modal im Kanban, Master-Chat-Sidebar rechts, `UsecaseWorkflowDialog` (Uwe-Grill-Chat), `In Boardroom übergeben` im Forschungslabor, 25 verdrahtete Bausteine mit Live-Vorschau in `BausteinStyleEditor.tsx`, M96 Drag-&-Drop-Telegram-Baukasten in `ReportTemplateDesigner.tsx` sowie Race-Fix in `AuthService._seed_default_admin()`.
- **Verifikation:** 77/77 Kern-Backend-Tests grün (`test_aex_standard.py`, `test_core_hardening_p0_p2.py`, `test_block1..3`, `test_m146_m96_m139.py`, `test_m11_strict_budget.py`, `test_p04_egress_restore_anchor.py`, `test_d2_late_routers.py`), `ui/` `npm run build` (0 Fehler, 1.982 Module).
