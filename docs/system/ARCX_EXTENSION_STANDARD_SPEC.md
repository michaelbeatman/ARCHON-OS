# Archon Extension Standard (`ARCX v1.1`) & ARCHON-NEXUS — Technische Spezifikation

**Status:** Produktiv umgesetzt (M123 / ARCX v1.1 + ARCHON-NEXUS) · **Datum:** 21.12.2026  
**Code-SSOT:** `backend/arcx_loader.py`, `backend/arcx_runtime.py`, `archon/routers/arcx.py`, `ui/src/views/plugins/PluginsView.tsx`, `plugins/arcx/*/{arcx,aex}.json`, `archon-nexus/registry.json`

> **Namens-Hinweis:** Der offizielle Standardname lautet **`ARCX`** (**Archon Extension**, Manifest `arcx.json`, Katalog **`ARCHON-NEXUS`**). Bestehende `aex.json`-Dateien und `/api/aex/*`-Endpunkte bleiben 100 % abwärtskompatibel.

---

## 1. Kernprinzip: Ein einheitlicher Standard für jede Erweiterung

Der **Archon Extension Standard (ARCX v1.1)** vereint alle Erweiterungsformen von Archon OS — von internen Kernel-Hooks über lokale CLI-Tools, ERP-REST/JSON-RPC-APIs, MCP-Server und `wasmtime`-Module bis hin zu föderierten A2A-Agenten, MQTT-IoT-Geräten und ROS-2-Robotern — unter **einem** deklarativen Manifest (`plugins/arcx/<id>/arcx.json` bzw. `aex.json`), **einem** Sicherheitsmodell und **einer** 3-Spalten-Oberfläche (`Erweiterungen & ARCX v1.1 Studio`).

Jede Extension besteht aus einem Verzeichnis unter `plugins/arcx/<id>/`:
- `aex.json` — strikt gegen das Pydantic-Schema (`AexManifest`) validiertes Manifest
- `README.md` — Dokumentation, die direkt in der rechten Spalte des Extension Studios gerendert wird (optional live per 1-Klick von GitHub abrufbar)

---

## 2. Alle 9 produktiven ARCX-v1.1-Adapter (0 Fremd-Bloat)

| `adapter.type` | Protokoll / Ausführung | Typische Einsatzgebiete | Zero-Dependency / Sandbox |
|---|---|---|---|
| **`cli`** | Lokale Binaries & CLI-Agenten (`shell=False`, Argv-Templates, OmniRoute-Proxy) | `ffmpeg`, `opencode`, `kinocut`, `scrapling`, `graphify`, `remotion` | Prozess-Isolation, kein Auto-Confirm (`-y`/`--force` geblockt) |
| **`http`** | `rest`, `jsonrpc`, `graphql`, `openapi`, `webhook` + Auth (`bearer`, `api_key`, `basic`, `oauth2`, `mtls`) | **ERP-Konnektoren** (`erp-odoo`, `erp-lexoffice`, `erp-sevdesk`), `timesfm` (lokale Programme wie `comfyui` laufen über `python_module`, `backend/arcx_local/`) | SSRF-Schutz (`safe_http.py`), Zero-Egress-Guard, `.env`-Credentials |
| **`mcp`** | Model Context Protocol via `backend/tool_runtime.py` | Externe MCP-Tool-Server | PolicyEngine & Warrant-Gate |
| **`python_module`** | Verifizierte Python-Adapter (`backend.*` / `plugins.*` mit `run_aex()`) | `erp-datev-zugferd` & interne Workflow-Bausteine | Namespace-Whitelist |
| **`wasm`** | Echte M115 `wasmtime`-Sandbox (`backend/wasm_sandbox.py`) | Plattformunabhängige Drittanbieter-Plugins | Fuel- & RAM-Limit, 0 WASI-FS/Netz |
| **`core_hook`** | In-Process-Bridge auf `backend/plugin_manager.py` (`WIRED_HOOKS`) | `cost-guard`, `security-audit-hook`, `system-metrics` | **Nur `builtin: true` + `host_verified`** (GitHub-Import fail-closed geblockt) |
| **`a2a`** | Agent-to-Agent Protocol (`/.well-known/agent-card.json` + `/api/a2a/tasks`, M120) | Föderierte Archon-Instanzen, Partner-Agenten | `on_behalf_of`-Weitergabe, HITL-Gate |
| **`mqtt`** | Reines Stdlib-Asyncio MQTT v3.1.1 (`CONNECT`/`PUBLISH`/`DISCONNECT`) | Home Assistant, ESP32-Sensoren, Industrie 4.0 | 0 externe Pakete, Zero-Egress-Guard |
| **`ros2`** | ROS 2 `rosbridge_suite` JSON-over-WebSocket (`publish`, `call_service`, `send_action_goal`) | Roboterarme, AMRs, Drohnen, 3D-Drucker/CNC | **Supervisory Control Only** + zwingendes `physical_actuation`-Gate |

