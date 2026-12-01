# Archon OS – Offene Entwicklungs-Roadmap

> **Hinweis:** Abgeschlossene Meilensteine (Stand `v0.6.0.1`, u. a. Execution Hardening, PolicyEngine/BudgetBank, Effect-Ledger, SQLite-WAL-Konsolidierung, Multi-Agent-Orchestrierung, Content-Maschine v2, Passkey-HITL und Audit-Sanierung W0–W7) sind in [`CHANGELOG.md`](../../CHANGELOG.md) dokumentiert. Diese Datei listet ausschließlich **aktuell offene bzw. geplante** Vorhaben. **Produktmodell-Korrektur (23.11.2026):** Keine eigene Content-Domäne — Content läuft durchgängig als `Task → Workflow → Agent → Gate → Artefakt`.

| ID | Offenes Vorhaben | Priorität | Status | Kernfokus |
|---|---|---|---|---|
| **M2 / M34** | **Mobile Steuerapp für Android** | Mittel | Geplant | PWA vs. Native Client, sichere Remote-Anbindung (WireGuard/Tailscale/Tunnel), Push-Freigaben (HITL) & Kamera-Beleg-Scan |
| **M66** | **Hardware-gebundene Agent-Authentifizierung** | Mittel | Geplant | Agentenprozesse ohne eigene Secrets, TPM-2.0-/Secure-Enclave-Authenticator, Step-Up-Passkey-Freigabe & Action-Records |
| **M67** | **Host-seitige Zustandsführung & Prompt-Kompression** | Mittel | Umgesetzt | Schlanker Step-Prompt aus Host-Zustand + deterministischer Antwort-Prüfung (Ergänzung zu OmniRoute/Dispatch-Budgets) |
| **M68** | **Compliance-Inventar, DPIA-Register & Replay-Nachweis** | Mittel | Umgesetzt | Tenant-Compliance-Inventar, Art.-35-DPIA-Register, Aufbewahrungsfristen je Log-Typ, getesteter Audit-Replay & 1-Seiten-Policy-Export |
| **M69** | **Policy-as-Code für Freigaben (YAML & Vendor-Limits)** | Mittel | Umgesetzt | Versionierbare YAML-Regeln in `approval_policy_engine.py`, rollende 24h-Vendor-Limits, Telegram Approve/Deny-Buttons & signierte Freigabe-Tokens |
| **M70 / M74** | **Auto-Review-Runden, Validierungs-Agenten & „Braucht mich“-Panel** | Hoch | Umgesetzt | Einheitliche Freigabe-Oberfläche (Missions-/Policy-/HITL-Gates), Auto-Review vor Menschen-Gate & Beleg-Sammlung durch Validierungs-Agenten |
| **M71** | **Eval-Attestierung (Konfig-Fingerprint je Eval-Lauf)** | Niedrig | Umgesetzt | SHA-256-Fingerprint über Profile/SOUL, Prompts, Policy & Routing-Config je Eval-Arena-Lauf |
| **M72** | **Modellabhängiges Task-Sizing & Skills auf Leihbasis** | Niedrig | Umgesetzt | Dynamische Paketgröße je Modell-Kontextfenster & temporäre Skill-Zuweisung pro Task |
| **M95** | **Multi-User Urlaubs-/Vertretungs-Modus & User-Telegram-Kanäle** | Hoch | Umgesetzt | Menschliche Stellvertreter-Eskalation bei Timeout/Abwesenheit (nie Agent-Fallback) & benutzerspezifische Telegram-Kanäle |
| **M96** | **Visueller Ergebnis-Template- & Report-Designer** | Sehr hoch | Geplant | Zweigeteilter Canvas-Editor mit Drag-&-Drop-Variablen-Pool und individuellen Typografie-/Farb-Properties |
| **M97** | **Einheitliche Modal-, Header- & Blur-Overlay-UI-Überarbeitung** | Hoch | Umgesetzt | Systemweite Vereinheitlichung aller Detail-Modals (Größe, Z-Index, Backdrop-Blur) |
| **M98** | **Vereinheitlichte API-Key- & OmniRoute-Scope-Verwaltung** | Hoch | Umgesetzt | Konsolidierte Sicht auf eingehende Archon-API-Tokens und ausgehende Provider-Keys inkl. OmniRoute-Scope-Steuerung |
| **M99** | **Context-Compaction Audit & modell-dynamische Fenster** | Hoch | Umgesetzt | Dynamisches `max_context_tokens` je Modell (128k/200k/1M) statt pauschal 32k + Settings-UI-Steuerung |
| **M100** | **KPI-Dashboard für Output-Wirtschaftlichkeit** | Hoch | Umgesetzt | Kosten-/Aufwands-Rollup pro Projekt, Agenten-Profil und Deliverable-Typ (inkl. Zeitreihen-Vergleich) |
| **M109** | **Code Mode (Deferred Discovery → Isolierte Sandbox)** | Hoch | Umgesetzt | `search`/`describe`/`call`-Discovery (~800–1.000 Token Footprint) für ~200+ Endpunkte + isolierte Wasm-/Prozess-Sandbox mit Capability-Broker |
| **M111** | **Isolation & Resilience: Bulkheads, Tool-Output-Caps & Circuit-Breaker** | Hoch | Umgesetzt | Getrennte Scheduling-Klassen, harte Tool-Output-Größenlimits vor Kontext-Injektion & Provider-Circuit-Breaker mit Backpressure |
| **M112** | **Unveränderliches Event-Ledger & Verifizierbare Hash-Chain** | Mittel | Umgesetzt | Crash-sicheres Event-Sourcing-Ledger + Merkle-Log mit externem WORM-/Timestamping-Anker |
| **M115** | **Echte `wasmtime`-Tool-Sandbox (M109b-Upgrade)** | Hoch | Geplant | Sub-Millisekunden-WASM-Isolation (`wasmtime`) statt reinem Python-AST-Prozess-Jail; kein Docker-Overhead für kurze Tool-Läufe |
| **M116** | **Signiertes Plugin-/Skill-/MCP-Lockfile (`archon-tools.lock`)** | Hoch | Geplant | SHA-256-Pinning und optionale SSH-/cosign-Signaturpflicht für `plugins/`, externe Skills und `.mcp.json`-Server vor dem Laden |
| **M117** | **Typisierte `decide`-Knoten im DAG & System-One-/Jev-Routing** | Hoch | Geplant | Nativer `decide`-Knoten (Auswahl, Ja/Nein mit Schwellenwert, Skala) über RKEV/Jev oder lokalen Classifier ohne JSON-Repair-Overhead |
| **M118** | **`on_behalf_of`-Transaction-Tokens über Delegationsketten** | Hoch | Geplant | Kurzlebige signierte Delegationstokens (User → Orchestrator → Subagent → Tool/API) mit `on_behalf_of`-Claim in Traces und Audit-Log (M66-Verbund) |
| **M119** | **Spec-abgeleiteter Egress pro Agent & Workflow** | Hoch | Teilweise umgesetzt (Phase 1 erledigt) | Phase 1 erledigt: statischer Egress-Extraktor (`backend/egress_spec_extractor.py`) + Dry-Run-Vorschau (`POST /api/security/egress-spec-preview`). Phase 2 offen: harte Durchsetzung pro Lauf |
| **M120** | **A2A-Standard-Endpunkt (`/.well-known/agent-card.json`)** | Mittel | Teilweise umgesetzt (Phase 1 erledigt) | Phase 1 erledigt: rein lesende, allowlist-projizierte Agent Card (`backend/a2a_agent_card.py`, `GET /.well-known/agent-card.json`, fail-closed Opt-in). Phase 2 offen: A2A-Task-Ingress mit RBAC/HITL |
| **M121** | **Strikte DAG-Specs: JSON-Schema, JSON-Pointer, Mermaid & Canvas** | Mittel | Teilweise umgesetzt (Phase 1 erledigt) | Phase 1 erledigt: JSON-Schema Draft 2020-12, RFC-6901-JSON-Pointer-Fehler, Mermaid-Export (`backend/dag_spec_*.py`, `/api/operations/workflows/dag/{schema,validate,mermaid}`) + UI-Vorschau in `/app/workflows`. Phase 2 offen: visueller Canvas-Editor |
| **M122** | **Optionaler Secrets-Manager-Adapter (OpenBao / Vault)** | Mittel | Geplant | Optionale Auslagerung von Provider-Keys, HMAC- und Warrant-Schlüsseln in OpenBao/HashiCorp Vault statt lokaler `.env`/Key-Dateien |
| **M123** | **Überarbeitung der Plugin-Sektion & Plugin-Architektur** | Sehr hoch | Geplant | Konsolidierte Plugin-Oberfläche & Architektur (Klärung Hermes-Plugins vs. Archon-Module, Discovery/Install/Config-UX, klare Grenzen zu Skills & MCP) |
| **M124** | **CRM-Abgrenzung & Single-Source-of-Truth-Bereinigung** | Hoch | Teilweise umgesetzt (Phase 1 erledigt) | Phase 1 erledigt: Legacy-Next.js-`frontend/` (Port 3005) entfernt, CI/Tests auf React Next-UI (`ui/`) umgestellt, `/api/crm/*` als `deprecated` markiert (SSOT-Grenze über `scripts/archon_crm_mcp.py`). Phase 2 offen: Auslagerung von `CRM/` in eigenes privates Repo |

