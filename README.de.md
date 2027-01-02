
Current release: v0.7.5.1 (pre-1.0).

<div align="center">

<img src="docs/system/screenshots/archon_header.png" alt="Archon OS — Agentic Operating System" width="1024" />

# ARCHON AGENTIC OS (2026)

**Self-Hosted Multi-Agenten-Orchestrierungs-Suite — Governance-First, Fail-Closed Zero-Egress & Lokales Second Brain**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Release: v0.7.5.1](https://img.shields.io/badge/Release-v0.7.5.1-6366f1.svg)](CHANGELOG.md)
[![ARCHON-NEXUS: ARCX v1.1](https://img.shields.io/badge/ARCHON--NEXUS-ARCX%20v1.1%20Registry-ef233c.svg)](https://github.com/michaelbeatman/archon-nexus)
[![Agenten: 73 Profile](https://img.shields.io/badge/Profile-73%20in%208%20Dom%C3%A4nen%20(DE%2FEN)-emerald.svg)](agent_profiles.json)
[![Prompts & Frameworks](https://img.shields.io/badge/Prompts-832%20%7C%2082%20Frameworks-0ea5e9.svg)](prompt_studio_catalog.json)
[![Multi-Arch](https://img.shields.io/badge/Docker-amd64%20%7C%20arm64-2496ED.svg)](Dockerfile)
[![Security: Zero-Trust](https://img.shields.io/badge/Security-Zero--Trust%20Socket%20Proxy-10b981.svg)](SECURITY.md)

[🇬🇧 English](README.md) · **🇩🇪 Deutsch** · [🇪🇸 Español](docs/readme/README.es.md) · [🇫🇷 Français](docs/readme/README.fr.md) · [🇵🇹 Português](docs/readme/README.pt.md) · [🇷🇺 Русский](docs/readme/README.ru.md) · [🇯🇵 日本語](docs/readme/README.ja.md) · [🇰🇷 한국어](docs/readme/README.ko.md) · [🇨🇳 中文](docs/readme/README.zh.md) · [🇮🇹 Italiano](docs/readme/README.it.md) · [🇳🇱 Nederlands](docs/readme/README.nl.md) · [🇵🇱 Polski](docs/readme/README.pl.md) · [🇹🇷 Türkçe](docs/readme/README.tr.md)

[🌐 Landing Page](https://michaelbeatman.github.io/ARCHON-OS/) | [🧩 ARCHON-NEXUS Katalog](https://github.com/michaelbeatman/archon-nexus) | [🤖 Agenten-Installationsprotokoll](INSTALL_AGENT.md) | [⚡ Zero-Key Live-Demo](#weg-c-sofortige-read-only-live-demo-archon_demo_modetrue) | [📘 Handbücher & PDFs](#dokumentation--handbücher-pdf)

</div>

---

> **Zuerst die Basis:** Archon OS ist ein Aufsatz auf **[Hermes Agent](https://github.com/NousResearch/hermes-agent)** von **[Nous Research](https://nousresearch.com)** — der autonomen Multi-Agenten-Runtime. Hermes ist die Engine; Archon OS macht daraus ein vollständiges, selbst gehostetes Betriebs-Ökosystem für Unternehmen.

Archon OS ist eine **selbst gehostete, Governance-first Multi-Agenten-Orchestrierungs-Suite**. Das System koordiniert **73 Agenten-Profile in 8 Fachdomänen**, verankert dein Wissen in einem lokalen **Second Brain / RAG** (Obsidian, AnythingLLM/Chroma, CRAG) und verbindet **55 lokale / 52 ARCHON-NEXUS ARCX-Bausteine**, **MCP- & n8n-Tools** sowie **Operations (Kanban, Operations-Kalender, Postfach-Triage)**.

### Kern-Säulen für Governance & Orchestrierung (Archon 1.0 Core)

- **Fail-Closed Zero-Egress:** Sensible Domänen (Finanzen, Verträge, Recht) werden strikt auf lokale LLMs geroutet; Worker-Container laufen bei Aktivierung in einem `internal: true` Docker-Netz ohne Internet-Route.
- **Atomare BudgetBank:** Kosten- und Token-Reservierung vor dem Dispatch (`reserve → settle/release`) verhindert unkontrollierte API-Kosten bereits vor dem LLM-Aufruf.
- **Signierte Tool-Warrants:** Zeitlich begrenzte, kryptografisch signierte Berechtigungen sind für privilegierte Tools (`pay`, `mcp__*`) zwingend vorgeschrieben.
- **Hardware Agent Authenticator (FIDO2 / WebAuthn USB & NFC):** Verbinde Archon OS mit Standard-Hardware-Keys (YubiKey, Nitrokey, SoloKeys, Token2) oder Plattform-Passkeys — mit **4 wirksamen Schutzstufen** (`off` / `guard` / `strict` / `paranoid`, Standard **`guard`**), Multi-Origin-Passkeys (`ARCHON_PASSKEY_ORIGINS`), optionalem **Nur-Hardware-Key-Modus** (`cross-platform`) und kryptografischem **Dynamic Linking** (SHA-256-Content-Hash-Bindung pro Aktion). Siehe [PASSKEY_HITL_GUIDE.md](docs/system/PASSKEY_HITL_GUIDE.md) und [ADRs 001–006](docs/adr/README.md).
- **Effect-Ledger & Durable Execution:** Jeder Seiteneffekt wird transaktional erfasst (`PENDING → COMMITTED / FAILED / UNKNOWN`) inklusive Reconciliation, Idempotency-Keys, Outbox/DLQ und Worker-Leases.
- **Manipulationssichere HMAC-SHA256 Audit-Chain:** Hash-verkettetes GoBD-/ISO-27001-Audit-Log (Env-Key + Hintergrund-Anker) für jeden LLM-Dispatch und jede Freigabe.
- **Second Brain, RAG & Operations:** Obsidian-Vault-Sync, AnythingLLM/Chroma-RAG, Operations-Kalender für Kampagnen/Termine, Kanban (4-Augen-Gate) und strukturierte **AI-Boardroom-Debatten** (82 Frameworks).

> ![ERP Alpha](https://img.shields.io/badge/ERP%20%2F%20CRM%20%2F%20DATEV%20%2F%20ZUGFeRF-ALPHA%20(Post--1.0)-dc2626.svg) **Optionale Business-Module (Post-1.0):** Das integrierte CRM-, ERP-, DATEV- und ZUGFeRF-Modul befindet sich ausdrücklich im **Alpha-Status** und wird nach `v1.0` ausgebaut. Der Fokus für `v1.0` liegt voll auf Orchestrierung, Governance, Second Brain und Operations.

---

### Aktueller Release-Stand (`v0.7.5.1`, 02.01.2027)

Maßgeblich ist der [CHANGELOG.md](CHANGELOG.md). Die wichtigsten Neuerungen in `v0.7.5.1` und den jüngsten Releases:

- **MCP-Aufträge, Ausschalter & Workflow-Freigaben (neu in `v0.7.5.1`):** MCP-Schnittstelle abschaltbar, API-Keys mit Ablaufdatum, MCP-Aufträge mit Status, Ergebnis und Dateien; eigene Workflow-Bausteine nur mit Freigabe, Zeitpläne beachten wartende Freigaben, Zwischenstände setzen Läufe fort.
- **Stabilitäts- & Betriebs-Release (`v0.7.4.6`):** Passwortmanager-Autofill nur noch auf der Anmeldung (Suchfeld in den Einstellungen bleibt leer); Plugin-Bereichsfilter kennt `data`, `development`, `operations` und `governance`; Kanban sortiert Zeilennummern statt Volltext und schreibt den Eskalationsvermerk nur einmal; Prüfprotokoll prüft nach Schlüsselrotation auch kurze Ketten; Server-Stack ohne `uvicorn --reload`, laufender Container hat Vorrang beim Update, Zugriffsprotokoll-Fix sowie neuer Windows-Installer und automatischer Android-APK-Release-Upload.
- **Aufgeräumte Oberfläche, schlanke ARCX-Werkzeuge & Programme aus dem Chat (neu in `v0.7.4.5`):** ruhigere Seiten in allen Bereichen und eine eigene Einstellungsseite; 27 schlanke Werkzeug-Bausteine (ab Werk aus) mit Update-Funktion; Claude Code, OpenCode und Codex aus dem Chat beauftragen, mit Freigabe samt Auftrag, Ordner und Grenzen, Arbeitskopie und Übernehmen-Knopf; Baustein Antigravity über den Host-Updater (ab Werk aus); der Master Chat zeigt den echten Absender; das Linux-Update baut Oberfläche und Image neu.
- **Härtungswelle & Task-Detail-Parität (neu in `v0.7.4.4`):** Alle 31 verbliebenen `PassthroughBody`-Router-Handler auf typisierte Pydantic-Schemas umgestellt (Zielwert 0 erreicht), 0 MyPy-Fehler über alle 760 geprüften Python-Module, 158+ neue Tests (inkl. 92 Tests für die 4 bisher ungetesteten Router) sowie vollständige Legacy-Parität im Kanban Task-Detail-Drawer (4-Augen-Qualitäts-Gate mit Passkey-Override, Obsidian-Projektbrücke, Entscheidungs-Reader, Archiv-Vollkopie, Governance-Felder und Parent-Task-Navigation).

- **Studio-Look zurück & Fehlerbehebungen (neu in `v0.7.4.3`):** Das abgestimmte Studio-Design ist wieder das Grunddesign und steckt jetzt fest in den Bausteinen der Oberfläche, mit gewohnter Seitenleiste und Reiter-Kacheln; die UI-Überarbeitung (Pakete 1–4) samt Schnellsuche aus `v0.7.4.2` wurde zurückgenommen. Korrigiert: Organigramm-Beziehungen, Mahntexte, Berichtsvorlagen und zwei falsche API-Adressen.
- **Mobile PWA (`/app/mobil`), Jarvis & unsignierte Android-Debug-APK (neu in `v0.7.4.2`):** Mobile Oberfläche mit *Jetzt*, *Freigabe*, *Video-Abnahme*, *Läuft* und *Senden* (8-MB-Chunked-Upload bis 300 MB & Share Target), **Jarvis**-Sprachassistent über OpenRouter (0,50-€-Tagesbudget), **Web Push** (`pywebpush`/VAPID) sowie einer **unsignierten nativen Android-Debug-APK** (`android-app/`, optionaler Opt-in-`NotificationListenerService` für den eigenen Betrieb). Anleitungen: [MOBILE_ZUGANG_GUIDE.md](docs/system/MOBILE_ZUGANG_GUIDE.md) · [ANDROID_APK_GUIDE.md](docs/system/ANDROID_APK_GUIDE.md).
- **Multi-Origin-Passkeys, 4 wirksame Schutzstufen & 15 neue ARCX-Bausteine (`v0.7.4.2`):** `ARCHON_PASSKEY_ORIGINS` für `localhost` + privates Tailscale-HTTPS (kein Funnel), SHA-256-Content-Hash-Bindung, 4 wirksame Passkey-Schutzstufen (`off`/`guard`/`strict`/`paranoid`, Standard **`guard`**), Preiszuschlag-Regel, **1-€-Standard-Kostengrenze** für Workflows, Tailscale-Karte in Setup-Wizard/Einstellungen und **15 neue ARCX-Bausteine** (**55 lokal / 52 in ARCHON-NEXUS**).
- **Native Windows-Desktop-App, Einzelplatz-Zeitplaner & Begleitdienst-Assistent (`v0.7.4.1`):** Eigenständiger Tauri-2-Windows-Installer (**derzeit unsigniert**, SmartScreen-Hinweis beim Erststart; ohne Docker) mit eingebettetem Python 3.13, eigenem Datenordner (`ARCHON_SOLO_MODE=1`), Archon-Logo im Start-Screen, automatischem Erststart-Assistenten inkl. Status-Erkennung & 1-Klick-Nachladen für **Ollama**, **Hermes Agent** und optional **OmniRoute** sowie 4 festen System-Zeitplänen statt n8n.
- **MCP-Steuerung, YouTube-Radar, geprüfte ARCX-Connectoren & Serverbetrieb (`v0.7.4`):** Archon lässt sich über MCP steuern, das YouTube-Radar zeigt echte Trends mit Sortierung, alle 40 ARCX-Bausteine wurden geprüft/repariert (u. a. echte ERP-, Coding- und lokale Medien-Anbindungen), und für den Betrieb auf einem Server gibt es HTTPS und Passkeys. Rechte-Freigaben und Paket-Installationen brauchen jetzt immer einen Passkey.
- **Human Interaction, Kurzvideo-Vorlage & gemeinsames Tagesbudget (`v0.7.3`):** Der erste Operations-Tab und eine Dashboard-Kachel sammeln alle Aufgaben, die auf dich warten. Die mitgelieferte Kurzvideo-Vorlage (9:16) führt mit vier Haltepunkten durch Recherche mit Quellen, Skript, Aufnahme und Clips je Szene sowie Titel und Beschreibung; **automatischer Videoschnitt und YouTube-Upload sind noch nicht enthalten**. Die Recherche nutzt OpenRouter-Websuche, DuckDuckGo, Wikipedia und YouTube-Titel. Ein Tagesbudget gilt jetzt gemeinsam für Chat, Workflows und Websuche (Standard 2,00 USD pro Tag; `ARCHON_BUDGET_OVERRIDE` ist standardmäßig aus).
- **ARCX v1.1 Unified Extension Standard, Opt-In UI-Surfaces & [ARCHON-NEXUS](https://github.com/michaelbeatman/archon-nexus) (M123, 9 Adapter & 55 lokale / 52 öffentliche Bausteine):** Verbinde beliebige Tools, APIs, ERPs, IoT-Broker oder Roboter über ein einziges deklaratives `arcx.json`-Manifest — mit **9 realen Adaptern** (`cli`, `http` REST/JSON-RPC/GraphQL/OpenAPI/Webhook, `mcp`, `python_module`, `wasm` M115, `core_hook`, `a2a`, `mqtt`, `ros2`), strengen Opt-In **UI-Surfaces** (`ui_surface` für Seitenleiste & Operations-Tabs inkl. gesandboxter Ansicht), einheitlichem `safety`-Profil (`physical_actuation` erzwingt HITL + FIDO2-Passkey + Simulate-First), `.env`-Credential-Tresor, offenem **[ARCHON-NEXUS](https://github.com/michaelbeatman/archon-nexus)**-Katalog (SHA-256-Prüfung & Fair-Use Community-Adapter), GitHub **Inspect → Approve**, **3-Spalten-Extension-Studio** und **ERP-/Shop-Konnektoren** (`erp-odoo`, `erp-lexoffice`, `erp-sevdesk`, `erp-datev-zugferd`, `erp-jtl`, `erp-weclapp`, `commerce-shopify`; ERP-Alpha-Bereich ab Werk aus). Siehe [ARCX v1.1 Spezifikation & Quickstart](docs/system/ARCX_EXTENSION_STANDARD_SPEC.md).
- **Workflow Studio (M121), SCRUM (M125) & VC-Boardroom (M148):** 3-Tab-Stations-Konfigurationsmodal & 1-Klick-Mermaid-Export im Matrix-Editor; eigener **Scrum**-Tab neben dem Kanban (Sprints, Story-Points, DoD-Checklisten, Retrospektiven); eigener **VC-Simulation**-Tab im AI-Boardroom (11-Faktoren-/55-Punkte-Scorecard & 10-Slide-Sequoia-Review).
- **Gehärtete Sandbox, A2A-Ingress & Multi-Kanal-Adapter (M115, M120, M133):** `wasmtime`-Tool-Sandbox mit Fuel-/Memory-Limits und Capability-Broker-ABI (`archon.call_capability`), fail-closed A2A-Task-Ingress (`POST /api/a2a/tasks`) mit HITL-Gate und ARCX-Export in `/.well-known/agent-card.json` sowie normalisierte Kanal-Adapter für Slack, Discord, Matrix, Signal-Bridge & Webhooks.
- **25-Baustein-Design-System, M96 Report-Designer & M145 Legacy-Abbau:** Alle 25 `.os-*`-Bausteine live verdrahtet, Drag-and-Drop-Report-Builder für Telegram/Popup/App, Legacy-UI-Parität und Entfernung von 19 ungenutzten Classic-Templates.
- **Governance & Betriebssicherheit (M66, M110):** FIDO2/WebAuthn Hardware-Keys, zentrale PolicyEngine, atomare BudgetBank (`reserve → settle/release`), signierte Tool-Warrants, Effect-Ledger mit Reconciliation, HMAC-SHA256 Audit-Chain und 24/7 `/livez`-Heartbeat.

> **Konfigurations- & Sicherheitshinweis:** Die getrackte `settings.json` enthält **keinen `auth`-Block**. Bei Bindung auf `127.0.0.1` läuft das System bewusst im **lokalen Single-User-Modus** (Fallback-Admin, kein Login) — **ausschließlich für die lokale Desktop-Nutzung**. Nicht-Loopback-Binds und externe `ARCHON_PASSKEY_ORIGINS` erzwingen die Anmeldung automatisch; vor LAN- oder Produktionsbetrieb muss `"auth": {"enabled": true}` gesetzt werden. In der getrackten `settings.json` sind **alle Zero-Egress-Flags ab Werk aus** (`privacy.zero_egress = false`, `zero_egress_strict = false`, `sensitive_local_routing = false`, `hard_block_on_local_offline = false`; der Python-Fallback in `backend/privacy_router.py` nutzt `True` für `hard_block_on_local_offline` nur, wenn der Schlüssel fehlt). Der ERP-Alpha-Bereich (`erp_alpha`) ist **ab Werk aus**. `config/version.json` meldet **v0.7.4.2** (frühe Version vor `1.0`). Windows-Installer und Android-Debug-APK sind **unsigniert**.

> **In diesem Checkout gemessene Zahlen:** 73 Einträge in `agent_profiles.json`, 73 Rollen in `roles.json`, 82 AI-Boardroom-Frameworks, 55 lokale / 52 ARCHON-NEXUS ARCX-Bausteine, 8 Standard-Container (`archon-os`, `omniroute`, `docker-socket-proxy`, `hermes`, `anything-llm`, `chroma`, `litestream`, `archon-autoheal`), 312 Portrait-Assets in `static/avatars/` und 832 Prompt-Templates.

## Dokumentation & Handbücher (PDF)

| Dokument | Deutsch (DE) | Englisch (EN) | Inhalt & Umfang |
|---|---|---|---|
| **Benutzer- & Firmenhandbuch (13 Sprachen)** | [**ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf**](docs/system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf) *(97 S., 1,9 MB)* | [ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf) *(97 S., 1,9 MB)* | Installation, Kapitel 1–19, 5 Use Cases, IT-Sicherheit/Verschlüsselung/DSGVO & A–Z-Glossar · Alle 13 Sprachen (PDF): [DE](docs/system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf) · [EN](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_EN.pdf) · [ES](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_ES.pdf) · [FR](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_FR.pdf) · [IT](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_IT.pdf) · [JA](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_JA.pdf) · [KO](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_KO.pdf) · [NL](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_NL.pdf) · [PL](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_PL.pdf) · [PT](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_PT.pdf) · [RU](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_RU.pdf) · [TR](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_TR.pdf) · [ZH](docs/system/ARCHON_OS_SYSTEM_MANUAL_2026_ZH.pdf) |
| **Vollständige Featureliste (PDF)** | [**ARCHON_OS_FEATURELISTE_2026.pdf**](docs/system/ARCHON_OS_FEATURELISTE_2026.pdf) | [ARCHON_OS_FEATURE_LIST_2026_EN.pdf](docs/system/ARCHON_OS_FEATURE_LIST_2026_EN.pdf) | Kompletter System- & Modul-Katalog, Zweisprachige Global Edition, Live-Demo-Modus, Setup-Wizard & FinOps *(älterer PDF-Stand; aktueller Stand im [CHANGELOG.md](CHANGELOG.md))* |
| **AI-Boardroom: 80 Frameworks** | [**ARCHON_OS_BOARDROOM_FRAMEWORKS_2026.pdf**](docs/system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026.pdf) | [ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf](docs/system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026_EN.pdf) | Alle 80 strukturierten Decision-Engine-Methodiken (DE & EN) & Index |

*Weitere Technik- & Sicherheitsdokumente:* [Mobiler Zugang (Tailscale & Passkeys)](docs/system/MOBILE_ZUGANG_GUIDE.md) · [Android-Debug-APK-Anleitung](docs/system/ANDROID_APK_GUIDE.md) · [Passkey- & HITL-Leitfaden (4 Schutzstufen)](docs/system/PASSKEY_HITL_GUIDE.md) · [Usecase-Katalog-Handbuch](docs/system/USECASE_KATALOG_GUIDE.md) · [EU AI Act, GoBD-PDF & Multi-Mandanten-Handbuch (M43/M49)](docs/system/EU_AI_ACT_GOBD_COMPLIANCE_GUIDE.md) · [Enterprise-Features & Playbooks-Handbuch](docs/system/ENTERPRISE_FEATURES_2026_GUIDE.md) · [MCP-Server (`/mcp`) Guide](docs/system/ARCHON_MCP_SERVER_GUIDE.md) · [Live-Demo-Modus (`ARCHON_DEMO_MODE`)](docs/system/LIVE_DEMO_MODE_GUIDE.md) · [First-Run Setup-Wizard](docs/system/FIRST_RUN_SETUP_WIZARD_GUIDE.md) · [Ökosystem & Migration](docs/system/ECOSYSTEM_AND_MIGRATION_GUIDE.md) · [Security Policy](SECURITY.md) · [Changelog](CHANGELOG.md)

---

## Einzel-Chatbot vs. Super-Agent vs. Archon OS

| Merkmal | Klassischer Chat | Einzelner „Super-Agent“ | **Archon Agentic OS** |
|---|---|---|---|
| **Spezialisten-Kader** | 1 Generalist | 1 Agent mit Tool-Liste | **73 Profile** (`agent_profiles.json`) mit **3-Stufen-`SOUL.md`** (`Compact` / `Pro` / `Full`) |
| **Entscheidungen** | Einmalige Antwort | Iterativer Loop | **AI-Boardroom**: getrennte Perspektiven, Kritik-Prompt & Synthese über **82 Frameworks** |
| **Langzeitgedächtnis** | Flacher Verlauf | Vektor-Snippets | **Obsidian Vault Sync**, Agenten-Personalakten, SQLite WAL & LRU-K Paging |
| **Datenschutz** | Cloud-Zwang | Keys in Env | **Zero-Egress-Gate & Privacy-Router Hard-Block** (Fail-Closed für Finanzen/Verträge/CRM bei Offline-Lokalmodell) + **Docker-Worker-Netz ohne Internet-Route (`internal: true`)** + **Dual-LLM Guard** |
| **Haftung & Kontrolle** | Ungeprüfter Output | Unkontrollierte Tools | **EU AI Act Engine (Art. 4 / Anh. III)**, **1-Klick GoBD-Verfahrensdoku-PDF**, **HITL-Gates** & **HMAC-SHA256 Hash-Kette (Env-Key; inkl. LLM-Dispatch-Nachweis je Call)** |
| **Operations & Planung** | Keine Integration | Externe SaaS-Ketten | **Kanban (4-Augen-Gate)**, **Operations-Kalender**, **Postfach-Triage**, **Multi-Mandanten-DB-Isolation** *(ERP/CRM: Alpha, Post-1.0)* |

---

## Einblicke ins System

### Animierte Produkt-Tour

| Prompt Studio (direkt im Chat) | 73-Profil-Flotte (3-Stufen-SOUL) |
|---|---|
| ![Prompt Studio](docs/system/screenshots/demo_1_prompt_studio.gif) | ![Agent Fleet](docs/system/screenshots/demo_2_agent_fleet.gif) |
| **Organisations-Hierarchie & Teams** | **AI-Boardroom-Debatte (82 Frameworks)** |
| ![Org Hierarchy](docs/system/screenshots/demo_3_org_hierarchy.gif) | ![AI Boardroom](docs/system/screenshots/demo_4_boardroom.gif) |

### System-Ansichten

| Mission Control & Operations | 73-Profil-Kader & 3-Stufen-SOUL |
|---|---|
| ![Mission Control](docs/system/screenshots/mission_control.png) | ![Agenten-Kader](docs/system/screenshots/kader.png) |
| **AI-Boardroom (Multi-Agenten-Debatte)** | **Org-Chart & Teams** |
| ![AI Boardroom Debate](docs/system/screenshots/boardroom_debate.png) | ![Org-Chart](docs/system/screenshots/org.png) |

[![Star History](https://api.star-history.com/svg?repos=michaelbeatman/ARCHON-OS&type=Date)](https://star-history.com/#michaelbeatman/ARCHON-OS&Date)

---

## Fundament & Pflicht-Module (Die 4 Archon-Säulen der Basis)

Archon OS funktioniert als Verbund aus vier zentralen Komponenten. Sowohl **Weg A** als auch **Weg B** richten diese im empfohlenen Standard-Profil automatisch komplett ein:

| Baustein | Aufgabe in Archon OS | Wie er installiert wird |
|---|---|---|
| **1. Docker** *(Desktop / Engine v2)* | Betreibt 8 Standard-Container (`archon-os`, `omniroute`, `docker-socket-proxy`, `hermes`, `anything-llm`, `chroma`, `litestream`, `archon-autoheal`; bis zu 24 mit Profilen) | **Automatisch angeboten** via `winget` (Windows), `brew` (macOS) oder `get.docker.com` (Linux) |
| **2. Hermes Agent** *(`nousresearch/hermes-agent`)* | Autonome Agenten-Runtime, Session-Gateway (Port `8644`) und Telegram-Brücke | **Automatisch geladen & gestartet** per Docker Compose gemeinsam mit Archon OS |
| **3. AnythingLLM + Chroma** *(Vektor-RAG)* | Versorgt **Zentralbibliothek → RAG** (`http://localhost:3001`) mit semantischer Dokumentensuche | **Automatisch geladen & gestartet** im Standard-Stack |
| **4. Obsidian** *(Desktop-App + Vault)* | Persistentes Markdown-Second-Brain (`/opt/data/obsidian`) für Berichte, Personalakten & Graph | Vault-Ordner werden in `./obsidian_vault` automatisch initialisiert; **Obsidian Desktop** wird automatisch angeboten (`winget` / `brew` / Flatpak) |

---

## Installation (2 Wege)

### Weg A: Durch deinen KI-Agenten installieren lassen (1 Prompt)

Öffne das Repository in **Antigravity**, **Claude Code**, **OpenAI Codex**, **Cursor** oder **Windsurf** und gib exakt diesen Prompt ein:

```text
Lies bitte INSTALL_AGENT.md und richte Archon OS auf meinem System ein. Führe zuerst den System-Check aus und stelle mir alle 6 Pflichtfragen, bevor du installierst.
```

Der Agent prüft Docker, RAM und laufende lokale Modelle, fragt Zielordner, Obsidian-Vault, Sprache, gewünschte Stack-Größe, API-Keys / lokale KI sowie Netzwerk-Binding sauber ab und verifiziert anschließend den Start.

---

### Weg B: Interaktiver 1-Click-Installer (für Einsteiger)

Beide Installer prüfen und installieren bei Bedarf **Docker** sowie **Obsidian Desktop**, legen die Vault-Struktur an, laden den **Nous Research Hermes Agent**, bauen Archon OS und synchronisieren alle 73 `SOUL.md`-Profile automatisch.

#### Windows (Doppelklick)
1. Repository klonen oder als ZIP herunterladen und entpacken.
2. Doppelklick auf **`setup.bat`** (oder Rechtsklick auf `setup.ps1` → *Mit PowerShell ausführen*).
3. Der Assistent führt durch alle Schritte (Enter übernimmt den Standardwert):
   - Fehlende Basis-Tools (**Docker Desktop** / **Obsidian Desktop**) automatisch via `winget` mitinstallieren
   - Pfad zu deinem Obsidian-Vault (Standard: `./obsidian_vault`)
   - Systemsprache (`de` / `en`) & Stack-Umfang (`Standard` [Empfohlen]: Archon + Hermes Agent + AnythingLLM/Chroma RAG + Socket-Proxy; `Full Automation`: + n8n + Ollama-Embed; `Minimal Core`)
   - KI-Provider-Keys (OpenRouter empfohlen, gilt für Archon & Hermes gemeinsam – oder leer lassen für Ollama / LM Studio)
   - Netzwerkzugriff (`127.0.0.1` nur lokal vs. `0.0.0.0` im WLAN/LAN)
4. Das Dashboard öffnet automatisch unter `http://localhost:8501`. Anschließend in Obsidian Desktop über *„Ordner als Vault öffnen“* auf `./obsidian_vault` zeigen.

*(Im Alltag genügt ein Doppelklick auf `start.bat` zum Starten und `stop.bat` zum geordneten Herunterfahren.)*

#### Linux & macOS (Intel & Apple Silicon ARM64)
```bash
git clone https://github.com/michaelbeatman/ARCHON-OS.git
cd ARCHON-OS
chmod +x install.sh
./install.sh
```
*(Mit `./install.sh --yes` läuft der Installer ohne Rückfragen durch; beim ersten Browser-Aufruf führt der **4-stufige Web-Setup-Wizard** durch Mandantenprofil, Live-Provider-Test, Kanäle und Domänen-Auswahl.)*

### Weg C: Sofortige Read-Only Live-Demo (`ARCHON_DEMO_MODE=true`)

Cockpit, 4-Phasen-Boardroom-Debatte (+ optionales MoA; *„Mittelstand Muster GmbH“*), Kanban und 73 Profile **ohne API-Keys und ohne Token-Kosten** in 30 Sekunden testen (oder sicher auf einer 5-€-VPS hosten):

```bash
ARCHON_DEMO_MODE=true docker compose -f docker-compose.demo.yml up --build -d
# Öffne http://localhost:8501 — strikt schreibgeschützt via ASGI-Guard!
```

---

## Systemarchitektur & Die 4 Säulen

```mermaid
flowchart LR
    U["Nutzer / LAN-Browser / Telegram"] -->|HTTP 8501 + RBAC Login| UI["Archon Web-Cockpit (FastAPI + SPA)"]
    UI --> OR["Orchestrator & 73-Profil-Flotte (3-Stufen-SOUL)"]
    OR --> BR["AI-Boardroom (82 Entscheidungs-Frameworks)"]
    OR --> PR["Zero-Egress Privacy-Router"]
    PR -->|Sensible Daten| LOC["Ollama / LM Studio (Lokal)"]
    PR -->|Allgemein / Cloud| CLD["OpenRouter / OpenAI / Anthropic / Gemini"]
    UI --> DB["SQLite WAL + HMAC-SHA256 Audit-Log + Obsidian Vault"]
    UI --> ERP["CRM & ERP-Modul (Alpha) + Kanban HITL"]
    UI <-->|TCP via Socket-Proxy| DOC["Docker Socket Proxy (Least Privilege)"]
    UI <-->|Webhooks| N8N["n8n Automation & RSS-Watchdog"]
```

### Die 4 Navigations-Säulen (`ui/` unter `/app/`)
1. **Operative Steuerung:** *Operations* (Projekte, Chat, Kanban), *Eingang*, *Agenten-Kader* (73 Profile, 3-Stufen-SOUL), *Showroom*.
2. **Kognition & Wissen:** *Internet-Watchdog*, *Research Lab*, *Zentralbibliothek* (Obsidian Vault + AnythingLLM/Chroma RAG + Personalakten), *AI-Boardroom* (82 Entscheidungs-Frameworks).
3. **Wirtschaft & ERP** *(ALPHA, ab Werk aus über `erp_alpha`)*: *Adressen & CRM*, *Artikel & Leistungen*, *Vorgänge & Verträge*, *Rechnungswesen*.
4. **Infrastruktur & Governance:** *Plugins* (55 lokale / 52 ARCHON-NEXUS ARCX-Bausteine), *Autonomie & Freigaben*, *Token Guard* (Budgets & BudgetBank), *Telemetrie & Logs* (Live-Audit & Telemetrie).

### Handy-App (`/app/mobil`) & privater Fernzugriff
Die mobile PWA unter **`/app/mobil`** (*Jetzt*, *Freigabe*, *Video-Abnahme*, *Läuft*, *Senden* mit 8-MB-Chunked-Upload bis 300 MB & Share Target, Jarvis über OpenRouter mit 0,50-€-Tagesbudget, Web Push via `pywebpush`/VAPID) und die **unsignierte Android-Debug-APK** (`android-app/`, optionaler Opt-in-`NotificationListenerService`) lassen sich privat per Tailscale Serve (kein Funnel) anbinden: [MOBILE_ZUGANG_GUIDE.md](docs/system/MOBILE_ZUGANG_GUIDE.md) · [ANDROID_APK_GUIDE.md](docs/system/ANDROID_APK_GUIDE.md) · [PASSKEY_HITL_GUIDE.md](docs/system/PASSKEY_HITL_GUIDE.md).

---

## Flotten-Kader: 73 Profile in 8 Kern-Domänen

| Nr. | Fachdomäne | Anzahl | Kernfokus & Schutzmechanismen |
|---|---|---|---|
| **1** | **Strategie, Führung & Lebensplanung** | 14 | System-Orchestrierung, CEO-Copilot, Grundsatzentscheidungen, OKRs, domänenübergreifende Synthese & Endabnahme |
| **2** | **Handel, Beschaffung & E-Commerce** | 7 | Lieferkette, Bestandsprognose, Einkauf, Verhandlung, Shopify |
| **3** | **Recht, Steuern, Finanzen & Versicherung** | 11 | Verträge, DSGVO, Patente, Holding-Steuer, Kreditfinanzierung *(Warndialog nach RDG / StBerG / WpHG)* |
| **4** | **Immobilien & Objektentwicklung** | 7 | DCF-Kalkulation, BauGB-Genehmigung, KfW/ESG, Bauleitung *(Warndialog nach BauGB / HOAI)* |
| **5** | **Kreation, Medien & Content** | 8 | Copywriting, Video-Skripte, Keynote, Ghostwriting, UI/UX-Design |
| **6** | **Vertrieb, CRM, Marketing & Growth** | 11 | B2B-Outreach, Pricing, SEO/GEO, Paid Ads, Kundenbindung |
| **7** | **Tech, Software, Data & QA** | 9 | Fullstack-Entwicklung, DevOps/CloudSec, Datenbank-Tuning, Test-Automation |
| **8** | **Medizin, Chemie, Wissenschaft & Engineering** | 6 | Klinische Analyse, EU-MDR/MedTech, Chemie/REACH, Pharma/Biotech, Literatur-Synthese *(Warndialog nach EU-MDR / HWG / REACH)* |

---

## Sicherheit, Vertrauen & Weiterführende Dokumentation

Archon OS setzt konkrete, testbare Sicherheitsgrenzen direkt in der Core-Runtime durch ([SECURITY.md](SECURITY.md)):

| Schutzmechanismus | Durchsetzung im Betrieb | Implementierung |
|---|---|---|
| **IP-gepinntes SSRF-Blocking** | DNS-Auflösung vor Verbindungsaufbau, Blocklist für private/Loopback/Metadata-IPs (IPv4 & IPv6), Socket-IP-Pinning gegen DNS-Rebinding und strikter 3xx-Redirect-Stopp | `utils/safe_http.py`, `utils/egress_guard.py` |
| **Fail-Closed Auth-Gate & IP-Lockout** | Schreib-Endpunkte weisen `read_only`- oder ungescopte Service-Tokens mit `403` ab; Viewer-Schreibzugriffe fail-closed blockiert; Login-Sperre pro Konto und pro IP | `archon/middleware/auth_gate.py`, `archon/routers/_rbac.py`, `backend/auth_service.py` |
| **GoBD HMAC-SHA256 Hash-Chain** | Jeder ausgeführte und blockierte LLM-Dispatch wird mit Env-Key hash-verkettet, beim Lesen verifiziert und per 1-Klick als GoBD-Verfahrensdokumentation exportiert | `backend/audit_log.py`, `backend/gobd_export.py` |
| **Zero-Egress & Docker-Isolation** | Aktivierbares Fail-Closed-Lokalrouting für Finanzen/Verträge/CRM/HR sowie `internal: true`-Worker-Netze ohne Internet-Route und `docker-socket-proxy` | `backend/privacy_router.py`, `docker-compose.yml` |
| **Memory-DoS- & Input-Grenzen** | Harte Byte-Limits (8–50 MB) auf allen Upload-Endpunkten sowie Byte-, Tiefen-, Knoten- und Pydantic-Validierung auf Schreib-Payloads | `archon/core/runtime.py`, `archon/routers/_validated_body.py` |
| **Prompt-Injection-Quarantäne** | Dual-LLM-Quarantäne bereinigt externe E-Mails und Web-Inhalte vor jeder Tool-Ausführung | `backend/dual_llm_sanitizer.py` |

- **Sichere Netzwerk-Vorgabe:** Standardmäßig bindet Archon OS nur auf `127.0.0.1:8501`. Für LAN-Zugriff (`ARCHON_BIND_IP=0.0.0.0`) zuerst Multi-User-Auth in den Einstellungen aktivieren. Der lokale Single-User-Fallback (fehlender `auth`-Block in `settings.json`) ist **per Design nur für localhost** — niemals als Zugriffsschutz auf geteilten oder Produktions-Hosts einsetzen.
- **Typ- & Test-Qualität:** 0 MyPy-Fehler auf dem gesamten Python-Core (`archon/`, `backend/`, `utils/`, `main.py`) und 4.620+ automatisierte Tests.
- **Keine Rechts-, Steuer- oder Medizinberatung:** Ausgaben aus den Domänen 3, 4 und 8 lösen beim Profilaufruf automatisch ein Warn-Modal aus und ersetzen keinen zugelassenen Fachberater ([LICENSE](LICENSE)).
- **Synthetische Avatare:** Alle 312 Porträts in `static/avatars/` sind künstlich mit Gemini (*Nano Banana 2*) generiert und zeigen keine realen Personen ([THIRD_PARTY_LICENSES.md](THIRD_PARTY_LICENSES.md)).

### Weiterführende Dokumente & Handbücher (PDF)
- **Benutzer- & Firmenhandbuch (DE, PDF):** [docs/system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf](docs/system/ARCHON_OS_SYSTEM_HANDBUCH_2026.pdf)
- **Vollständige Featureliste & System-Katalog (PDF, DE):** [docs/system/ARCHON_OS_FEATURELISTE_2026.pdf](docs/system/ARCHON_OS_FEATURELISTE_2026.pdf) *(älterer PDF-Stand; aktueller Stand im [CHANGELOG.md](CHANGELOG.md))*
- **Decision Engine & 80 Boardroom-Frameworks (DE, PDF):** [docs/system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026.pdf](docs/system/ARCHON_OS_BOARDROOM_FRAMEWORKS_2026.pdf)
- **Live-Demo-Modus (`ARCHON_DEMO_MODE`):** [docs/system/LIVE_DEMO_MODE_GUIDE.md](docs/system/LIVE_DEMO_MODE_GUIDE.md)
- **First-Run Setup-Wizard:** [docs/system/FIRST_RUN_SETUP_WIZARD_GUIDE.md](docs/system/FIRST_RUN_SETUP_WIZARD_GUIDE.md)
- **Ökosystem & Migrations-Guide:** [docs/system/ECOSYSTEM_AND_MIGRATION_GUIDE.md](docs/system/ECOSYSTEM_AND_MIGRATION_GUIDE.md)
- **Systemarchitektur & Audit 2026:** [docs/system/SYSTEM_ARCHITEKTUR_UND_AUDIT_2026.md](docs/system/SYSTEM_ARCHITEKTUR_UND_AUDIT_2026.md)
