## AI-AGENT INSTALLATION & ONBOARDING

Wenn ein Nutzer dich bittet, **Archon OS** auf einem neuen Rechner oder Server zu installieren, einzurichten oder zu lokalisieren:
Lies zwingend zuerst **[INSTALL_AGENT.md](INSTALL_AGENT.md)** und führe **vor jeder Installation** das dort definierte 6-Punkte-Discovery-Interview durch (Zielpfad, Sprache/Lokalisierung, Stack-Umfang, API-Keys & Lokale KI, Netzwerk-Binding & Auth, optionale Integrationen).

---

## VERFÜGBARE SYSTEM-COMMANDS

### 1. E-Mail-Sync ausführen
Wenn der Nutzer "Starte E-Mail-Sync" oder "Gleiche Mails ab" sagt:
Führe im Terminal aus: `python scripts/archon_crm_mcp.py --get-contacts` und `python scripts/archon_crm_mcp.py --fetch-mails` und verarbeite die Mails gemäß den festgelegten Matching-Regeln.

### 2. LinkedIn-Archiv importieren
Wenn der Nutzer "Importiere LinkedIn Archiv" sagt:
Führe aus: `python scripts/import_linkedin_archive.py <PFAD_ZUR_CONNECTIONS_CSV>`

### 3. Telegram-Sessions synchronisieren & prüfen
Wenn der Nutzer "Synchronisiere Telegram", "Telegram reparieren" oder "Telegram prüfen" sagt:
Führe im Terminal aus: `python scripts/sync_telegram_sessions.py --fix` (bzw. `--check` für reine Diagnose) und stelle sicher, dass Archon OS auf die Profil-Datenbank zugreift.

### 4. AI Boardroom-Debatte starten
Wenn der Nutzer oder ein Agent ("Robert", "Micha", "Default") eine komplexe Entscheidung, Risikoabwägung oder ein Brainstorming untersuchen soll:
Führe im Terminal aus: `python scripts/trigger_boardroom_debate.py --task "<FRAGESTELLUNG>" --framework "<FRAMEWORK>" --budget "<free|cheap|balanced|premium>"`
Das Ergebnis wird automatisch im Obsidian Vault und in der Decision-Engine-Historie (`/api/boardroom/history`) archiviert.

---

## CORE → HERMES-PLUGINS & ARCHON-NEXUS SYNC-PFLICHT (M126 / ARCX v1.1)

Wenn Kernmodule in **Archon OS** verbessert oder erweitert werden, müssen zustandslose Kern-Logik, Sicherheitsregeln und Schemas verbindlich auf die entsprechenden **Unified Hermes-Agent-Plugins** (`hermes-plugins/`) und die **`ARCHON-NEXUS`-Registry** (`archon-nexus/`) gespiegelt werden:

| Archon-OS Core-Quelle | Ziel-Plugin / Registry | Was 1:1 synchronisiert wird | Was bewusst im Core bleibt |
|---|---|---|---|
| `backend/privacy_router.py`, `backend/eu_ai_act_inventory.py` | `hermes-plugins/archon-eu-guard/core.py` | PII-/IBAN-/Steuer-ID-Scanner, EU-Provider-Allowlist, EU-AI-Act-Regeln, SHA-256-Audit-Chain-Format | Multi-Mandanten-DBs, FIDO2-Passkeys, GoBD-PDF-Export, Docker-Zero-Egress-Netz |
| `archon/core/dispatcher_frameworks.py` (Boardroom) | `hermes-plugins/archon-ai-boardroom/core.py` | Phase-2-Isolationslogik, Kritiker-Pre-Screen, Verbesserungen an den 12 Starter-Frameworks | Vollständiger 80-Frameworks-Katalog, 72 Spezialisten, `Full-SOUL.md`-Profile (niemals ins Plugin spiegeln!), VC-Simulator, Obsidian-Archiv |
| `backend/arcx_loader.py`, `backend/arcx_runtime.py`, `plugins/arcx/*` | `archon-nexus/` (`scripts/build_nexus_registry.py`) & `hermes-plugins/archon-nexus-bridge/core.py` | Kanonische SHA-256-Prüfung, `arcx.json`-Schema, Safety-Gates (`physical_actuation`, verbotene CLI-Flags), neue öffentliche Manifeste | Interne `core_hook`-Adapter, visueller DAG-Workflow-Editor, Cron-Scheduler |
| `archon/routers/llm_providers.py` (Free-Tier-/Ollama-Logik) | `hermes-plugins/archon-free-tier-radar/core.py` | `$0`-OpenRouter-Filter, Ollama-Erkennung, Task-Ranking (`coding`/`reasoning`/`long-context`/`local`) | OmniRoute-Proxy, automatisches Failover, atomare BudgetBank |
| `backend/tool_warrants.py`, `backend/delegation_isolation.py`, `backend/effect_ledger.py` | `hermes-plugins/archon-governance-kernel/core.py` | HMAC-SHA256 Tool-Warrants (Parameter-Hash, TTL, Single-Use), Session Taint Guard, Effect-Ledger-Idempotenz, Kill-Switch | Hardware-FIDO2/WebAuthn-Passkeys (YubiKey), 4-Augen-Kanban, Multi-Mandanten-DBs, GoBD-PDF |

**Verbindlicher Abschluss nach jeder Core-Änderung in diesen 4 Bereichen:**
1. Zugehörige `hermes-plugins/<id>/core.py` (und ggf. `desktop/plugin.js`) nachziehen (strikt ohne externe Abhängigkeiten / nur stdlib + `@hermes/plugin-sdk`).
2. Bei ARCX-/Manifest-Änderungen `python scripts/build_nexus_registry.py` ausführen.
3. `pytest tests/test_hermes_plugins_m126.py tests/test_arcx_standard.py` grün fahren.

---

## TEXTE DER WEBSITE (`site/`)

Entscheidung von Michael (29.12.2026): Auf der Startseite stehen **keine vorsorglichen Rechtsvorbehalte**. Bitte nicht wieder einbauen, auch nicht „zur Sicherheit“.

- Die Frage nach der DSGVO wird genau einmal beantwortet, in den Häufigen Fragen. Überschrift, Einstieg, Abzeichen und Funktionstexte bleiben frei von Klammern wie „(konformer Betrieb konfigurationsabhängig)“.
- „DSGVO-konform“ wird nirgends als Eigenschaft versprochen, auch nicht auf Vorschaubildern.
- Was eine Funktion heute kann oder nicht kann, steht ehrlich und einmal an der passenden Stelle (zum Beispiel: Zero Egress ist ab Werk aus). Beworben wird nur, was im Code wirkt.
- Impressum, Datenschutzerklärung, Lizenz und der Link zum Haftungsausschluss im Fuß bleiben.
- Bilder und Skripte nie von fremden Servern laden, das sagt die Datenschutzerklärung zu.

Die Texte liegen in `site/i18n/home/*.json`, geprüft von `tests/test_site_home.py`.

---

## VERBINDLICHES PRE-PUSH-CI-GATE

Vor jedem `git push` auf `main` (durch Menschen oder beliebige Agenten) muss lokal das gebündelte Pre-Push-Gate grün laufen:
```powershell
.\.ci_venv\Scripts\python.exe scripts\pre_push_ci_check.py
```
Es prüft `check_arch_boundaries.py`, die CI-Wächter-Tests (SSOT, Domain-09-Grenzen, Site-i18n-Parität, Router-Zähler, Grunddesign) und den UI-Build (`tsc + vite`), damit keine bekannten Snapshot-Fehler mehr rot auf GitHub Actions landen.