---

## Offene Arbeitspakete im Detail

### M2 / M34: Mobile Steuerapp für Android (Geplant – Mittel)
- **Architektur-Evaluation:** Installierbare Progressive Web App (PWA) vs. schlanker nativer Kotlin/Flutter-Client.
- **Remote-Konnektivität & Security:** Sicherer Zugriff ohne statische IP (WireGuard / Tailscale / Tunnel mit TLS), Push-Benachrichtigungen für HITL-Freigaben, Sprachnotizen und Kamera-Beleg-Scan direkt ins ERP.

### M66: Hardware-gebundene Agent-Authentifizierung („Agent Authenticator“) (Geplant – Mittel)
- **Zielbild:** Agentenprozesse halten keine eigenen Geheimnisse; Schlüssel liegen in Secure Hardware (z. B. TPM 2.0 / Secure Enclave / attestierter KMS) mit Origin-Binding, Step-Up-Passkey-Freigabe und signierten Action-Records in `audit_log.py`.

### M67: Host-seitige Zustandsführung & Prompt-Kompression (Geplant – Mittel)
- **Zielbild:** Auslagerung des Job-Zustands aus dem wachsenden Chat auf den Host, deterministische Prüfung jeder Modellantwort vor Übernahme und frische, kompakte Step-Prompts als Ergänzung zu OmniRoute/`cost_estimator.py`.