---

## 2a. Agenten-Programme als Baustein (Harness)

Ein Agenten-Programm wie OpenCode läuft über `adapter.type: "cli"` mit eigenem Protokoll. Der gemeinsame Rahmen (`backend/arcx_harness.py`) übernimmt für jedes Programm dasselbe:

| Schritt | Umsetzung |
|---|---|
| Freigabe | `safety.require_hitl: true`. Der Workflow-Runner hält vor dem Start am vorhandenen Haltepunkt (`workflow_hitl_gate`), der Text nennt die echten Eingaben. Baustein-Parameter können keine Freigabe erteilen. |
| Arbeitskopie | Das Programm sieht nur eine Kopie des Ordners, ohne Geheimnisse, `.git`, Verknüpfungen und eigene Agenten-Konfigurationen. |
| Budget | Reservierung in der `BudgetBank`, Abbruch beim Erreichen von `max_cost_eur` oder `max_tokens`, danach Buchung des Verbrauchs, auch bei Fehlern. |
| Umgebung | Nur wenige Systemvariablen. Archons Schlüssel kommen nicht mit. Das gilt für alle `cli`-Bausteine; weitere Schlüssel müssen unter `credentials` stehen. |
| Ergebnis | `content`, `patch` und `patch_path`. Das Original bleibt unverändert. |
| Übernehmen | `backend/arcx_harness_apply.py`: Vorschau und Übernahme aus dem Ergebnisordner, alles oder nichts, mit Sicherung. Geänderte Originale blockieren. |
| Chat | `backend/arcx_chat_runs.py`: Ein `arcx_run`-Block in der Antwort wird ein Workflow-Lauf mit einem Schritt. Die Freigabe bleibt dieselbe. |

**Neues Programm anschließen:**
1. Treiber von `HarnessDriver` ableiten: Startbefehl, Umgebung und Auswertung einer Ausgabezeile. Vorbild mit Archons Modell-Zugang: `backend/arcx_harness_opencode.py`. Vorbild mit eigener Anmeldung (`own_account`): `backend/arcx_harness_claude.py`. Dort hält das Programm die Kostengrenze selbst ein, und ein Abo wird mit 0 € gebucht. Nennt ein Programm keinen Preis, rechnet der Treiber ihn aus der Preisliste des Anbieters aus (`backend/arcx_harness_codex.py`).
2. Protokollnamen in `AdapterProtocol` (`backend/arcx_loader.py`) und Treiber in `_HARNESS_DRIVERS` (`backend/arcx_runtime.py`) eintragen.
3. Manifest unter `plugins/arcx/<id>/arcx.json` anlegen und `python scripts/build_nexus_registry.py` ausführen.

**Bezahlte Dienste ohne eigenes Programm** laufen als `python_module`. Nennt `run_aex` die Argumente `node` und `credentials`, bekommt es den Schritt und die Zugangsdaten aus dem Manifest. Damit bucht es über `paid_call`. Vorbild: `backend/arcx_higgsfield.py`.

**Connector zu fremder Software anschließen:** Datei in `backend/arcx_connectors/` mit Adresse, Anmeldung und je einer Funktion pro Aktion. Vorbild: `odoo.py`. Der Rahmen in `__init__.py` prüft Freigabe, Datenschutz-Modus und Eingaben, wiederholt nur Lesezugriffe und legt Listen und Dateien ab. Reine Leseaktionen stehen im Manifest unter `safety.read_actions` und laufen ohne Freigabe.

Im Workflow markiert die Firewall alle Texte eines Bausteins als fremd. Unverändert bleiben nur `status`, `error_code`, `record_id` und Felder mit der Endung `_path`, wenn die Datei im Ergebnisordner des Laufs liegt.

Pfad-Eingaben müssen einen Namen aus `PATH_ARG_KEYS` (`backend/tool_warrants.py`) tragen, zum Beispiel `workspace_dir`. Sonst lehnt die Pfadsperre den Baustein ab.

---

## 2b. Updates der schlanken Bausteine

