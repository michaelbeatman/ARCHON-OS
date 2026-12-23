# Archon OS – Offene Entwicklungs-Roadmap

> **Hinweis:** Abgeschlossene Meilensteine (Stand `v0.6.0.1`, u. a. Execution Hardening, PolicyEngine/BudgetBank, Effect-Ledger, SQLite-WAL-Konsolidierung, Multi-Agent-Orchestrierung, Content-Maschine v2, Passkey-HITL und Audit-Sanierung W0–W7) sind in [`CHANGELOG.md`](../../CHANGELOG.md) dokumentiert. Diese Datei listet ausschließlich **aktuell offene bzw. geplante** Vorhaben. **Produktmodell-Korrektur (23.11.2026):** Keine eigene Content-Domäne — Content läuft durchgängig als `Task → Workflow → Agent → Gate → Artefakt`.

| ID | Offenes Vorhaben | Priorität | Status | Kernfokus |
|---|---|---|---|---|
| **M2 / M34** | **Mobile Steuerapp für Android** | Mittel | Geplant | PWA vs. Native Client, sichere Remote-Anbindung (WireGuard/Tailscale/Tunnel), Push-Freigaben (HITL) & Kamera-Beleg-Scan |
| **M66** | **Hardware-gebundene Agent-Authentifizierung** | Mittel | Phase 1 Umgesetzt (Phase 2 Geplant) | Phase 1: FIDO2/WebAuthn USB/NFC (YubiKey/Nitrokey), 4 Schutzstufen, Dynamic-Linking Action-Hash & Audit-Records; Phase 2: OpenBao Transit KMS + Secret-freie Worker-Container |
| **M67** | **Host-seitige Zustandsführung & Prompt-Kompression** | Mittel | Umgesetzt | Schlanker Step-Prompt aus Host-Zustand + deterministischer Antwort-Prüfung (Ergänzung zu OmniRoute/Dispatch-Budgets) |
| **M68** | **Compliance-Inventar, DPIA-Register & Replay-Nachweis** | Mittel | Umgesetzt | Tenant-Compliance-Inventar, Art.-35-DPIA-Register, Aufbewahrungsfristen je Log-Typ, getesteter Audit-Replay & 1-Seiten-Policy-Export |
| **M69** | **Policy-as-Code für Freigaben (YAML & Vendor-Limits)** | Mittel | Umgesetzt | Versionierbare YAML-Regeln in `approval_policy_engine.py`, rollende 24h-Vendor-Limits, Telegram Approve/Deny-Buttons & signierte Freigabe-Tokens |
| **M70 / M74** | **Auto-Review-Runden, Validierungs-Agenten & „Braucht mich“-Panel** | Hoch | Umgesetzt | Einheitliche Freigabe-Oberfläche (Missions-/Policy-/HITL-Gates), Auto-Review vor Menschen-Gate & Beleg-Sammlung durch Validierungs-Agenten |
| **M71** | **Eval-Attestierung (Konfig-Fingerprint je Eval-Lauf)** | Niedrig | Umgesetzt | SHA-256-Fingerprint über Profile/SOUL, Prompts, Policy & Routing-Config je Eval-Arena-Lauf |
| **M72** | **Modellabhängiges Task-Sizing & Skills auf Leihbasis** | Niedrig | Umgesetzt | Dynamische Paketgröße je Modell-Kontextfenster & temporäre Skill-Zuweisung pro Task |
| **M95** | **Multi-User Urlaubs-/Vertretungs-Modus & User-Telegram-Kanäle** | Hoch | Umgesetzt | Menschliche Stellvertreter-Eskalation bei Timeout/Abwesenheit (nie Agent-Fallback) & benutzerspezifische Telegram-Kanäle |
| **M96** | **Visueller Ergebnis-Template- & Report-Designer** | Sehr hoch | Umgesetzt (20.12.2026) | Zweigeteilter Canvas-Editor (`ReportTemplateDesigner.tsx` in Einstellungen → Design) mit Drag-&-Drop-Variablen-Pool und individuellen Typografie-/Farb-/Abstands-Properties |
| **M97** | **Einheitliche Modal-, Header- & Blur-Overlay-UI-Überarbeitung** | Hoch | Umgesetzt | Systemweite Vereinheitlichung aller Detail-Modals (Größe, Z-Index, Backdrop-Blur) |
| **M98** | **Vereinheitlichte API-Key- & OmniRoute-Scope-Verwaltung** | Hoch | Umgesetzt | Konsolidierte Sicht auf eingehende Archon-API-Tokens und ausgehende Provider-Keys inkl. OmniRoute-Scope-Steuerung |
| **M99** | **Context-Compaction Audit & modell-dynamische Fenster** | Hoch | Umgesetzt | Dynamisches `max_context_tokens` je Modell (128k/200k/1M) statt pauschal 32k + Settings-UI-Steuerung |
| **M100** | **KPI-Dashboard für Output-Wirtschaftlichkeit** | Hoch | Umgesetzt | Kosten-/Aufwands-Rollup pro Projekt, Agenten-Profil und Deliverable-Typ (inkl. Zeitreihen-Vergleich) |
| **M109** | **Code Mode (Deferred Discovery → Isolierte Sandbox)** | Hoch | Umgesetzt | `search`/`describe`/`call`-Discovery (~800–1.000 Token Footprint) für ~200+ Endpunkte + isolierte Wasm-/Prozess-Sandbox mit Capability-Broker |
| **M111** | **Isolation & Resilience: Bulkheads, Tool-Output-Caps & Circuit-Breaker** | Hoch | Umgesetzt | Getrennte Scheduling-Klassen, harte Tool-Output-Größenlimits vor Kontext-Injektion & Provider-Circuit-Breaker mit Backpressure |
| **M112** | **Unveränderliches Event-Ledger & Verifizierbare Hash-Chain** | Mittel | Umgesetzt | Crash-sicheres Event-Sourcing-Ledger + Merkle-Log mit externem WORM-/Timestamping-Anker |
| **M115** | **Echte `wasmtime`-Tool-Sandbox (M109b-Upgrade)** | Hoch | Umgesetzt (20.12.2026) | `backend/wasm_sandbox.py` (`execute_wasm_module` mit Fuel-/Linear-Memory-Limits, Capability-Broker-ABI `archon.call_capability` + `archon.log_utf8`, ohne WASI-FS/Netzwerk, fail-closed `require_wasm`) + `backend/code_mode_sandbox.py::execute_wasm` + MicroVM-Selektor (`sandbox_runtime.py`) |
| **M116** | **Signiertes Plugin-/Skill-/MCP-Lockfile (`archon-tools.lock`)** | Hoch | Umgesetzt | `backend/tool_lockfile.py` + `archon-tools.lock` (42 Artefakte SHA-256-gepinnt, optionale HMAC-SHA256-Signatur, CLI `--generate`/`--verify`) |
| **M117** | **Typisierte `decide`-Knoten im DAG & System-One-/Jev-Routing** | Hoch | Umgesetzt | `backend/dag_decide_node.py` (`boolean`, `choice`, `scale` rein deterministisch, 0 Tokens, kein JSON-Repair-Overhead) |
| **M118** | **`on_behalf_of`-Transaction-Tokens über Delegationsketten** | Hoch | Umgesetzt | `on_behalf_of` + `delegation_chain` (mit `max_delegation_depth`-Schutz) kryptografisch in `backend/tool_warrants.py` verankert und über `inherit_warrant_for_session` propagiert |
| **M119** | **Spec-abgeleiteter Egress pro Agent & Workflow** | Hoch | Umgesetzt | Phase 1 (`egress_spec_extractor.py`) + Phase 2 (`egress_spec_enforcer.py`, in `EgressFirewall.check_url` verdrahtet, fail-closed `EGRESS_HOST_NOT_IN_SPEC`) |
| **M120** | **A2A-Standard-Endpunkt (`/.well-known/agent-card.json`)** | Mittel | Umgesetzt (20.12.2026) | Phase 1: rein lesende Agent Card (`backend/a2a_agent_card.py`, `GET /.well-known/agent-card.json`, fail-closed Opt-in) inkl. aktiver ARCX-Extensions (`urn:archon-os:aex:<id>`). Phase 2: A2A-Task-Ingress (`backend/a2a_task_ingress.py`, `POST/GET /api/a2a/tasks`, `POST /api/a2a/tasks/{id}/decision`) mit fail-closed Opt-in (`ARCHON_A2A_INGRESS_ENABLED=1`) & automatischem HITL-Gate |
| **M121** | **Strikte DAG-Specs: JSON-Schema, JSON-Pointer, Mermaid & Canvas** | Mittel | Umgesetzt (20.12.2026) | JSON-Schema Draft 2020-12, RFC-6901-JSON-Pointer-Fehler, visueller Matrix-Canvas-Editor inkl. 3-Tab-Stations-Modal (`WorkflowStationConfigModal.tsx`), persistentem Tab-Draft & 1-Klick-Mermaid-Export |
| **M122** | **Optionaler Secrets-Manager-Adapter (OpenBao / Vault)** | Mittel | Umgesetzt | `backend/secrets_provider.py` (`LocalEnvFileProvider` + `OpenBaoVaultProvider`, fail-closed) + Opt-in-Anbindung in `backend/tool_warrants.py` (`ARCHON_SECRETS_PROVIDER=openbao`) |
| **M123** | **Überarbeitung der Plugin-Sektion & Plugin-Architektur (ARCX v1.1)** | Sehr hoch | Umgesetzt (21.12.2026) | Einheitlicher **Archon Extension Standard (ARCX v1.1)** (`docs/system/ARCX_EXTENSION_STANDARD_SPEC.md`, `backend/arcx_loader.py`, `backend/arcx_runtime.py`, `archon/routers/arcx.py`): **9 reale Adapter** (`cli`, `http` REST/JSON-RPC/GraphQL/OpenAPI/Webhook, `mcp`, `python_module`, `wasm` M115, `core_hook` builtin-Bridge, `a2a` M120, `mqtt` 3.1.1, `ros2` rosbridge), einheitliches `safety`-Profil (inkl. `physical_actuation` HITL+Passkey+Simulate-First), `.env`-Credentials-Vault (0600), **30 Starter-Extensions** (3 Core-Hooks, 4 ERP-Konnektoren Odoo/Lexoffice/sevDesk/DATEV-ZUGFeRD, 8 Audit-ARCX, ROS 2/MQTT/A2A, 12 Bestand) & **3-Spalten-Extension-Studio** (`PluginsView.tsx`: Themen-Liste \| Parameter & Keys \| Banner & gerenderte README) |
| **M124** | **CRM-Abgrenzung & Single-Source-of-Truth-Bereinigung** | Hoch | Teilweise umgesetzt (Phase 1 erledigt) | Phase 1 erledigt: Legacy-Next.js-`frontend/` (Port 3005) entfernt, CI/Tests auf React Next-UI (`ui/`) umgestellt, `/api/crm/*` als `deprecated` markiert (SSOT-Grenze über `scripts/archon_crm_mcp.py`). Phase 2 offen: Auslagerung von `CRM/` in eigenes privates Repo |
| **M125** | **SCRUM-Mechanik im Projekt- & Task-System** | Mittel | Umgesetzt (20.12.2026) | WAL-SQLite-Engine (`backend/scrum_service.py`, `archon/routers/scrum.py`) + eigener **Scrum**-Modus neben Board/Gantt/Graph in `OperationsKanbanView.tsx` (`ScrumPanel.tsx`): Sprints mit Zielen & Kapazität, Backlog-Zuweisung mit Story-Points, Definition-of-Done-Checkliste & Sprint-Retrospektive |
| **M126** | **Archon-Module als Hermes-Agent-Plugins veröffentlichen** | Mittel | Geplant | Bestehende Module (AI-Boardroom, Free-Tier-Radar/Watchdog, weitere) als Plugin-Pakete für Hermes Agent bauen und veröffentlichen — als Promotions-Kanal für Archon OS (Publishing auf Plugin-Marktplatz/GitHub, Onboarding-Pfad "Plugin zuerst, Archon OS als Vollsystem"). Umfang, Reihenfolge und Plugin-Architektur (Hermes-Plugin-Spez vs. Archon-Modul-Grenzen, vgl. M123) erst nach Design-Klärung festlegen |
| **M127** | **Startup-Wizard-Überarbeitung & GitHub-Pakete** | Mittel | Geplant | Setup-/Onboarding-Wizard komplett überarbeiten (moderner Erstlauf: Kern-Checks, Mandant/User, Module-Wahl, Demo-Modus) und daraus abgeleitet verteilbare Installations-/Demo-Pakete für GitHub bauen (Release-Pakete, One-Command-Setup, Demo-Mode wie ZERO-KEY). Wizard-Scope (Schritte, Reihenfolge,Skip-Logik) und Paket-Schnitt (Images vs. Skripte vs. Compose-Bundles) erst nach Design-Klärung festlegen |
| **M128** | **Archon Desktop – Stufe A: Lokale Web-App (Solo-Modus)** | Mittel | Geplant | Vorstufe zur Desktop-App: signierter Windows-Installer mit Python-Embedded-Paket + App, uvicorn auf 127.0.0.1, Browser-Start (kein Docker, kein Webview). Solo-Modus als Feature-Flag (Auth/Tenant optional), LLM-Onboarding-Wizard, Code-Signing, Auto-Update, Backup/Restore. Beweist die wiederverwendbaren Bausteine für M129 |
| **M129** | **Archon Desktop – Stufe B: Echte Windows-Desktop-App** | Hoch | Geplant | Tauri/Electron-Shell + Python-Sidecar + PocketBase-Sidecar + SQLite statt Volume-Stores; Hermes-Runtime als zweiter Sidecar (Prozess-Management, Ports, Crash-Recovery). Michas Tendenz: direkt Weg B. Entscheidung A-vs-B offen; Runtime-Interface-Design (eingebettet/docker/extern) erst nach Design-Klärung |
| **M130** | **Mehrere Übersichtsansichten über oberes Icon-Tab-Menü** | Mittel | Geplant | Dashboard ist aus der Seitenleiste raus (03.12.2026) und liegt jetzt hinter dem Logo (F5 landet dort). Perspektivisch: oberes Icon-Tab-Menü im Header, über das mehrere Übersichtsansichten erreichbar sind (z. B. Cockpit, Flotten-/Agenten-Übersicht, System-Health, Kosten). Tab-Set, Rollen/Rechte und Verhältnis zum Logo-Einstieg erst nach Design-Klärung |
| **M131** | **Live-Overlay-Abbau: Store-Regeln → Code/Bausteine, Store leeren** | Mittel | In Arbeit (Kern erledigt 03.12.2026) | Live-Store (`theme_live_overrides.json`) als vierte Styling-Wahrheit abschaffen: Regeln in `themes.css`/Bausteine/Varianten überführen, Store leeren. **Erledigt:** letzte 4 Store-Regeln (Settings-Studio-Layout) nach `themes.css` migriert, Store geleert, localStorage-Overlay geräumt (per `reset_all`). **Offen:** Alt-Bake-Block in `themes.css` (77 Regeln vom 21.11.) enthält Struktur-Selektoren ohne ID-Anker — schrittweise auf `os-*`/ID-Anker umziehen; `custom_studio.css`-Regeln (27.11., 5 Regeln) in `themes.css` konsolidieren |
| **M132** | **Sprachassistenten-Anbindung („JARVIS“)** | Hoch | Geplant | Push-to-Talk & Wake-Word im UI, lokale STT (faster-whisper) + TTS, Gesprächs-Gateway auf denselben Agenten-Router wie der Telegram-Bot, Voice-Bestätigungen für HITL-Gates |
| **M133** | **Weitere Kommunikationskanäle neben Telegram** | Hoch | Phase 1 Umgesetzt (20.12.2026) | Normalisierte Kanal-Adapter-Schicht (`backend/channel_adapters.py`, `archon/routers/channels.py`) mit SSRF-Schutz, HITL-Gate & WAL-Audit-Protokoll für **Slack, Discord, Matrix, Signal-Bridge & generische Webhooks** (`/api/channels`, `/send`, `/inbound`, `/messages`) |
| **M134** | **3D-CAD/Modellierung für Agenten über Forma (MCP)** | Mittel | Geplant (Post-1.0) | Forma als Werkzeug: deklaratives `Forma-Pipe`, wasserdichte CSG-Booleans, GLB/STEP/STL/SVG-Export, 4-View-Render ohne GPU — Anbindung als MCP-Server neben Blender, Agenten bauen Gehäuse/Halterungen/Ersatzteile selbst |
| **M135** | **Frontend-Ladezeiten-Diät & View-basiertes Lazy-Loading** | Sehr hoch | Umgesetzt (Stufe 1+2) | Entzerrung von `static/index.html`: 19 Skripte auf `defer`, 8 Studios/Tabs über `archon_lazy_loader.js` on-demand (über 567 KB vom Initial-Load entfernt) |
| **M136** | **Core-Hygiene, 11-Sprachen-Backend & Rest-Zyklen-Abbau** | Hoch | Umgesetzt | `it`/`nl` in Backend-Middleware/Exceptions umgesetzt, `scripts/cleanup_legacy_dbs.py` für sichere `data/`-Bereinigung erstellt, `NEVER_DO_LIST.md` vs. PostgreSQL-Opt-in-Overlay geklärt |
| **M137** | **Hot-Path-Verdrahtung (11 Core-Module) & War-Room-Tab im Boardroom** | Sehr hoch | Umgesetzt | Alle 11 Core-Module im Hot-Path verdrahtet (`tool_permission_manager`, `dry_run_simulator`, `citation_pinner`, `epistemic_hygiene`, `vault_hygiene`, `sla_contract_enforcer`, `time_travel_debugger`, `visual_web_agent`, `ephemeral_team_spawner`, `skill_synthesizer`, `vision_pipeline`) + `war_room_simulator` als eigener Lazy-Tab im AI-Boardroom |
| **M138** | **Governance-Beweis-Suite & Benchmarks (5 Kern-USPs, Abschluss vor 1.0)** | Hoch | Umgesetzt | 5 ADRs (`docs/adr/ADR-001..005`) + reproduzierbare Benchmarks & Negativtests (`scripts/run_m138_governance_benchmarks.py`, `tests/test_m138_governance_proofs.py`) für Zero-Egress fail-closed, atomare BudgetBank, signierte Tool-Warrants + Passkey-HITL, Effect-Ledger + Crash-Recovery, 0-Token JEV-Router |
| **M139** | **Operations-Projekt-Index (SQLite + Pagination + FTS5 für 40.000+ Projekte)** | Hoch | Umgesetzt (20.12.2026) | Indizierte Projekt-Metadaten in `ops.db` (`backend/project_index.py`, `/api/operations/projects/index` & `/sync`), serverseitige Pagination (`limit`/`offset`) & FTS5-Suche statt synchronem Vault-Scan |
| **M140** | **PostgreSQL-Produktions-Backend für Multi-User-Betrieb** | Hoch | Geplant (kurz vor v1.0) | Ausbau des optionalen `v0.6.8.1` PostgreSQL-Overlays (`backend/db_backend.py` + `docker-compose.scale.yml`) für echte parallele Multi-User-/Multi-Worker-Schreiblast (SQLite WAL bleibt lokaler Single-User-Standard) |
| **M141** | **Optionales Coroutine-Replay im Durable Execution Kernel** | Niedrig | Geplant (Post-1.0) | Optionales Event-Sourcing & deterministisches Schritt-Replay für sehr lange Agenten-Loops als Erweiterung zu den bestehenden DAG-Checkpoints & Effect-Ledger |
| **M142** | **Multimodales SVG-/Code-Media-Modul für Workflows (`Qwen-SVG`)** | Mittel | Geplant (Post-1.0) | Einbindung von `QwenLM/Qwen-SVG` als Workflow-Baustein für editierbare Vektorgrafiken, SVG-Animationen (`CodeImage`/`CodeVideo`/`CodeLanguage`/`CodeAudio`), Showroom-Vorschau & strengen SVG-Sanitizer (kein ungeprüftes Inline-JS) |
| **M143** | **TradingAgents-Benchmark & Read-only-Marktdaten-Tools für die Trading Desk** | Hoch | Phase 1 Umgesetzt (20.12.2026) | Phase 1 erledigt: Strikt Read-Only **Markt-Radar** (`backend/market_radar.py`, Yahoo Finance & CoinGecko ohne API-Key, SMA-20/50 & RSI-14, Quellen-/UTC-Zitationspflicht, 1-Klick-Übergabe an Trading Desk) + **YouTube-Trend-Radar** (`backend/youtube_radar.py`, regionale Trends, Velocity-Delta, Atom-RSS-Watchlist, Content-Brief) als native Tabs im **Internet Watchdog** (`WatchdogView.tsx`). Phase 2 offen: Side-by-Side-Benchmark gegen `TradingAgents` |
| **M144** | **Execution-Engine-Paper-Evaluierung (Freqtrade/Hummingbot/QuantDinger/Jesse/Kraken-CLI/AutoHedge)** | Hoch | Geplant (Paper vor Live) | Shortlist aus GitHub-Recherche 10.12.2026 in separatem Paper-Stack evaluieren (kein Live-Geld, kein Wallet-Key): deterministische Execution-Engine hinter der Archon-Desk (Ticket → BudgetBank-Envelope → PolicyEngine-Warrant → Effect-Ledger → Engine), harte Caps (Gesamt-/Tagesverlust, No-Withdraw-Broker-API statt Wallet-Private-Key), Kill-Switch & Audit-Kette; Go/No-Go für ein €100-Live-Experiment (Venue-Entscheid Aktien vs. Krypto-Spot nach Gebühren-/API-Lage) |
| **M145** | **Legacy-Abbau: generierte Views nativ verdrahten, Aktionsbus abschalten** | Hoch | Weitgehend umgesetzt (20.12.2026) | Alle aktiven Views laufen nativ in React (`ui/src/views/`); `ui/src/views/generated/` (0 Dateien), `ui/src/lib/legacyActions.ts` (entfernt) und die 19 ungenutzten `ui/src/views/classic/*.html`-Templates (848 Inline-Handler) vollständig bereinigt. Dokumentierter Rückweg `/legacy` (`static/index.html`) bleibt bis zum Abschluss der 1:1-UI-Abnahme bewusst erhalten |
| **M146** | **Hermes-Desktop-Agentenkonfiguration & Sprachmodell-Auswahl in Archon nachbauen** | Hoch | Phase 1 Umgesetzt (20.12.2026) | Geführte Provider-/Modell-Status-Leiste im Agentenkader (`ProfileEditorFields.tsx`) mit Boolean-Credential-Status (`GET /api/llm-providers/profile-status/{id}`, nie Secret-Werte), Preis/Kontextfenster und Live-Verbindungstest (`POST /api/llm-providers/test-connection`). Phase 2 offen: separate Aux-Modelle (Vision/Transkription/Titel) & Fallback-Editor |
| **M147** | **Lokaler Open-Source-Media-Stack via ARCX (ComfyUI, OmniVoice, Handy-STT, Duix-Avatar)** | Hoch | Phase 1 Umgesetzt (20.12.2026) | Phase 1 erledigt: Vorkonfigurierte ARCX-Manifeste (`plugins/arcx/comfyui`, `omnivoice`, `handy-stt`, initial deaktiviert, Zero-Egress-kompatibel). Phase 2 offen: optionales Docker-Compose-Overlay für GPU-/Local-Hosts & End-to-End-Storyboard-Pipeline |
| **M148** | **Boardroom-Framework „Kritische VC- & Investor-Simulation“** | Mittel | Umgesetzt (20.12.2026) | Eigener Boardroom-Tab **VC-Simulation** (`ui/src/views/boardroom/VcSimulationTab.tsx`) mit 11-Faktoren-/55-Punkte-Ideen-Scorecard, automatischer Top-3-Red-Flag-Erkennung, 10-Slide-Sequoia-Review & 1-Klick-Start als kritische Investor-Debatte |
| **M149** | **API-Anything MCP-Adapter-Schicht vor Browser-Use** | Hoch | Geplant | Strukturierte Website-zu-API-Extraktion als vorgeschaltete MCP-Schicht vor Browser-Automation (deutlich geringere Token-/Klick-Kosten & höhere Stabilität; strikt hinter SSRF-, Egress- und Policy-Prüfung) |
| **M150** | **ERP-Bereich als eigenständige ARCX auslagern** | Mittel | Geplant (ruht seit 23.12.2026) | Adressen/CRM, Artikel, Vorgänge/Verträge und Rechnungswesen sind über den Modulschalter `erp_alpha` ausgeblendet, Code und Daten bleiben erhalten. Später Umzug in eine ARCX; echte Mandantensteuerung erst danach |