### M68: Compliance-Inventar, DPIA-Register & Replay-Nachweis (Geplant – Mittel)
- **Offene Bausteine:**
  - Automatisch generiertes Tenant-Compliance-Inventar („Agent → Datenklasse → Ziel lokal/Cloud → Freigabestufe“) inkl. PDF-Export.
  - DPIA-/Use-Case-Register (Art. 35 DSGVO) mit Change-Trigger bei neuen Modellen/Datenklassen.
  - Unterscheidbare Aufbewahrungsfristen je Log-Typ (GoBD 10 Jahre vs. Betriebs-Logs) + Feldpseudonymisierung.
  - Getesteter Audit-Replay aus Log-Einträgen, Ein-Seiten-Policy-Export sowie Art.-50-KI-Kennzeichnung für agentenerstellte E-Mails/Belege.

### M69: Policy-as-Code für Freigaben (YAML, Vendor-Limits, Telegram-Buttons, Freigabe-Tokens) (Geplant – Mittel)
- **Offene Bausteine:** Versionierbare YAML-Policy-Datei für `approval_policy_engine.py`, rollende 24h-Limits je Provider in `cost_estimator.py`, interaktive Approve/Deny-Buttons direkt in Telegram sowie kurzlebige signierte Freigabe-Tokens mit Prüfung vor Ausführung.