- **Quelle je Baustein:** `backend/arcx_local/slim_sources.json` nennt Herkunft (PyPI, npm, Docker Hub, OfficeCLI oder Git), das GitHub-Projekt für die Versionshinweise und den Probestart. Ein neuer schlanker Baustein braucht dort einen Eintrag, das prüft `tests/test_arcx_slim_updates.py`.
- **Geladene Programme** (`slim_updates.py`): Die neue Version landet in `data/tools/.neu`, ihre Dateien werden gegen die Prüfsumme der Quelle geprüft, dann folgt der Probestart. Erst danach tauscht sie mit der alten den Platz, die alte liegt in `data/tools/.alt`. Die Prüfsumme zeigt, dass die Datei die der Quelle ist. Sie ersetzt keine Prüfung durch Archon.
- **Programme im Docker-Image:** Der Host-Updater nimmt auf `/rebuild-tools` nur bekannte Bausteine und volle Commit-Kennungen an, schreibt `ARCHON_SLIM_<NAME>_REF` in die `.env` und baut ohne `git pull`. Schlägt der Bau fehl, kommt die vorherige `.env` zurück und der laufende Container bleibt unberührt.
- **Vorrang:** Bringt ein Archon-Update eine neuere Version mit als die selbst geholte, gilt die von Archon.

## 3. Einheitliches Sicherheits- & Zugangsdaten-Modell

### 3.1 `safety`-Block (inkl. Robotik- & ERP-Schutz)
Jede ARCX-Erweiterung deklariert ihr Wirkungsprofil im Manifest. Das Pydantic-Schema erzwingt dabei harte Untergrenzen (fail-closed):

```json
"safety": {
  "side_effects": "read_only | write_reversible | write_irreversible | physical_actuation",
  "require_hitl": false,
  "require_passkey": false,
  "dry_run_supported": true,
  "simulate_first": false
}
```

- **`write_irreversible`:** Erzwingt automatisch `require_hitl: true`.
- **`physical_actuation` (Robotik / Aktoren):** Erzwingt automatisch `require_hitl: true`, `require_passkey: true` (FIDO2 Hardware-Key M66), `simulate_first: true` (Digital-Twin-/Dry-Run-Pflicht) und `dry_run_supported: true`. Harte Echtzeit-E-Stops und Kollisionsschutz verbleiben strikt auf dem lokalen Roboter-Controller (ISO 10218).

### 3.2 Sichere Zugangsdaten (`credentials` → `.env`, 0600)
API-Keys, Tokens und Passwörter stehen **niemals** in `aex.json`. Das Manifest deklariert nur die benötigten Env-Namen:

```json
"credentials": [
  {
    "env_key": "LEXOFFICE_API_KEY",
    "label": "Lexoffice Bearer API-Key",
    "required": true,
    "description": "API-Key aus dem Lexoffice Entwicklerportal"
  }
]
```

- `GET /api/aex` liefert ausschließlich den Boolean-Status (`configured: true | false`), niemals Klartextwerte.
- `POST /api/aex/{id}/credentials` akzeptiert nur im Manifest deklarierte Keys und speichert sie geschützt in `.env` (`chmod 0600`).

### 3.3 Optionale UI-Surfaces (`expose_as: ["ui_surface"]` — striktes Opt-In)
Große Integrationen (z. B. **n8n**, **Obsidian / Zentralbibliothek**, **ComfyUI**, **Odoo** oder lokale Dashboards) können optional eine eigene Ansicht als Menüpunkt in der linken Seitenleiste (`slot: "sidebar"`) oder als Tab in Operations (`slot: "operations_tab"`) deklarieren:

```json
"expose_as": ["workflow_node", "agent_tool", "ui_surface"],
"ui": {
  "icon": "🖼️",
  "surface": {
    "enabled": false,
    "slot": "sidebar",
    "embed_mode": "iframe_sandbox",
    "label": "ComfyUI Studio",
    "iframe_url": "http://127.0.0.1:8188"
  }
}
```

- **Strenges Opt-In:** Externe Extensions aus `ARCHON-NEXUS` werden standardmäßig mit `surface.enabled: false` ausgeliefert; Nutzer entscheiden beim Installieren per Checkbox oder jederzeit in den Plugin-Settings, ob ein Menüpunkt erscheint.
- **Zero-Trust-Isolation:** Externe Extensions laufen ausschließlich im Modus `iframe_sandbox` (`sandbox="allow-scripts allow-forms allow-downloads allow-popups"`, `referrerPolicy="no-referrer"`, kein fremdes JS im Archon-DOM) und respektieren die `network`-Policy (`none` blockiert externe Frames). Nur `builtin`-Core-Module (z. B. `n8n-webhook`, `core-obsidian-vault`) dürfen `native_route` verwenden.
- **API:** `GET /api/arcx/surfaces` (Alias `/api/aex/surfaces`).