---

## Offene Arbeitspakete im Detail

### M2 / M34: Mobile Steuerapp für Android (Geplant – Mittel)
- **Architektur-Evaluation:** Installierbare Progressive Web App (PWA) vs. schlanker nativer Kotlin/Flutter-Client.
- **Remote-Konnektivität & Security:** Sicherer Zugriff ohne statische IP (WireGuard / Tailscale / Tunnel mit TLS), Push-Benachrichtigungen für HITL-Freigaben, Sprachnotizen und Kamera-Beleg-Scan direkt ins ERP.

### M66: Hardware-gebundene Agent-Authentifizierung („Agent Authenticator“) (Phase 1 Umgesetzt · Phase 2 Geplant – Mittel)
- **Phase 1 (Umgesetzt):** Herstellerunabhängiger **FIDO2 / WebAuthn (CTAP2)**-Authenticator (`backend/agent_authenticator.py`, `/api/auth/agent-authenticator/*`, React `AgentAuthenticatorPanel`, [ADR-006](../adr/ADR-006-hardware-agent-authenticator-fido2.md)). Unterstützt USB- und NFC-Hardware-Keys (YubiKey, Nitrokey, SoloKeys, Token2) sowie Plattform-Passkeys mit 4 wählbaren Schutzstufen (`off` / `guard` / `strict` / `paranoid`), optionalem **Hardware-Key-Only-Modus** (`authenticatorAttachment: "cross-platform"`), kryptografischem **Dynamic Linking** (`action_hash` über Ziel/Tool/Betrag) und signierten Action-Records in `audit_log.py`.
- **Phase 2 (Geplant):** **OpenBao Transit KMS** für automatische, hardware-gestützte Hintergrund-Signaturen zwischen den menschlichen Step-Up-Freigaben sowie **Secret-freie Worker-Container** (Agentenprozesse halten keine langfristigen API- oder Signing-Keys mehr im Speicher; Verbund mit M118 & M122).