### M70 / M74: Auto-Review-Runden, Validierungs-Agenten & Freigabe-Gate 2.0 (Geplant – Hoch)
- **Offene Bausteine:**
  - Einheitliches **„Braucht mich“-Panel**, das Missions-, Policy- und MCP-HITL-Freigaben sowie Agentenrückfragen und unsichere Abbrüche in einer Liste bündelt.
  - Vorgeschaltete Auto-Review-Runden + Validierungs-Agenten, die vor Hochrisiko-Freigaben Belege/Prüfsummen einsammeln und an den Request hängen.
  - Einheitliche Pflichtfelder, Eskalations-Timeouts und Vertretungslogik über alle Freigabe-Ebenen.

### M71: Eval-Attestierung (Geplant – Niedrig)
- **Zielbild:** Vor jedem Lauf der Agent-Eval-Arena wird ein SHA-256-Fingerprint über Agenten-Profile/`SOUL.md`, Prompts, Policy-Datei und Routing-Config gebildet und am Ergebnis gespeichert.

### M72: Modellabhängiges Task-Sizing & Skills auf Leihbasis (Geplant – Niedrig)
- **Zielbild:** Dynamische Zerlegung von Aufgaben passend zum Kontextfenster des Zielmodells sowie temporäre Skill-Zuweisung je Task aus dem Skill-Index mit automatischer Rückgabe nach Abschluss.

### M95: Multi-User Urlaubs-/Vertretungs-Modus & Benutzer-spezifische Telegram-Kanäle (Geplant – Hoch)
- **Zielbild:** Bei Timeout oder Abwesenheit eskalieren HITL- und 4-Augen-Freigaben ausschließlich an menschliche Stellvertreter (Multi-User-RBAC, niemals Agent-Fallback), zugestellt über benutzerspezifische Telegram-Kanäle.

### M96: Visueller Ergebnis-Template- & Report-Designer (Geplant – Sehr hoch)
- **Zielbild:** Zweigeteilter Editor (Canvas links, Drag-&-Drop-Variablen-Pool rechts) mit individuellen Style-Properties (Schriftgröße, Font, Farbe, Gewicht, Ausrichtung, Abstände) für Aufgaben- und Showroom-Reports.

### M97: Einheitliche Modal-, Header- & Blur-Overlay-UI-Überarbeitung (Geplant – Hoch)
- **Zielbild:** Vereinheitlichung aller Detail-Modals und Overlay-Dialoge nach dem Maßstab des System Control Centers (feste Größen, konsistenter `backdrop-blur` inkl. Header, einheitliche Abstände/Typografie).

### M98: Vereinheitlichte API-Key- & OmniRoute-Scope-Verwaltung (Geplant – Hoch)
- **Zielbild:** Gemeinsame Verwaltungsansicht für eingehende Archon-API-Tokens (`read_only`, `kanban_rw`, `agent_execute`, `admin_full`) und ausgehende LLM-Provider-Keys inklusive OmniRoute-Scope-Steuerung.

### M99: Context-Compaction Audit & modell-dynamische Fenster (Geplant – Hoch)
- **Zielbild:** Automatische Anpassung von `max_context_tokens` an das jeweilige Modell (128k / 200k / 1M statt pauschal 32k), direkte Parametrierung im Settings-UI sowie sichtbare Compaction-Marker im Chatverlauf.

### M100: KPI-Dashboard für Output-Wirtschaftlichkeit (Geplant – Hoch)
- **Zielbild:** Kosten-/Aufwands-Aggregation pro Prozess (Task mit `done` + Deliverable), Rollups nach Projekt/Agenten-Profil/Zeitraum sowie Zeitreihen-Vergleich je Output-Typ bei bewusst manueller Nutzenbewertung.

### M109: Code Mode — Token-Effizienz ohne Sicherheitsverlust (Geplant – Hoch)
- **M109a (Deferred Discovery):** 3 Meta-Tools (`search_capabilities`, `describe_capability`, `call_capability`) über `backend/tool_runtime.py` (~800–1.000 Token Footprint).
- **M109b (Isolierte Code-Sandbox + Capability-Broker):** Prozess-/Wasm-Isolation ohne FS/Env/Netzwerk mit Method+Path-Allowlist, Secret-Masking und `PreDecision`-Review für `write`/`destructive`.

