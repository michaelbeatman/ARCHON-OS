# HANDOFF — Stand 05.12.2026, Abend (für nächsten Agent / Gemini)

## Projekt & Umgebung
- Repo: `C:\.Antigravity-projekte\AgenticOS-2026`, Container `ARCHON-OS`, `http://localhost:8501`
- React-UI: `ui/src` → `npm run build` in `ui/` → wird live serviert (kein Docker-Rebuild nötig)
- Session-Cookie nur zur Laufzeit aus `scripts/parity/session.json`
- Commits heute: `e8c26df5` (React-App komplett, 333 Dateien) + `7b1ad546` (Chat-Streaming-Frontend + Route-Fix)

## Chat-Kette: Status aller Blocker
Die Chat-Sende-Kette (`POST /api/chat/stream`) hatte 6 Glieder — 5 gelöst:

| # | Blocker | Status |
|---|---|---|
| 1 | Dekorator `@router.post("/api/chat/stream")` hing an Helferfunktion statt Handler | ✅ GEFIXT (chat.py) |
| 2 | Prompt-Registry leer (Version 0) — Baseline-Import scheiterte an Read-only souls/ | ✅ GEFIXT: host-seitig `python3 scripts/build_souls_ssot.py` (504 Artefakte) + Version 1 manuell in Container-DB `/app/data/agentic_memory.db` (agent 'default', is_active=1) |
| 3 | EgressGuard blockt `omniroute:20128` — **echter Bug**: `sanitize_llm_endpoint` (audit_crypto.py) liefert Host MIT Port, `getaddrinfo('omniroute:20128')` scheitert immer | ✅ GEFIXT (llm_egress_guard.py ~Z.760: Port abtrennen) |
| 4 | `TASK_BUDGET_NOT_REGISTERED`: Chat nutzte session_id als task_id → nie Allokationszeile | ✅ GEFIXT: chat.py `task_id=mission_task_id or None` + Allokationszeile `agent-router:default` (300k Tokens / 10 €) in task_budget_allocations |
| 5 | Token-Guard „$inf von $2.00" (defekte Kostenrechnung) blockt alles | ✅ UMGANGEN: `ARCHON_BUDGET_OVERRIDE=true` in docker-compose.yml environment; Herzschlag-URL in `.env` von totem `alertmanager:9093` auf `http://localhost:8501/app` umgestellt (Alertmanager bewusst ausgemustert — Alarmweg ist Telegram) |
| 6 | Sanitizer braucht „lokales On-Premise-Modell" (Ollama llama3.2) | ⚠️ **OFFEN** — Ollama NICHT installiert/gelaufen, kein Ressourcen-Budget dafür (Nutzer-Veto) |

## Blocker 6 — nächste Schritte (genau so vorgehen)
- Nutzer-Entscheid: Sanitizer-Prüfung über **OmniRoute, Modell `auto/free`** (NICHT auto/best).
- Die Live-Konfiguration kommt NICHT aus `settings.json` allein — **„Strengthening-Only-Merge"** aus 4 Quellen (`backend/privacy_router.py:get_privacy_config`): Defaults, settings.json, **`data/privacy_routing.json`** (im Docker-Volume `/app/data`!), Env. Strengste Quelle gewinnt.
- Bereits gesetzt: `settings.json` + `data/privacy_routing.json` (per docker exec) → `zero_egress_strict=false`, `hard_block_on_local_offline=false`, `local_llm_url=http://omniroute:20128/v1`, `local_llm_model=auto/free`.
- Trotzdem noch `blocked` → als ERSTES prüfen: `docker exec ARCHON-OS python3 -c "from backend.privacy_router import get_privacy_config; print(get_privacy_config())"` — ob der Container die Werte nach Neustart behält oder beim Startup zurückschreibt. Dann Log lesen (`docker logs ARCHON-OS --since 3m | grep -B6 "Dual-LLM-Sanitizer"`) — jeder Befund steht dort mit Grund.
- Verdacht: eine weitere Merge-Quelle (Env `PRIVACY_ZERO_EGRESS` o. ä.) oder die App schreibt privacy_routing.json beim Start zurück.
- Bekanntes Randproblem: der Ping auf die lokale LLM-URL hat **0,5 s Timeout** (`_probe_local_models(models_url, 0.5)`) — bei Kaltstart zu knapp, Ergebnis wird 10 s gecacht.

## Buttons im ChatCore (React) — Stand
**Verdrahtet & gebaut (Build `index-2l5cIs_w.js`):** Senden (SSE), Verlauf (`GET /api/chat/sessions/{id}/messages`), Neue Session, Profil-Pulldown, Sessions-Pulldown, Kontext komprimieren, Reasoning-Select (aus/mittel/hoch → Send-Payload), Direkt/Mission-Toggle (→ Send-Payload `mode`), SOUL-Pills (lokal + Send-Payload), Anhänge (Dateidialog → System-Blase; **Upload-Endpunkt fehlt**), Prompt-Studio-Button (lädt Legacy `agent_profiles.js` via fetch+eval, ruft `openSurePromptsModal('agent-tab')` — Modal-Öffnung im Operations-Kontext noch NICHT verifiziert), Quarantäne-Pill + Kosten-Refresh (nur visuell/honest, Backend-Pfad offen).
**Offen:** Backend-Persistierung für SOUL (`profiles_service.save_profile` clobbert Felder bei Partial-Payloads — nicht blind POSTen!), Anhang-Upload, Quarantäne-API, Support-/Workflow-Chat (Ort unklar — Nutzer fragen), Pull-Entzerrung.

## Wichtige Lehren
- Probes: immer den **sichtbaren** Button klicken (`offsetParent !== null`) — die Frozen-Legacy-Hülle hat identische Elemente VOR ChatCore im DOM.
- Frozen-Attribute nie als „erledigt" lesen; eigene Marker setzen.
- `<script src>`-Injektion feuert im React-Build nie → classic-Module per `fetch+eval` (`ui/src/lib/classicScripts.ts`).
- Build-Pflicht vor jedem Test: `npx tsc -p tsconfig.json --noEmit` + `npm run build` in `ui/`.
- Probes nur am Feature-Ende (Tokenkosten!), nicht pro Zwischenschritt.
- Probes/Reports/`session.json` (Cookie!) NICHT committen. Fremde Änderungen (site/, docs/system/, config/, data-JSONs) dem Nutzer zuordnen.

## Uncommittete Dateien (nutzbar, noch nicht gesichert)
`archon/routers/chat.py`, `backend/llm_egress_guard.py`, `docker-compose.yml`, `.env`, `settings.json`, `ui/src/views/{ChatCore,MasterChatCore}.tsx`, `ui/dist/*`
→ Nach dem ersten funktionierenden Chat-Test: `git add` dieser Dateien + Commit.