### M67: Host-seitige Zustandsführung & Prompt-Kompression (Umgesetzt)
- **Umgesetzt:** Auslagerung des Job-Zustands aus dem wachsenden Chat auf den Host, deterministische Prüfung jeder Modellantwort vor Übernahme und frische, kompakte Step-Prompts als Ergänzung zu OmniRoute/`cost_estimator.py`.

### M68: Compliance-Inventar, DPIA-Register & Replay-Nachweis (Umgesetzt)
- **Umgesetzt:** Tenant-Compliance-Inventar, DPIA-/Use-Case-Register (Art. 35 DSGVO), differenzierte Aufbewahrungsfristen je Log-Typ, getesteter Audit-Replay und Ein-Seiten-Policy-Export.

### M69: Policy-as-Code für Freigaben (YAML, Vendor-Limits, Telegram-Buttons, Freigabe-Tokens) (Umgesetzt)
- **Umgesetzt:** Versionierbare YAML-Policy-Datei für `approval_policy_engine.py`, rollende 24h-Limits je Provider in `cost_estimator.py`, interaktive Approve/Deny-Buttons in Telegram sowie kurzlebige signierte Freigabe-Tokens.

### M70 / M74: Auto-Review-Runden, Validierungs-Agenten & Freigabe-Gate 2.0 (Umgesetzt)
- **Umgesetzt:** Einheitliches **„Braucht mich“-Panel** für Missions-, Policy- und MCP-HITL-Freigaben, vorgeschaltete Auto-Review-Runden + Validierungs-Agenten sowie einheitliche Eskalations-Timeouts und Vertretungslogik.

### M71: Eval-Attestierung (Umgesetzt)
- **Umgesetzt:** SHA-256-Fingerprint über Agenten-Profile/`SOUL.md`, Prompts, Policy-Datei und Routing-Config je Eval-Arena-Lauf.

### M72: Modellabhängiges Task-Sizing & Skills auf Leihbasis (Umgesetzt)
- **Umgesetzt:** Dynamische Paketgröße passend zum Kontextfenster des Zielmodells sowie temporäre Skill-Zuweisung je Task mit automatischer Rückgabe nach Abschluss.

### M95: Multi-User Urlaubs-/Vertretungs-Modus & Benutzer-spezifische Telegram-Kanäle (Umgesetzt)
- **Umgesetzt:** Menschliche Stellvertreter-Eskalation bei Timeout/Abwesenheit (niemals Agent-Fallback) über benutzerspezifische Telegram-Kanäle.

### M96: Visueller Ergebnis-Template- & Report-Designer (Geplant – Sehr hoch)
- **Zielbild:** Zweigeteilter Editor (Canvas links, Drag-&-Drop-Variablen-Pool rechts) mit individuellen Style-Properties (Schriftgröße, Font, Farbe, Gewicht, Ausrichtung, Abstände) für Aufgaben- und Showroom-Reports.

### M97: Einheitliche Modal-, Header- & Blur-Overlay-UI-Überarbeitung (Umgesetzt)
- **Umgesetzt:** Systemweite Vereinheitlichung aller Detail-Modals und Overlay-Dialoge nach Design-Token-Maßstab (inkl. konsistenter React-Next-UI-Dialoge in `ui/`).

### M98: Vereinheitlichte API-Key- & OmniRoute-Scope-Verwaltung (Umgesetzt)
- **Umgesetzt:** Konsolidierte Sicht auf eingehende Archon-API-Tokens (`read_only`, `kanban_rw`, `agent_execute`, `admin_full`) und ausgehende LLM-Provider-Keys inklusive OmniRoute-Scope-Steuerung (auch in `/app/credentials` & `/app/settings`).

### M99: Context-Compaction Audit & modell-dynamische Fenster (Umgesetzt)
- **Umgesetzt:** Automatische Anpassung von `max_context_tokens` an das jeweilige Modell (128k / 200k / 1M statt pauschal 32k), direkte Parametrierung im Settings-UI sowie sichtbare Compaction-Marker im Chatverlauf.

### M100: KPI-Dashboard für Output-Wirtschaftlichkeit (Umgesetzt)
- **Umgesetzt:** Kosten-/Aufwands-Aggregation pro Prozess (Task mit `done` + Deliverable), Rollups nach Projekt/Agenten-Profil/Zeitraum sowie Zeitreihen-Vergleich je Output-Typ (auch in `/app/org`).

### M109: Code Mode — Token-Effizienz ohne Sicherheitsverlust (Umgesetzt)
- **M109a (Deferred Discovery):** 3 Meta-Tools (`search_capabilities`, `describe_capability`, `call_capability`) über `backend/tool_runtime.py` (~800–1.000 Token Footprint).
- **M109b (Isolierte Code-Sandbox + Capability-Broker):** Prozess-Isolation ohne FS/Env/Netzwerk mit Method+Path-Allowlist, Secret-Masking und `PreDecision`-Review für `write`/`destructive`.

### M111: Isolation & Resilience — Bulkheads, Tool-Output-Caps & Circuit-Breaker (Umgesetzt)
- **Umgesetzt:** Getrennte Scheduling-Klassen (Chat vs. Background-DAG vs. Eval), harte Tool-Output-Größenlimits vor Kontext-Injektion und Provider-Circuit-Breaker mit Fallback-Hierarchie und Backpressure.

### M112: Unveränderliches Event-Ledger & Verifizierbare Hash-Chain (Umgesetzt)
- **Umgesetzt:** Ausbau der HMAC-Audit-Kette zu einem crash-sicheren Event-Sourcing-Ledger mit Merkle-Root-Anker für lückenlose Business- und Compliance-Nachvollziehbarkeit.