### M111: Isolation & Resilience — Bulkheads, Tool-Output-Caps & Circuit-Breaker (Geplant – Hoch)
- **Zielbild:** Getrennte Scheduling-Klassen (Chat vs. Background-DAG vs. Eval), harte Tool-Output-Größenlimits vor Kontext-Injektion und Provider-Circuit-Breaker mit Fallback-Hierarchie und Backpressure.

### M112: Unveränderliches Event-Ledger & Verifizierbare Hash-Chain (Geplant – Mittel)
- **Zielbild:** Ausbau der bestehenden HMAC-Audit-Kette zu einem vollständigen, crash-sicheren Event-Sourcing-Ledger (atomare Vor-/Nach-Einträge pro Transaktion + periodischer Merkle-Root-Anker auf WORM-Storage oder optionalem Timestamping/Blockchain-Anchor) für lückenlose Business- und Compliance-Nachvollziehbarkeit auch bei Abbrüchen.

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

### M119: Spec-abgeleiteter Egress pro Agent & Workflow (Geplant – Hoch)
- **Zielbild:** Statt nur einer globalen Domain-Allowlist (`backend/egress_firewall.py`) oder binärer Offline-Netze (`internal: true`) wird die erlaubte Ziel-Host-Liste direkt aus dem Agenten-Profil bzw. der Workflow-Spec (Modelle, MCP-Endpunkte, RKEV, erlaubte `fetch`-Hosts) abgeleitet.
- **Bausteine:** Statischer Egress-Extraktor vor dem Run (`dag_validation.py`), Durchsetzung pro Lauf im Egress-Proxy bzw. Container-Filter und Audit-Nachweis für jeden blockierten Abweichungsversuch.

### M120: Offener A2A-Standard mit `/.well-known/agent-card.json` (Geplant – Mittel)
- **Zielbild:** Standardkonforme Interoperabilität der Archon-Profile und des AI Boardrooms mit externen Agenten-Frameworks (ergänzend zu den internen A2A-Envelopes aus M114 und dem `/mcp`-Gateway in `backend/mcp_gateway.py`).
- **Bausteine:** Generierte Agent Card unter `/.well-known/agent-card.json` (Scopes, Fähigkeiten, Auth-Anforderungen), A2A-Task-Endpunkte mit RBAC/HITL-Gate und W3C-`traceparent`-Durchreichung über Agentengrenzen hinweg.

### M121: Strikte DAG-Specs — JSON-Schema, JSON-Pointer-Fehler, Mermaid-Export & Canvas (Geplant – Mittel)
- **Zielbild:** Workflows lassen sich sowohl von Menschen als auch von Coding-Agenten fehlerfrei erstellen, prüfen und visuell pflegen.
- **Bausteine:** Generiertes, striktes JSON-Schema für Workflow-DAGs (unbekannte Felder führen fail-closed zu Fehlern mit exaktem JSON-Pointer), automatischer Mermaid-Diagramm-Export pro Spec sowie Ausbau der Workflow-Ansicht zu einem visuellen Canvas-Editor, der direkt kanonische JSON-Specs liest und schreibt.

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

---

## Ideen-Pool (beobachten, noch nicht geplant)

- **Externe Website-MCP-Endpunkte (Policy-gesteuert):** Optionale Anbindung externer Web-zu-MCP-Adapter nur für unkritische Recherche-Domänen (strikt ausgeschlossen für Finanzen/Compliance/Zero-Egress).
- **Vektorisierter Code-Index (lokales RAG für Agenten-Navigation):** Indexierung des Code-Stands nach grünen Commits in AnythingLLM/Chroma (mit `Dateipfad:Zeile:Commit` als Kompass, niemals als alleiniger Audit-Nachweis) oder deterministischer AST-/Call-Graph-Index.
- **Konfigurierbarer Docker-Build-Cache-Deckel & Wartungs-Optionen:** Konfigurierbares `ARCHON_DOCKER_BUILD_CACHE_LIMIT` in Update-/Rebuild-Skripten inkl. optionaler Dangling-Image-Bereinigung (ohne Volumes).