---

## 4. Eigenes Projekt in 2 Minuten mit Archon OS verbinden (Quickstart)

### Weg A — Über das UI (GitHub Inspect → Approve)
1. Öffne **Plugins / Erweiterungen** → klicke oben rechts auf **+ Neu / GitHub Import**.
2. Füge eine GitHub-URL (`https://github.com/<owner>/<repo>`) ein und klicke **Inspect** (rein lesend, 0 Code-Ausführung).
3. Prüfe Lizenz-Ampel und generiertes `aex.json` → klicke **Approve & Installieren**.
4. Konfiguriere API-Keys (falls nötig) in der mittleren Spalte und teste per **Dry-Run Test**.

### Weg B — Eigenes Manifest anlegen (`plugins/arcx/mein-tool/aex.json`)
```json
{
  "aex_version": "1.1",
  "id": "mein-api-tool",
  "name": "Mein Firmen-API-Adapter",
  "version": "1.0.0",
  "description": "Verbindet unser internes CRM/ERP mit Archon-Workflows.",
  "category": "erp",
  "license": "MIT",
  "enabled": true,
  "trust_tier": "sandboxed",
  "expose_as": ["workflow_node", "agent_tool"],
  "adapter": {
    "type": "http",
    "protocol": "rest",
    "auth_type": "bearer",
    "endpoint": "https://api.example.com/v1/action",
    "timeout_sec": 60,
    "network": "allowlist"
  },
  "safety": {
    "side_effects": "write_reversible",
    "require_hitl": true,
    "dry_run_supported": true
  },
  "credentials": [
    { "env_key": "MEIN_API_TOKEN", "label": "API Token", "required": true }
  ],
  "inputs": {
    "payload": { "type": "json", "required": true, "description": "Anfrage-Nutzdaten" }
  },
  "outputs": {
    "result": { "type": "json", "filename": "result.json" }
  },
  "ui": {
    "icon": "🔌",
    "banner_color": "#0284c7",
    "tags": ["api", "custom"]
  }
}
```
Ergänze optional eine `plugins/arcx/mein-tool/README.md` — sie erscheint automatisch rechts im 3-Spalten-Plugin-Studio.

---

## 5. Mitgelieferter Starter-Katalog (55 lokal / 52 in ARCHON-NEXUS)

Drei interne `core_hook`-Bausteine (`cost-guard`, `security-audit-hook`, `system-metrics`) verbleiben bewusst nur lokal und sind nicht in der öffentlichen Registry `ARCHON-NEXUS` enthalten.

- **Sicherheit, Core & Governance (`core_hook`, `core`, `governance`):** `cost-guard`, `security-audit-hook`, `system-metrics`, `core-obsidian-vault`, `ceo-cadre-governance`
- **Konnektivität & ERP (`erp`):** `erp-odoo`, `erp-lexoffice`, `erp-sevdesk`, `erp-datev-zugferd`, `erp-jtl`, `erp-weclapp`, `commerce-shopify`, `calendar-publish`, `linkedin-publish`
- **Media & Audio (`media`):** `ffmpeg-transcode`, `kinocut`, `comfyui`, `omnivoice`, `handy-stt`, `meeting-transcribe`, `yue2-music`, `remotion-render`, `tts`, `suno`, `image-gen`, `fish-audio`, `hyperframes`, `short-video`, `browser-use`, `docling`, `unlimited-ocr`, `website-search`, `x-search`
- **Kreativ-Dienste (`media`, `backend/arcx_media/`):** `elevenlabs`, `google-media`, `runway`, `fal`, `higgsfield`, `figma`, `pexels`, dazu lokal `ace-step`
- **Wissen, OCR & Research (`knowledge`, `research`, `finance`):** `okria-ocr`, `scrapling-fetch`, `paper-orchestra`, `timesfm-forecast`, `api-finder`, `feed-reader`
- **Coding & Automation (`coding`, `automation`):** `opencode-agent`, `claude-code`, `codex`, `graphify-index`, `n8n-webhook`, `a2a-peer-agent`
- **Robotik & IoT (`robotics`, `iot`):** `ros2-robot-bridge`, `mqtt-iot-bridge`