### M115: Echte `wasmtime`-Tool-Sandbox (M109b-Upgrade) (Geplant – Hoch)
- **Zielbild:** Ablösung bzw. Ergänzung des bisherigen Python-AST-Prozess-Jails (`backend/code_mode_sandbox.py`) durch eine echte WebAssembly-Runtime (`wasmtime` via Python-Bindings oder kleinem Rust-Sidecar) mit harter Memory-, CPU- und Syscall-Isolation ohne Start-Overhead eines Docker-Containers (`backend/ephemeral_sandbox.py`).
- **Bausteine:** Capability-Broker-Anbindung über definiertes Tool-ABI (WIT), konfigurierbare Fuel-/Speicherlimits pro Aufruf und standardmäßig deaktivierter Dateisystem-/Netzwerkzugriff.

### M116: Signiertes & gepinntes Plugin-/Skill-/MCP-Lockfile (`archon-tools.lock`) (Geplant – Hoch)
- **Zielbild:** Supply-Chain-Absicherung für alle dynamisch geladenen Erweiterungen (`backend/plugin_manager.py`, externe Skills und `.mcp.json`-Server, inkl. bisherigem `v0.6.x`-Pinning-Backlog).
- **Bausteine:** Zentrales `archon-tools.lock` mit SHA-256-Hashes, optionaler Pflichtprüfung von SSH- oder `cosign`-Signaturen, Registry-/Git-Host-Allowlist in den Systemeinstellungen sowie Fail-Closed-Verweigerung bei Manipulation oder ungepinnten Quellen im Produktivmodus.

### M117: Typisierte `decide`-Knoten im DAG & produktive System-One-/Jev-Anbindung (Geplant – Hoch)
- **Zielbild:** Routing-, Triage- und Gate-Entscheidungen im Workflow-DAG laufen deterministisch über einen eigenen `decide`-Knotentyp statt über freien LLM-Text mit nachgelagertem JSON-Repair (`backend/structured_output_enforcer.py`).
- **Bausteine:** Drei feste Entscheidungsmodi (Auswahl aus definierten Optionen, Ja/Nein mit kalibrierter Wahrscheinlichkeitsschwelle, Bewertung auf geordneter Skala), `on_decision`-Kanten in `backend/workflow_dag_runner.py` / `backend/dag_validation.py` sowie produktive Anbindung an RKEV/Jev (Ablösung des `heuristic_demo`-Fallback-Pfads in `jev_router.py`) oder einen lokalen System-One-Classifier.

### M118: `on_behalf_of`-Transaction-Tokens über die gesamte Delegationskette (Geplant – Hoch)
- **Zielbild:** Lückenloser kryptografischer Nachweis, im Auftrag welches menschlichen Nutzers ein Agent, Subagent oder externes Tool gehandelt hat (direkter Verbund mit **M66**).
- **Bausteine:** Kurzlebige, signierte Transaction Tokens auf Basis von `backend/tool_warrants.py` und `archon/core/delegation_crypto.py`, Weitergabe des `on_behalf_of`-Claims über Orchestrator, Subagenten und MCP-/API-Hops sowie verpflichtende Protokollierung in `backend/otel_tracer.py` und dem GoBD-HMAC-Audit-Log.

### M119: Spec-abgeleiteter Egress pro Agent & Workflow (Phase 1 umgesetzt – Hoch)
- **Umgesetzt (Phase 1, 2026-12-02):** Deterministischer, statischer Egress-Extraktor (`backend/egress_spec_extractor.py`) für Profile und DAG-Specs inkl. Userinfo-/Query-Secret-Redaktion und Loopback-Erkennung sowie Dry-Run-Vorschau `POST /api/security/egress-spec-preview` in `archon/routers/security.py` (ohne Audit-Log-Fehlalarme).
- **Phase 2 (offen):** Durchsetzung pro Lauf im Egress-Proxy bzw. Container-Filter und Audit-Nachweis für blockierte Abweichungsversuche.

### M120: Offener A2A-Standard mit `/.well-known/agent-card.json` (Phase 1 umgesetzt – Mittel)
- **Umgesetzt (Phase 1, 2026-12-02):** Rein lesender, streng allowlist-projizierter Discovery-Builder (`backend/a2a_agent_card.py` mit Freitext-Redaktion und Host-Header-Validierung) + `GET /.well-known/agent-card.json` in `archon/routers/mcp_gateway.py` (`Cache-Control: no-store`, fail-closed hinter `auth_gate.py`, öffentliches Discovery nur per Opt-in `ARCHON_A2A_CARD_PUBLIC=1`).
- **Phase 2 (offen):** Schreibende A2A-Task-Endpunkte mit RBAC/HITL-Gate und W3C-`traceparent`-Durchreichung.

### M121: Strikte DAG-Specs — JSON-Schema, JSON-Pointer-Fehler, Mermaid-Export & Canvas (Phase 1 umgesetzt – Mittel)
- **Umgesetzt (Phase 1, 2026-12-02):** Einheitliches Feld-Inventar (`backend/dag_spec_fields.py`), kanonisches JSON-Schema Draft 2020-12 + strikter Fail-Closed-Validator mit RFC-6901-JSON-Pointern (`backend/dag_spec_tools.py`), deterministischer `flowchart TD`-Mermaid-Export (`backend/dag_spec_mermaid.py`), Sub-Router `archon/routers/operations_dag_spec.py` (`/api/operations/workflows/dag/{schema,validate,mermaid}`) sowie UI-Prüfpanel (`DagSpecPanel.tsx`) in `/app/workflows`.
- **Phase 2 (offen):** Ausbau der Workflow-Ansicht zu einem visuellen Canvas-Editor auf derselben kanonischen JSON-Spec.

### M122: Optionaler Secrets-Manager-Adapter (OpenBao / HashiCorp Vault) (Geplant – Mittel)
- **Zielbild:** Für Team- und Enterprise-Deployments können LLM-Provider-Keys, HMAC-Audit-Schlüssel und Warrant-Signing-Keys optional aus OpenBao oder HashiCorp Vault bezogen werden statt aus lokalen `.env`- und Key-Dateien (Erweiterung zu **M66**; das 5-Minuten-Docker-Compose-Setup bleibt Standard ohne Zwang zu externer Infrastruktur).
- **Bausteine:** Einheitlicher Secret-Provider-Adapter (`env`/`file` als Default, `openbao`/`vault` als Opt-in), kurzlebige Lease-/Token-Rotation und optionales Transit-Signing für Transaction Tokens.

### M123: Überarbeitung der Plugin-Sektion & Plugin-Architektur (Geplant – Sehr hoch)
- **Ausgangslage:** Aktuell laufen zwei halb zusammengeführte Plugin-Welten nebeneinander — Hermes-Plugins (`~/.hermes/plugins/*/plugin.yaml` über `archon/routers/guardian.py` inkl. `_PLUGIN_AUTONOMY_BRIDGE`) und modulare Archon-Plugins (`plugins/` über `backend/plugin_manager.py` und `archon/routers/plugins.py`). UX, Lebenszyklus (Installieren, Konfigurieren, Deaktivieren, Deinstallieren) und Abgrenzung zu Skills/MCP-Servern sind uneinheitlich.
- **Zielbild (Architektur-Abstimmung offen):** Klare, konsolidierte Plugin-Sektion mit eindeutigem Datenmodell, einheitlicher Konfiguration/Statusanzeige und sauberer Verknüpfung zu **M116** (`archon-tools.lock`).

### M124: CRM-Abgrenzung & Single-Source-of-Truth-Bereinigung (Phase 1 umgesetzt – Hoch)
- **Umgesetzt (Phase 1, 2026-12-01):**
  - Stillgelegtes Next.js/PocketBase-Legacy-Frontend (`frontend/`, Port 3005) aus dem Repo entfernt.
  - `.github/workflows/ci.yml` sowie die Frontend-Vertragstests (`tests/test_med2_g_frontend.py`, `test_med_d07_d08_d09.py`, `test_fix_batch17.py`, `test_p5_trace_bridge.py`, `test_w7_a_ui.py`) auf die produktive React Next-UI (`ui/`) umgestellt.
  - Interner Router `archon/routers/crm.py` im OpenAPI als `deprecated=True` markiert; offizielle Kontakt-SSOT-Brücke zum externen CRM ist `scripts/archon_crm_mcp.py`. ERP-Belegfluss (`erp_*.py`) und `CRM/` bleiben unverändert.
- **Phase 2 (nach Prüfung):** Auslagerung des Verzeichnisses `CRM/` in ein eigenes privates Git-Repository (z. B. via `git subtree split`) und anschließendes Entfernen von `CRM/` sowie nach 30-Tage-Telemetrie-Gate (WP-7) ggf. endgültiger Rückbau ungenutzter `/api/crm/*`-Altendpunkte.

### M125: SCRUM-Mechanik im Projekt- & Task-System (Geplant – Mittel)

- **Ausgangslage (micha, 03.12.2026):** SCRUM soll als Mechanik **neben** dem Kanban-System ergänzt werden, nicht als Ersatz. Verbindlich übernommene Elemente: Sprint-Ziele, priorisiertes Backlog, Definition of Done, Retrospektiven. Grundlage ist die bereits vorhandene Multi-User-Fähigkeit; Ausbau auf deutlich mehr Benutzer ist in der Roadmap vorgesehen.
- **Offen (Design-Klärung vor Umsetzung):** Datenmodell (Sprint/Backlog/DoD-Checklisten), Sichten im UI, Verhältnis Sprint ↔ Kanban-Task ↔ Workflow, Retro-Workflow und Berichte. Kein Architektur-Entwurf vor dieser Klärung.

### M126: Archon-Module als Hermes-Agent-Plugins veröffentlichen (Geplant – Mittel)

- **Ausgangslage (micha, 03.12.2026):** Bestehende Archon-Module — ausdrücklich genannt: AI-Boardroom, Free-Tier-Radar (Internet-Watchdog), weitere nach Auswahl — sollen als Plugin-Pakete für Hermes Agent gebaut und veröffentlicht werden. Doppeltes Ziel: (a) die Module eigenständig nutzbar machen, (b) Archon OS über die Plugins **promoten** (Onboarding-Pfad „Plugin zuerst, Archon OS als Vollsystem").
- **Offen (Design-Klärung vor Umsetzung):** Plugin-Schnittstellen-Spez (Hermes-Plugin-Manifest vs. Archon-Modul-Code, Grenzen vgl. M123), Reihenfolge der Module, Backend-Anbindung der Plugins (lokal vs. Cloud-Endpoint), Lizenz/Distribution (GitHub/Marktplatz) und Promo-Material. Kein Architektur-Entwurf vor dieser Klärung.

### M127: Startup-Wizard-Überarbeitung & GitHub-Pakete (Geplant – Mittel)

- **Ausgangslage (micha, 03.12.2026):** Der bestehende Setup-/Onboarding-Wizard wird komplett überarbeitet (moderner Erstlauf: Kern-Checks, Mandant/User-Anlage, Modul-Auswahl, Demo-Modus-Zugang). Daraus abgeleitet: verteilbare Installations-/Demo-Pakete für GitHub (Release-Pakete, One-Command-Setup, Zero-Key-Demo als Einstieg).
- **Offen (Design-Klärung vor Umsetzung):** Wizard-Scope (Schritte, Reihenfolge, Skip-Logik), Paket-Schnitt (Docker-Images vs. Skripte vs. Compose-Bundles), Verhältnis zu M126 (Plugins als weiterer Einstiegspfad). Kein Architektur-Entwurf vor dieser Klärung.

### M128: Archon Desktop – Stufe A: Lokale Web-App (Geplant – Mittel)

- **Ausgangslage (micha, 03.12.2026):** Hypothetische Anfrage „Archon als reine Windows-App für Solonutzer, ohne Multi-User, ohne technisches Verständnis" wurde als grundsätzlich machbar bewertet. Weg A als kleinste Vorstufe: **signierter Windows-Installer** mit Python-Embedded-Paket + App, uvicorn auf `127.0.0.1`, Start per Startmenü/Tray, UI im Browser. Kein Docker, kein Webview. Fühlt sich für den Nutzer wie eine App an.
- **Enthält die wiederverwendbaren Desktop-Bausteine:** Solo-Modus als Feature-Flag (eine Codebasis, kein Fork; Auth-Gate/Tenants abschaltbar), LLM-Onboarding-Wizard für Laien (API-Keys abfragen, lokales Ollama automatisch erkennen — baut auf M127 auf), Code-Signing (Azure Trusted Signing ~10 €/Monat, alternativ EV-Zertifikat 300–500 €/Jahr — SmartScreen-Pflicht für die Zielgruppe), Auto-Update-Kanal, Backup/Restore.
- **Bedingungen:** Docker-abhängige Funktionen (Agenten-Runtime, n8n, AnythingLLM, docker-socket-proxy) hinter eine Runtime-Schnittstelle legen oder für Stufe A ausklammern. Stores bleiben JSON/SQLite, Volumes werden `%APPDATA%`.
- **Grobe Schätzung:** 3–5 Wochen (1 Entwickler, fokussiert). Große Unbekannte: Tiefe der Hermes-Runtime-Container-Kopplung im Archon-Code (in ~½ Tag messbar).
- **Offen (Design-Klärung vor Umsetzung):** Solo-Modus-Schnitt (was bleibt von Auth/Mandanten?), Runtime-Interface (eingebettet/Docker/extern/nicht vorhanden), Feature-Umfang Stufe A vs. B, Free-vs-Bezahlt-Zielbild.

### M129: Archon Desktop – Stufe B: Echte Windows-Desktop-App (Geplant – Hoch)

- **Ausgangslage (micha, 03.12.2026):** Micha tendiert direkt zu Weg B (Entscheidung A-vs-B bleibt offen, fällt später). **Tauri/Electron-Shell** als Fenster + **Python-Sidecar** + **PocketBase-Sidecar** (Go-Binary bündelbar) + **SQLite statt Volume-Stores**; Hermes-Runtime als zweiter Python-Sidecar eingebettet — Prozess-Management, Portwahl, Crash-Recovery nötig. WebView2 ist auf Win10/11 vorinstalliert. Ziel: reine Windows-App für Solonutzer ohne technisches Verständnis, keine Multi-User-Variante.
- **Bedingungen:** Alle aus M128 (Signing, Auto-Update, Backup, Solo-Modus, LLM-Wizard) plus Sidecar-Orchestrierung; ehrlicher Funktionsumfang — Multi-Tenant, Enterprise-Audit, Container-Monitoring entfallen oder werden optional („Connectors").
- **Grobe Schätzung:** +6–10 Wochen ggü. M128; Vollparität incl. eingebetteter Agenten-Runtime + n8n/AnythingLLM-Connectors +2–3 Monate. Laufender Mehraufwand zwei Betriebsarten: ~15–20 %.
- **Nicht empfohlen (verworfen):** Weg C — Docker Desktop hinterm Installer (WSL2-Zwang, vhdx-Wachstum, Support-Hölle für Laien).
- **Offen (Design-Klärung vor Umsetzung):** Sidecar- vs. Single-Process-Architektur, Tauri vs. Electron (Größe/Memory), Update-Mechanik der Sidecars, Verhältnis zu M126/M127 (Plugin-/Wizard-Einstiege als Promo-Kanäle), Lizenz-/Vertriebsmodell.

### M130: Mehrere Übersichtsansichten über oberes Icon-Tab-Menü (Geplant – Mittel)

- **Ausgangslage (micha, 03.12.2026):** „Dashboard aus dem Menü raus und hinter das Logo legen" ist umgesetzt (Logo-Klick → Mission Control, F5 landet dort). Später sollen **weitere Übersichtsansichten über ein oberes Icon-Tab-Menü im Header** erreichbar sein.
- **Offen (Design-Klärung vor Umsetzung):** Welche Übersichten (Kandidaten: Cockpit, Flotten-/Agenten-Übersicht, System-Health, Kosten/Budget)? Verhältnis zum Logo-Einstieg (Logo = Home, Tabs = Varianten?), Rollen/Rechte pro Tab, Persistenz des zuletzt gewählten Tabs, Verhalten auf schmalen Fenstern. Kein Architektur-Entwurf vor dieser Klärung.

### M131: Live-Overlay-Abbau — Store-Regeln → Code/Bausteine, Store leeren (In Arbeit – Kern erledigt 03.12.2026)

- **Herkunft der „Alt-Regeln" (belegt 03.12.2026, drei Schichten):**
  1. **`static/css/themes.css`, aktiver Bake-Block ab Z. ~1657** („CSS Live Studio — Regeln fest übernommen 21.11.2026", 77 Regeln) — damals aus dem Store in Code überführt, Store geleert.
  2. **`static/custom_studio.css`** (Bake vom 27.11.2026, 5 Regeln, u. a. `#system-settings-modal-card { width: 1382px }`).
  3. **Server-Store `theme_live_overrides.json`** (zuletzt 4 Regeln, Settings-Studio-Layout) + localStorage-Kopie im Browser.
  Zusätzlich zwei **inaktive** Archive als Kommentar in `themes.css` (`ARCHIVED-LIVE-STUDIO-RULES` 181 Deklarationen, `ARCHIVED-BAKED-OVERRIDES`) — reine Historie, keine Wirkung.
- **Erledigt (03.12.2026):** Die 4 Store-Regeln nach `themes.css` migriert (Sektion „MIGRATION 03.12.2026"), Store auf `{rules:{}, reset_all:true, migration_version:2026120312}` gesetzt → Overlay und localStorage geräumt. Live verifiziert: Runtime-Styletag nur noch Header-Kommentar, `localStorage['archon_theme_live_overrides']` = null, migrierte Regel greift aus `themes.css`. Backups: `themes.css.bak_20261203`, `theme_live_overrides.json.bak_20261203` (im Container unter `/app/data/`).
- **Offen:** (a) Der 77-Regel-Block enthält Struktur-Selektoren ohne ID-Anker (`div.px-6 > div.flex > div.w-9` etc.) — dieselbe Fehlerklasse wie die 265/283px-Fälle; schrittweise auf `os-*`/ID-Anker umziehen oder streichen. (b) `custom_studio.css` in `themes.css` konsolidieren (eine Datei = eine Wahrheit). (c) Studio-Schreibpfad: neue Live-Regeln sollen künftig bevorzugt als Baustein/Variante landen, nicht im Store.

---

### M132: Sprachassistenten-Anbindung „JARVIS" (Geplant – Hoch)

- **Ausgangslage (micha, 04.12.2026):** Der Telegram-Bot beweist, dass ein externer Kanal denselben Agenten-Router bedienen kann. Gewünscht ist dieselbe Anbindung als **Sprachassistent** — also sprechen statt tippen, mit Antwort in Sprache.
- **Scope (Vorschlag, Stufen):**
  1. **Push-to-Talk im UI** (Mikrofon-Button im Header, Aufnahme → STT → Chat-Eingabe) — kleinster Nutzen, keine neue Infrastruktur.
  2. **Lokale STT/TTS**: `faster-whisper` (GPU/CPU) für Erkennung, `piper`/System-TTS für Antwort; DSGVO-konform ohne Cloud.
  3. **Gesprächs-Gateway** (`backend/voice_gateway.py`): Session-Begriff, Dialog-Kontext, Unterbrechen (Barge-in), Timeout; Routing auf den bestehenden Agenten-Router mit denselben Policy-/Budget-Gates.
  4. **Wake-Word** optional (`openWakeWord`) — bewusst unter einem Schalter, weil Dauer-Mikrofon ein Datenschutz-Thema ist.
- **Harte Vorgaben:** Kein Kanal darf Gates umgehen — HITL-Freigaben bleiben bestätigungspflichtig, auch per Sprache (Ansage + „Freigeben"/„Ablehnen" als **zweiter** Bestätigungsschritt, nie allein durch die Erkennung).
- **Offen (Klärung vor Bau):** Wo läuft STT (Client-Browser vs. Server)? Wie wird ein Sprecher einem Multi-User-Konto zugeordnet (Stimme ≠ Identität — Vorschlag: Konto-Login + Sprach-Bestätigung, keine Sprecher-Identifikation)? Braucht es eine eigene „JARVIS"-Stimme/Persona im SOUL-System?
- **Abhängigkeit:** M133 (gemeinsames Kanal-Modell) — Voice ist ein Kanal unter mehreren, nicht ein Sonderfall.

### M133: Weitere Kommunikationskanäle neben Telegram (Geplant – Hoch)

- **Ausgangslage (micha, 04.12.2026):** Telegram ist heute der einzige externe Kanal. Gewünscht sind weitere Wege, ohne pro Kanal eine eigene Sonderlocke zu bauen.
- **Architektur (Vorschlag):** Ein Normalisierungskern — eingehende Nachricht → `{channel, sender, text, attachments, reply_to}` → Agenten-Router → Antwort zurück über denselben Adapter. Jeder Adapter ist ein Plugin mit `send()`/`receive()`; Policy-, Budget- und Audit-Kette bleiben kanalunabhängig (dieselbe Event-Ledger-Spur wie Telegram).
- **Kandidaten in Reihenfolge des Nutzens:** Signal (Signal-CLI/Matrix-Bridge, Datenschutz stark), Matrix (offener Föderations-Standard, self-hosted), Slack/Discord (Teams-Kontext), E-Mail (IMAP/SMTP, für Formulare und Belege), WhatsApp Business Cloud API (Reichweite, aber Meta-Abhängigkeit), generische Webhooks/HTTP (für Fremdsysteme).
- **Harte Vorgaben:** Keine Secrets im Klartext (Kanal-Tokens über den Secrets-Adapter, M122); Rate-Limits und Zustell-Retry je Adapter; eingehende Anhänge laufen durch dieselbe Guard-/Scan-Kette wie Datei-Uploads.
- **Offen (Klärung vor Bau):** Welche Kanäle sind „Mensch-zu-Agent" (Dialog) und welche „System-zu-Mensch" (nur Benachrichtigung)? Sollen Kanäle pro Mandant/User schaltbar sein (Multi-User, vgl. M95)?
- **Abhängigkeit:** M95 (User-Kanäle) für die Zuordnung, M122 (Secrets) für Tokens, M132 (Voice) als erster neuer Adapter-Typ.

### M134: 3D-CAD/Modellierung für Agenten über Forma (MCP) (Geplant – Mittel)

- **Quelle (micha, 04.12.2026):** https://github.com/wrong-nebula/forma — MIT-Lizenz, 1,2 MB reines Rust.
  „A 1.2 MB pure-Rust rewrite of headless Blender built for AI agents — 3D B-rep modeling engine, CLI, and MCP server."
- **Warum relevant:** Archon erzeugt heute STL/3MF nur über Blender (Skill `blender-parametric-modeling`,
  z. B. ReSpeaker-Gehäuse). Forma ersetzt den 953-MB-Stack durch 1,2 MB, liefert `eval/inspect/tx/export`
  als **MCP-Tools (789 Tokens Schema)** und deterministische, wasserdichte Booleans — passend zum
  Code-Mode-/MCP-Konzept (M109) und zum Werkzeug-Sandboxing.
- **Belegte Werte (Herstellerangaben, README):** Cold-Start+GLB 16,9 ms statt 1.306,8 ms; Pass-Rate
  95,5–100 % statt 79,1 %; 3,49× weniger Tokens; 2,16 MB RSS statt 223 MB. Eigene Verifikation steht aus.
- **Scope (Vorschlag):** Forma als MCP-Server in die Tool-Registry aufnehmen (neben Blender), eigener
  Sandbox-Egress-Eintrag, Artefakt-Ablage für `.glb/.step/.stl/.svg`, Vorschau über den 4-View-Renderer
  im Showroom; Blender bleibt für Szenen/Animation.
- **Offen (Klärung vor Bau):** Reicht die B-rep-Abdeckung für unsere Teile (Gewinde, Bohrbilder, Verrundungen)?
  Wo läuft der Renderer (Server, CPU-only)? Wie werden Forma-Skripte versioniert (`.forma`-Datei je Bauteil im Repo)?
- **Abhängigkeit:** M109 (Tool-Discovery), M113-nahe Sandbox-Regeln, M116 (signiertes Tool-Lockfile).

---

### Produkt-Abgrenzung für Archon OS v1.0 (Entscheidung 07.12.2026)

- **Nächster Release-Meilenstein `v0.7.0` (HITL-Gate: ausdrückliche Freigabe durch Michael erforderlich):** Vollständige Umstellung auf React (`ui/` auf `/app/` als primäre UI) — **kein `v0.7`-Release ohne explizite Benutzerfreigabe**.

- **Archon 1.0 Core (Open-Source-Kern):** Multi-Agenten-Orchestrierungs-Suite mit Self-Hosted Governance-First (fail-closed Zero-Egress, atomare BudgetBank, signierte Tool-Warrants, Passkey-HITL, Effect-Ledger, HMAC-Audit-Chain) + Second Brain / RAG (Obsidian, AnythingLLM, CRAG, Core-Memory) + Tools (MCP, n8n, OmniRoute) + Operations inkl. **Kalender** (Kampagnen & geplante Termine).
- **ERP-Komplex (CRM, ERP, DATEV, ZUGFeRF, `time_tracking_invoice.py`):** Verbindlich als **Alpha (Post-1.0)** klassifiziert; im GitHub-Auftritt nur noch kompakt mit rotem Alpha-Badge ausgewiesen, technisch entkoppelt.
- **Spätere Premium-Module (nach 1.0, Core bleibt zu 100 % ohne sie lauffähig):** Visual CSS Studio (aktuell Dev-Tool), Prompt Studio, Full-SOUL.md, ggf. AI-Boardroom (inkl. War-Room-Tab).

### M135: Frontend-Ladezeiten-Diät & View-basiertes Lazy-Loading (Umgesetzt – Stufe 1+2)

- **Umgesetzt:** 19 schwere Skripte in `static/index.html` auf `defer` umgestellt, doppeltes `lucide.createIcons`-Wrapping entfernt und `static/js/archon_lazy_loader.js` für 8 On-Demand-Module (`erp_studio`, `crm_studio`, `finance_controller`, `watchdog_controller`, `prompt_studio`, `css_live_studio`, `research_lab`, `boardroom_war_room`) eingeführt.

### M136: Core-Hygiene, 11-Sprachen-Backend & Rest-Zyklen-Abbau (In Arbeit – Hoch)

- **Erledigt:** `it` und `nl` in `archon/core/locale_middleware.py` und `archon/core/exceptions.py` ergänzt (11-Sprachen-Parität).
- **Offen:** Die letzten 3 AST-Import-Zyklus-Cluster auflösen und Legacy-`.db`-Altlasten in `data/` bereinigen.

### M137: Hot-Path-Verdrahtung (11 Core-Module) & War-Room-Tab im Boardroom (Umgesetzt – Sehr hoch)

- **Core-Hot-Path (11/11 verdrahtet):** `tool_permission_manager`, `dry_run_simulator`, `citation_pinner`, `epistemic_hygiene`, `vault_hygiene`, `sla_contract_enforcer`, `time_travel_debugger`, `visual_web_agent`, `ephemeral_team_spawner`, `skill_synthesizer`, `vision_pipeline`.
- **AI-Boardroom:** `war_room_simulator` als eigener Lazy-Tab (`#boardroom-subtab-warroom`, `static/js/boardroom_war_room.js`) integriert.

### M138: Governance-Beweis-Suite & Benchmarks — 5 Kern-USPs (Umgesetzt – Hoch)

- **Scope:** 5 ADRs (`docs/adr/ADR-001..005`) + reproduzierbare Benchmarks und Negativtests (`scripts/run_m138_governance_benchmarks.py`, `tests/test_m138_governance_proofs.py`) für Zero-Egress fail-closed, atomare BudgetBank, signierte Tool-Warrants + Passkey-HITL, Effect-Ledger + Crash-Recovery und 0-Token JEV-Router.

### M139: Operations-Projekt-Index für 40.000+ Projekte (Geplant vor v1.0 – Hoch)

- **Zielbild:** Auch nach Monaten Produktivbetrieb mit zehntausenden Haupt- und Teilprojekten lädt Operations in `< 20 ms` statt synchron über alle Obsidian-Ordner zu laufen.
- **Bausteine:** SQLite-Metadaten-Index in `ops.db` (Titel, Status, Lead, Fortschritt, `primary_document`), serverseitige Pagination (`?limit=50&offset=0&status=...&q=...`) mit FTS5-Suche, Event-getriebene Aktualisierung aus `post_task_pipeline.py` (kein 25s-Full-Scan) und Lazy-Load der eigentlichen Vault-Dateien erst beim Öffnen einer Projekt-Card.

### M140: PostgreSQL-Produktions-Backend für Multi-User-Betrieb (Geplant kurz vor v1.0 – Hoch)

- **Zielbild:** Vollwertiger Multi-User- und Multi-Worker-Betrieb ohne SQLite-Single-Writer-Engpass, während SQLite WAL für lokale Single-User-Installationen Standard bleibt.
- **Bausteine:** Ausbau von `backend/db_backend.py` und `docker-compose.scale.yml` (`profile: postgres`), konsistente Migrationen/Schema-Parität für `ops`/`business`/`memory`, parallele Mandanten-Schemas sowie automatisierte Multi-Worker-Lasttests.

### M141: Optionales Coroutine-Replay im Durable Execution Kernel (Geplant Post-1.0 – Niedrig)

- **Zielbild:** Optionale Event-Sourcing-/Replay-Schicht nach `v1.0` für sehr lange Einzel-Agenten-Loops, die eine exakte Wiederaufnahme mitten innerhalb eines laufenden Schrittes ohne doppelte Side-Effects erlaubt (ergänzend zu den bestehenden DAG-Checkpoints und dem Effect-Ledger).

### M142: Multimodales SVG-/Code-Media-Modul für Workflows (`Qwen-SVG`) (Geplant Post-1.0 – Mittel)

- **Quelle (micha, 10.12.2026):** https://github.com/QwenLM/Qwen-SVG
- **Kernprinzip:** Einheitliche Code-Repräsentation für **CodeImage** (`<path>`, `<linearGradient>`), **CodeVideo** (`<animateTransform>`), **CodeLanguage** (`<text>`/`<path>`) und **CodeAudio** (`<cosine>`/`<band>`) in einer einzigen, menschlich les- und editierbaren SVG-Datei.
- **Workflow-Integration (`Task → Workflow → Agent → Gate → Artefakt`):**
  - Neuer Workflow-Baustein / Tool-Adapter für automatische Erzeugung und Nachbearbeitung von Diagrammen, UI-Illustrationen, animierten Produkt-Walkthroughs und Erklär-Grafiken direkt aus Agenten-Workflows.
  - Übergabe in den **Showroom** als editierbares `.svg`-Artefakt (plus optionaler Raster-Export nach `.png` / `.mp4`).
- **Sicherheits- & Governance-Vorgaben:**
  - Strikter **SVG-Sanitizer** vor jeder Vorschau/Auslieferung (keine ungeprüften `<script>`-Blöcke oder Event-Handler wie `onload`/`onclick` im gerenderten SVG; Audio-Decodierung nur über eine explizit gehärtete Player-Komponente).
  - Einbindung über `module_registry.py` (M123), Egress-Guard (M119, lokales/konfiguriertes Modell-Routing über OmniRoute) und BudgetBank-Limits.

### M143: TradingAgents-Benchmark & Read-only-Marktdaten-Tools für die Trading Desk (Geplant – Evaluation zuerst, Hoch)

- **Quelle (micha, 10.12.2026):** https://github.com/TauricResearch/TradingAgents (126.010 Sterne, Apache-2.0, Push 08.12.2026) – Video-Vorlage: „6 KI-Agenten als Trading-Desk“ (Leo | KI verstehen).
- **Befund Vergleich (10.12.2026):**
  - TradingAgents ist ein Research-Terminal: Haupt-Agent plant, ruft Daten-/Compute-Tools (Kurse, Historie, Technische Indikatoren, DCF/Risiko-Rechnung), briefet Spezialisten (Equity, Macro, Quant, Risk) und Skills (Company Snapshot, Earnings Preview/Review, Filing Review, DCF/Relative Valuation, Scenario Analysis, Market Brief, Technical Analysis, Portfolio/Thesis Review). Jede Zahl mit Quelle zitiert, Export PDF/Markdown, Sitzungen fortsetzbar. Wörtlich: „TradingAgents researches and answers; it does not place trades.“ Cloud-Sync (Tauric-Account) ist optional/opt-in – für Zero-Egress-Betrieb deaktiviert lassen; Daten-Keys (Tauric/Finanzdaten) sind vom Modell-Key zu trennen.
  - Archon Trading Desk ist eine Governance-Debatte: 6 feste Sitze (Lead, Orderflow, News, Execution, Risk, Skeptiker mit Veto), Paper-only per Schema (`extra="forbid"`, Order-Felder → 422), strikt validiertes Ticket (fail-closed `NO_TRADE` bei_parse-Fehler/Veto/Nicht-Konsens), BudgetBank/Audit-Kette/HITL im Hintergrund. Schwäche: `data_source=user_context_only` – keine Live-Daten-Tools, Zahlen sind Modell-Schätzungen aus Nutzerkontext; Execution-Sitz nutzt derzeit `realestate_dcf_calculator` als Profil (Fremdkörper, eigener Desk-Strategist zu prüfen).
- **Integration (kein Fork-Zwang, Apache-2.0 beachten):** Zuerst als separater Research-Dienst evaluieren (gleiche Paper-Setups, Vergleich: Ticket-Entscheidung, Quellenbelege, Kosten). Danach selektiv übernehmen: (a) Read-only-Marktdaten-Tools (öffentliche Quotes/Historie/Technik/Fundamentals, Quellen+Zeitstempel im Ticket-Kontext, Egress-Allowlist, keine Order-/Withdraw-Rechte), (b) Skills-Ideen (DCF, Earnings, Thesis-Pre-Mortem) als Archon-Profile/Tools nachbauen statt Code kopieren, (c) Zitationspflicht („jede Zahl mit Quelle“) in die Desk-Mandate aufnehmen.
- **Sicherheitsgrenze:** Auch hier gilt: Research-Agent ≠ Execution. Keine Broker-/Wallet-Keys in den Research-Kontext; Live-Ausführung nur über M144-Engine hinter BudgetBank/Warrant/Effect-Ledger.

### M144: Execution-Engine-Paper-Evaluierung (Freqtrade, Hummingbot, QuantDinger, Jesse, Kraken-CLI, AutoHedge) (Geplant – Paper vor Live, Hoch)

- **Shortlist (Recherche 10.12.2026, Sterne/Push/Lizenz):** Freqtrade (57.802, GPL-3.0, Push 10.12.2026, Krypto-Bot-Engine Dry-Run/Live), Hummingbot (21.676, Apache-2.0, HFT/Market-Making), QuantDinger (14.314, Apache-2.0, behauptet Paper+Live Multi-Asset inkl. MCP/Audit – als Neuling (Dez 2025) erst Code-/Broker-Audit vor jedem Key), Jesse (8.895, MIT, Backtest/Live u. a. Alpaca), AutoHedge (6.793, MIT, Push 11.05.2026, nur Solana, verlangt `WALLET_PRIVATE_KEY` – nur als Negativ-/Risiko-Benchmark, kein Live-Kandidat), Kraken-CLI (935, MIT, Push 10.12.2026, offiziell, MCP + Paper auf Live-Preisen – kleiner, aber execution-naher Kandidat für Kraken).
- **Architektur-Ziel:** Archon-Desk liefert nur das Ticket; eine deterministische Engine (separater Container/Prozess, LLM sieht dessen Credentials nie) führt aus. Harte Caps im Code (Gesamtbudget z. B. 100 €, Tagesverlust-Stopp, Max. pro Idee, Spot-only, kein Hebel in Phase 1), Kill-Switch, jede Order im Effect-Ledger + HMAC-Audit-Kette, Telegram-Report. Broker-API-Key ausschließlich Trade-only, **ohne Withdraw**, IP-Whitelist, dedizierter Sub-Account nur mit dem Experimentbudget. Wallet-Private-Key (Self-Custody-Seed) wird einem LLM-Agenten nicht gegeben; falls je Krypto-Wallet: frische isolierte Trading-Wallet nur mit Experimentbudget + Session-/Agent-Key mit Spend-Limit (z. B. Hyperliquid-Agent-Wallet/ERC-4337-Session-Key), niemals Haupt-Wallet.
- **Venue-Entscheid (Aktien vs. Krypto-Spot) nach Gebühren-Realität:** Bei 100 € Ticket fressen Mindestgebühren je Seite (Neo-Broker ~1 €, IBKR EU Tiered 0,05 % min. 1,25 € bzw. Fixed 3 €, US ab 1 USD) den Edge: Round-Trip-Hürde typischerweise 2–6 % vor Spread/Slippage/FX – Tages-Schwankungen liquider Aktien (1–2 %) tragen das nicht. Zudem haben DE-Neo-Broker (Trade Republic/Scalable) keine offizielle Bot-API; für automatisierte Aktien-Ausführung kommen nur API-Broker (IBKR mit Paper-API, Alpaca – DE-Live-Verfügbarkeit vorab prüfen, Saxo u. ä.) oder Kraken (Krypto/tokenisierte Aktien) in Frage. Entscheidung erst nach Paper-Phase + Fee-Rechnung pro Venue.
- **Go/No-Go-Gate vor Live-Geld:** Paper-Lauf über mehrere Wochen mit Journal (Ticket vs. tatsächlicher Verlauf), Fee-/Slippage-Abzug realistisch simuliert, Kill-Switch-Test, Key-Leak-Test (Log/Screenshot/Tool-Output ohne Secrets). Erst dann €100-Live-Härtung mit No-Withdraw-Key.

### M145: Legacy-Abbau der UI (Geplant – gestaffelt, Hoch)

- **Ist-Stand (Inventur 10.12.2026):** `ui/src/views/generated/` 161/167 Dateien mit 6.226 `data-legacy-click/input/change/error`-Attributen; `ui/src/views/classic/` 19 Templates mit 848 Inline-Handlern (`onclick=…`); `ui/src/lib/legacyActions.ts` 3.498 Zeilen Aktionsbus (reguläre Ausdrücke statt typisierter Events, IDs im Bus waren teils falsch verdrahtet – z. B. Agentenkader-Suche suchte nach nicht existierenden Containern). Daneben existieren native React-Teile (`AgentProfilesData`, `DialogHost` mit Avatar-Bibliothek) und die Classic-Referenzimplementierung in `static/js/*`.
- **Zielbild:** Jede generierte View bekommt echte React-Props/Events; der Transpiler (Classic-HTML → TSX) erzeugt statt `data-legacy-*` typisierte Handler. Der Aktionsbus wird viewweise ausgedünnt und am Ende gelöscht; Classic-Templates und `static/index.html` (922 KB Capture-Shell) folgen.
- **Pilot Agentenkader (10.12.2026):** Suche/Domänen-Filter/Titel-Sync nativ in `AgentProfilesData` (React-State `search`/`category`, Titel aus gewähltem Profil statt Capture-Default „Neuer Spezialist“); übrige Agentenkader-Buttons (Dice/Reset/Bibliothek/Save) über reparierte Bus-Handler bis zur M145-Umstellung der Basis-View.
- **Batch 2 – Audit & No-Op-Abbau (10.12.2026):** Sektionsweiter Re-Audit aller Haupt-Views (direct/noop/endpoint/generic/true-missing je View): **38 No-Op-Handler (`() => true`) → 0**, „Neu“-Entwurf (`createNewProfileDraft` → native `archon:profile-new-draft` in `AgentProfilesData`), Katalog-Collapse, Avatar-Upload (echtes Hochladen via `/avatar`-Endpoint statt Toast), Agenten-Tab (Chat-Verlauf laden, Modell/Provider/Reasoning sofort via `/model`-Endpoint speichern, Diktat per Web Speech), Profil-Editor-Kategorie/Callsign, Items (Live-Marge VK−EK, ERP-Suche mit Zähler), Watchdog-Schalter, LogStream-Quellmodus (aktive Kachel + Refresh-Event), Research-Modellanzeige, Boardroom-Chairman-Persistenz, Ops-Task-Entwurf, ERP-Bankdatei-Import in die Raw-Textfläche, CRM-Belegsummen/DMS-Dialog-Fallbacks, Corporate-Template-Typ, Passkey-HITL-Config-Loader, `window.withAvatarRevision` als stabile URL ohne Cache-Buster. Verbleibende „true-missing“ (7) sind `window.*`-Namensräume nachgeladener Classic-Skripte (`crmStudio.*` via `CrmData`, `renderFinance*` via `FinanceData`) – funktionieren über `invokeWindowLegacyExpr`, bleiben aber M145-Umbau-Schuld. Operations-Hauptview selbst: 0 No-Ops/0 Missing (19 direkt, 11 Endpoints, 8 Generic-Deckung – Generic-Pfade bleiben gesondert zu härten).
- **Batch 3 – Toast-Fakes & Generic-Explizit (10.12.2026):** Audit fand 30 „toast-only“-Kandidaten (10 davon echte Clipboard-Handler, falsch verdächtigt). Behoben: robuster Copy-Helper mit Fallback (10 Copy-Handler + `genericCopy`); Datei-Handler lesen jetzt Inhalt statt nur zu melden (CRM-Logo-Vorschau, Prompt-Datei, Boardroom-/Ops-Task-/Agenten-Anhänge als Marker im Composer); `toggleProfileDeployment` schaltet echt über `/status`; Inbox-Pin/Sender-Trust mit Persistenz; **Operations-Bulk echt**: Verschieben/Zuweisen/Taggen/Archivieren über `POST /api/operations/kanban/bulk` (Auswahl aus Checkboxen, Undo-Token + Undo-Toast), Bulk-Menüs schließen sich gegenseitig, Auswahl aufheben/Undo-Toast/Org-Undo explizit; Items-Drawer explizit (Öffnen/Schließen/Tabs/Neu/Auswahl-Highlight, Löschen = Archivieren via `POST /api/erp/items` mit Bestätigungs- und Fehlerpfad); Guardian explizit (Zeitraum-Kacheln, Profilfilter, Spaltensortierung mit Richtungswechsel); Research explizit (Profilwahl, Dossier kopieren, Dossier→Boardroom-Handoff per Event + `/app/ai-mastermind`, Quellen-Filter mit Zähler); Watchdog-Free-Tier speichert echt über `POST /api/v1/watchdog/free-tier/config` statt nur Toast. Übrige Toast-Reste (Showroom-Sandbox, Galaxy-Preset, Termin-Buttons, Rollen-Manager) bleiben als benannte Restschuld für Batch 4.
- **Batch 4 – Letzte Toast-Fakes & ERP-/Watchdog-/Boardroom-Explizit (10.12.2026):** Re-Audit: von 30 „toast-only“-Verdächtigen arbeiteten 10 Clipboard-, Galaxy-Preset-, Debatten-Export-, Rollen- und Notification-Handler bereits echt (Scanner-Fehlalarm). Echt gefixt: Showroom-Sandbox führt Code jetzt über `POST /api/views/showroom/run-code` aus (stdout/stderr/Exit im Output-Element); CRM-Folgetermin schreibt das Datum ins Feld und speichert über das Classic-CRM, Google-Kalender öffnet die TEMPLATE-URL wie im Original; Rollen-Manager lädt die Rollenliste, mutiert sie und POSTet das Array zurück (alter `{action}`-Payload war gegen das Listenschema falsch → 422); Operations-ERP komplett explizit (Subtabs `ops-erp-view-*`, `setTab`-Mapping, Belegzeile hinzufügen/entfernen, Builder-Reset, Adressauswahl, XRechnung/ZUGFeRD/DATEV über die echten Export-Endpunkte `/api/erp/documents/{id}/xrechnung.xml|zugferd.pdf` und `/api/erp/export/datev.csv`, Template-Editor/Bankimport über DialogHost); Agentenkader-Reste explizit (Tool zuweisen/entfernen über Profil-Save mit Gate-Rückmeldung, neue Chat-Sitzung als lokaler Reset – eine Create-Session-API existiert nicht, erste Nachricht erstellt sie –, Personalakte-Ansicht, Marktplatz-Tabs, BotScreen-Autorisierung/a11y-Pruning mit Persistenz, Liability-/ToolConfig-Dialoge); Watchdog global an/aus + Intervall über `POST /api/v1/watchdog/config`; Boardroom Thread leeren, Custom-Slot hinzufügen, Framework-Reset. **Nachheriger Re-Audit: Generic-Abdeckung nur noch in harmlosen Mechanismen** (close/open-Dialog via DialogHost-Registry, `setProjectsFilter` nativ in OperationsData verdrahtet, `crmStudio.*`-Namensraum der nachgeladenen Classic-Skripte in Adressen/Finance, Tab-Wechsel über SubStateSwitch) – die großen Brocken bleiben: generierte Views nativ umbauen (6.233 `data-legacy-*`), Classic-Skript-Inseln ersetzen, Root-`/`-Shell ablösen.
- **Batch 5 – Root-Umleitung & letzte Generic-Fälle (10.12.2026):** `GET /` leitet jetzt auf die React-UI `/app` um (302, `archon/routers/ui.py`), die Classic-Shell bleibt als dokumentierter Rückweg unter `/legacy` erreichbar (Test `tests/test_root_redirect_next_ui.py`); `/v2` und `/login` unverändert Classic. Finance-Rendering bekam echte Bus-Fallbacks (`renderFinanceReceipts`/`renderDunningInvoices` laden `/api/operations/receipts` bzw. `/api/operations/dunning/invoices` und rendern DOM-sicher mit Filterung – greifen, wenn `finance_controller.js` nicht geladen ist; ist es geladen, läuft weiterhin das Classic-Rendering über `invokeWindow`). Boardroom explizit (Tab-Umschaltung, Transkript kopieren/exportieren als `.md`, Diktat), Library explizit (Kategorie-Filter, Auswahl aufheben, Subtab), LogStream-Com-Kanal-Filter explizit. Damit ist die Generic-Ebene im Bus nur noch für Dialoge (DialogHost-Registry, verifiziert), `setProjectsFilter` (nativ in OperationsData) und `crmStudio.*` (nachgeladenes Classic, Adressen) im Einsatz – Restschuld: native Views statt Captures, Classic-Skript-Inseln CRM/Finance ersetzen (eigene native Daten-Komponenten), `/v2`+`/login` mit umziehen, sobald die letzten Classic-Flows (Live UI Editor schreibt `static/index.html`) migriert sind.
- **Ablauf je View:** Verhalten in nativer Komponente nachbauen → Smoke-Test (Klickpfade) → Bus-Handler der View löschen → Transpiler-Regel. Kein Big-Bang; Reihenfolge nach Nutzungsfrequenz.

### M146: Hermes-Desktop-Agentenkonfiguration & Sprachmodell-Auswahl nachbauen (Geplant – dringend, Hoch)

- **Vorbild (Ist-Zustand Desktop, gemessen 11.12.2026):** `%LOCALAPPDATA%\hermes\config.yaml` führt `model.default/provider/base_url`, getrennte Aux-Modelle (Vision, Transkription `whisper-*`, Titel), `fallback_model` (auskommentiert aktivierbar) und eine `providers:`-Sektion; die geführte Auswahl (CLI `hermes -p <profil> model` und Desktop-GUI) zeigt Provider mit Credential-Status, fragt fehlende Schlüssel im Fluss ab und validiert vor dem Speichern. Genau diese Führung hat am 10.12. gefehlt: Archon schrieb `provider: openrouter` ohne Key ins Desktop-Profil → `ProviderNotConfiguredError` vor jeder Modellantwort (Ursachenanalyse im Chat 10./11.12.).
- **Lücke in Archon:** Der Agentenkader-Editor hat nur lose Provider-/Modell-Selects (`#prof-edit-provider/#prof-edit-model/#prof-edit-reasoning`, Speichern via `POST /api/hermes/profiles/{id}/model`); die Katalog-/Preis-/Select-/Save-Key-Endpoints (`archon/routers/llm_providers.py`: `GET /api/llm-providers`, `/models`, `/available`, `/prices`, `POST /select`, `/save-key`, `/deploy`) werden nicht als geführter Fluss genutzt — kein Credential-Status pro Profil, keine Auflösbarkeits-Prüfung, keine Aux-/Fallback-Konfiguration, keine Test-Connection.
- **Zielbild (Umfang in drei Schritten):** (1) Provider-Karten im Agentenkader mit Status (Credential in Profil-`.env` vorhanden fehlt / OmniRoute-lokal), Modellwahl als durchsuchbarer Katalog (Preis + Kontextlänge aus `/prices` bzw. OmniRoute-`/v1/models`, Favoriten/Pin), Base-URL-Anzeige je Provider. (2) Speichern nur nach Auflösbarkeits-Check (Provider konfiguriert UND Key vorhanden ODER lokaler Proxy) mit klarer Fehlermeldung statt spaetem `ProviderNotConfiguredError`; Test-Connection-Button. (3) Aux-Modelle (Vision/Transkription/Titel) und Fallback-Modell pro Profil — spiegelt die Desktop-`config.yaml`-Struktur in Archons `config.yaml`-Schreiber (`profiles_service`).
- **Backend-Umfang:** schlanker Status-Endpoint (Provider × Credential-Präsenz je Profil aus den `.env`-Key-Namen — **nie Werte ausliefern**, nur vorhanden/fehlt); Key-Setzen schreibt wie bisher nur in die Profil-`.env` (Helper aus M145-Nachtrag `ensure_profile_env_file`, 0600, nie loggen). OmniRoute bleibt Default für 71/73 Profile (kein Key nötig, Proxy `127.0.0.1:20128` hostseitig), OpenRouter/OpenCode-Go nur mit Key im Profil.
- **Abnahme:** Neues Profil im Agentenkader anlegen → Provider wählen → ohne Key blockiert mit erklärendem Hinweis (kein 403-/Provider-Fehler zur Laufzeit) → Key setzen (wird in `.env` geschrieben, Test-Connection grün) → Modell aus Katalog wählen → Chat-Antwort im Agenten-Tab. Danach M145-Transpiler-Regel für die ersetzten Selects.

### M150: ERP-Bereich als eigenständige ARCX auslagern (Geplant – Mittel, ruht seit 23.12.2026)

- **Ist-Stand:** Der Bereich „Wirtschaft & ERP“ ruht ab Werk (`erp_alpha` in `backend/module_registry.py`, `default_enabled: False`). Es wurde nichts gelöscht, Code, Tests und Datenbanken sind unverändert vorhanden.
- **Ein Schalter:** Seitenleiste → „Sektionen“ → „Wirtschaft & ERP“ (Admin), wirkt sofort und dauerhaft (`settings.json["modules"]["erp_alpha"]`). Gleichwertig: `POST /api/v1/modules/erp_alpha/toggle` oder `ARCHON_ENABLED_MODULES=erp_alpha`.
- **Ruht mit:** die vier Menüpunkte und ihre Seiten, `/api/crm`, `/api/erp`, `/api/deals`, `/api/contracts`, `/api/operations/receipts`, `/api/operations/dunning`, `/api/v2/treasury`, ERP-Fälligkeiten im Kalender, Kontakt- und Belegsuche vor jedem Agentenauftrag sowie die laufende Prüfung der Treasury-Kette.
- **Läuft weiter:** Token Guard und Budgets, Freigaben, Kanban, Kurzvideo-Ablauf, Firmendaten und Briefvorlagen (`/api/corporate`), elektronische Signatur, Datensicherung, GoBD-Export unter `/api/governance` sowie Personalakte und SOUL der Agenten (`archon/routers/hr.py`, vorher fälschlich am ERP-Schalter).
- **Vor der Auslagerung zu klären:**
  - Rechnungszähler: Er steht im Datenordner `default` auf 5, in `archon-systems` auf 2. Vor dem Wiedereinschalten für echte Rechnungen einen führenden Bestand festlegen, damit keine Rechnungsnummer doppelt vergeben wird.
  - Kontakte liegen doppelt vor (`crm.db` und `erp.db`), Abgrenzung zum externen CRM siehe M124.
  - Mandantensteuerung (mehrere virtuelle Firmen) wird erst mit der ARCX gebraucht und dort entworfen.
- **Zielbild:** Manifest unter `plugins/arcx/` mit eigener Ansicht (`ui_surface`), ERP-Router und `erp_*.py` als Paket, Zugriff auf Kernfunktionen nur über Freigaben, Ereignisse und Firmendaten. Die vorhandenen ERP-Adapter (`erp-datev-zugferd`, `erp-lexoffice`, `erp-odoo`, `erp-sevdesk`) docken dort an.

## Ideen-Pool (beobachten, noch nicht geplant)

- **Externe Website-MCP-Endpunkte (Policy-gesteuert):** Optionale Anbindung externer Web-zu-MCP-Adapter nur für unkritische Recherche-Domänen (strikt ausgeschlossen für Finanzen/Compliance/Zero-Egress).
- **Vektorisierter Code-Index (lokales RAG für Agenten-Navigation):** Indexierung des Code-Stands nach grünen Commits in AnythingLLM/Chroma (mit `Dateipfad:Zeile:Commit` als Kompass, niemals als alleiniger Audit-Nachweis) oder deterministischer AST-/Call-Graph-Index.
- **Konfigurierbarer Docker-Build-Cache-Deckel & Wartungs-Optionen:** Konfigurierbares `ARCHON_DOCKER_BUILD_CACHE_LIMIT` in Update-/Rebuild-Skripten inkl. optionaler Dangling-Image-Bereinigung (ohne Volumes).
