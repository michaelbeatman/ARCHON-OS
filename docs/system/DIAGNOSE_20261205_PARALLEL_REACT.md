# Diagnose 05.12.2026 — Parallelbetrieb Legacy / React, Verdrahtung und Performance

Stand: 05.12.2026, Abend. Ziel (Nutzer): Legacy-HTML läuft weiter parallel, React wird 1:1 neu aufgebaut und vollständig verdrahtet; danach Designvereinheitlichung und Abschaltung der Legacy-Oberfläche. Diese Diagnose ändert keinen Code.

## 1. Kurzfassung

- Der Parallelbetrieb ist **real und absorbiert Ressourcen**: Beide Oberflächen werden ausgeliefert, und die React-Seite enthält zusätzlich große Mengen Legacy-Markup und ruft Classic-Skripte per `fetch+eval` auf.
- Die langsame Legacy-Seite ist **kein_serverproblem**: `/livez` antwortet in ~16 ms, `/app` in ~110 ms (nach Kaltstart), das React-JS in ~100 ms. Die 5–6 s entstehen im Browser.
- Die 5 s betreffen vor allem die **Legacy-Seite insgesamt**, nicht nur das Öffnen des Modals: Navigation 5.994 s, 223 Ressourcen, DOM ~2,34 MB, Bilder einzeln 1,8–3,3 s.
- Auf der React-Seite ist der Settings-Modal ein **499-kB-Lazy-Chunk mit 3.485 DOM-Knoten**. Warm geöffnet in ~1 ms; kalt kommt Laden+Mount hinzu. Zusätzlich wurde der Modal im Test mit `display:flex`, `visibility:visible`, aber **`opacity:0`** angetroffen — ein möglicher Grund für „öffnet erst nach Sekunden“.
- Die **Chat-Verdrahtung ist weiter als im Handoff angenommen**: `POST /api/chat/stream` liefert in den Logs mehrfach 200 (einmal 400), Prompt v1 ist aktiv, Budget-Allokation existiert und zeigt 27.924 Tokens Verbrauch. Offen sind die im Handoff genannten Randpfade (SOUL-Persistenz, Upload, Quarantäne-API, Support-/Workflow-Chat).
- Zero-Egress ist jetzt **aus** (`strict=false`, `hard_block=false`, `allow_operator_disable=true`); der Sanitizer kann OmniRoute `auto/free` nutzen. Der 0,5-s-Probe-Timeout bleibt ein Risiko.

## 2. Messprotokoll

### 2.1 Server (curl, localhost)

| Pfad | HTTP | Zeit | Größe |
|---|---:|---:|---:|
| `/` (Legacy) | 200 | 0,045 s | 901.068 B HTML |
| `/livez` | 200 | 0,016 s | – |
| `/app` (React, kalt) | 200 | 3,63 s (1. Aufruf) | 1.047 B |
| `/app` (warm, 2/3) | 200 | 0,112 / 0,127 s | 1.047 B |
| `/app/assets/index-2l5cIs_w.js` | 200 | 0,095–0,126 s | 260.252 B |

Der Kaltstart von `/app` war einmalig 3,6 s; danach stabil ~0,11 s.

### 2.2 Browser: Legacy `/`

- Navigation: **5.994 ms** bis `load`, DCL 1.573 ms.
- **223** Ressourcen, DOM nach JS: **2.338.418 Zeichen**.
- `static/index.html`: 901 kB, **55** `<script>`, **12** Stylesheets.
- Langsamste Ressourcen (jeweils ~3,3 s): `cadre_icons/*.png`, `avatars/avatar_001.jpg`; weitere Bilder 1,8–1,9 s.
- `static/views/system_settings_modal.html`: **437.030 B**, wird beim ersten Öffnen nachgeladen (`ensureSettingsModalMounted`, `system_settings.js:35-64`).
- Gemessenes Öffnen des Modals **nach** Seitenladung: **184 ms**, 2.369 Knoten.

→ Die gefühlten 5 s sind primär der Seitenaufbau, nicht der Modal-Click.

### 2.3 Browser: React `/app`

- Navigation: **114 ms**, DCL 112 ms, **24** Ressourcen.
- Langsamste Ressource: `/api/hermes/profiles/lean` 949 ms, danach `/api/system/health` 233 ms, Audit-Log 221 ms, Kanban 216 ms, Guardian 198 ms. Alle statischen Assets < 1 s.
- Settings-Modal: Lazy-Chunk `SystemSettingsModalView-*.js` **498,9 kB**, **3.485 DOM-Knoten**; warmer Öffnungsvorgang ~1 ms.
- Beobachtung: Modal im DOM mit `display:flex`, `visibility:visible`, `z-index:100`, Größe 941×665, aber `opacity:0` (Klassen `animate-in fade-in duration-150`). Prüfen, ob die Fade-in-Animation hängt oder die Klasse nicht greift.
- Keine Console-Errors im Test-Tab.

### 2.4 Backend-Rauschen

- `OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector:4318`, Sampler `parentbased_traceidratio` mit Arg `1.0`.
- **153** fehlgeschlagene OTLP-Exporte in 5 Minuten (`Name or service not known`). Pro Request DNS-Fehler + Log-Zeile; reines Rauschen, keine Funktion.

## 3. Warum der „Flickenteppich“ entsteht

1. **Parität durch Kopie**: React-Views sind überwiegend 1:1-Kopien des Legacy-Markups. Beispiele: `ui/src/views/DashboardView.tsx` importiert `classic/dashboard.html?raw` und injiziert es per `dangerouslySetInnerHTML`; `ui/src/views/generated/**` sind generierte TSX-Kopien der klassischen HTML-Views inkl. alter IDs/Klassen (`sec4-ze-*`, `settings-tab-*`).
2. **Zwei Wahrheiten für DOM-IDs**: Klassische Skripte (`static/js/system_settings.js`, `approval_policies_controller.js`, …) adressieren IDs, die gleichzeitig in React-Kopien existieren. Im gemessenen `/app`-DOM standen React-Navigation (`nav-*`) und Legacy-Buttons (`#btn-settings`, `#btn-sidebar-settings`, Gate-Buttons) **gleichzeitig** im Dokument.
3. **Classic-Skripte per Eval**: `ui/src/lib/classicScripts.ts` lädt Skripte per `fetch+eval`, u. a. aus `Sidebar.tsx`, `MasterChatCore.tsx`, `OperationsData.tsx`. Damit bleibt Verhalten in JS-Dateien, nicht in React.
4. **Request-Amplifikation**: Legacy 223 Requests, React 24; beide laden dieselben CSS-/Locale-/Icon-Dateien mehrfach.
5. **Schwere Einzelartefakte**: 901 kB Legacy-HTML, 437 kB Modal-HTML, 499 kB React-Modal-Chunk, 3.485 Modal-Knoten.
6. **Konfigurations-Komplexität**: Zero-Egress wird aus vier Quellen gemergt; der neue Admin-Override (`allow_operator_disable`) ist nötig, damit Abschalten überhaupt funktioniert — erhöht aber die Zahl der Zustände, die man beim Verdrahten im Auge behalten muss.

## 4. Stand der Chat-Verdrahtung (ohne Token-Verbrauch geprüft)

- Route: `@router.post("/api/chat/stream")` in `archon/routers/chat.py:1099` registriert.
- Logs letzte 90 min: `POST /api/chat/stream -> 200` dreimal, `-> 400` einmal. Der Transport steht also; die Kette ist nicht mehr grundsätzlich blockiert.
- Prompt-Registry: `agentic_memory.db.prompt_versions` — `id=1`, `agent_id=default`, `version_num=1`, `is_active=1`, angelegt 15:53:45 durch `system_baseline` (host-seitiger SSOT-Import).
- Budget: `task_budget_allocations` — `agent-router:default`, 300.000 Tokens / 10 €, `tokens_used=27.924`, `cost_used_eur=0,012793`, Status `active`; zusätzlich ein Mission-Task-Eintrag.
- Egress: `zero_egress_strict=false`, `hard_block_on_local_offline=false`, `allow_operator_disable=true`, `local_llm_url=http://omniroute:20128/v1`, `local_llm_model=auto/free`.
- Offene Punkte laut Handoff (nicht verifiziert): SOUL-Persistenz (`profiles_service.save_profile` clobbert Felder bei Partial-Payloads), Anhang-Upload, Quarantäne-API, Ort von Support-/Workflow-Chat, Pull-Entzerrung.
- Risiko: `_probe_local_models(..., 0.5)` — 0,5 s Timeout bei Kaltstart, 10 s Cache. Kann den Sanitizer weiterhin blockieren, obwohl Zero-Egress aus ist.

## 5. Empfohlene Reihenfolge (Legacy bleibt parallel)

1. **Phase 1 — Verdrahtung fertigstellen**: Offene Chat-Randpfade schließen (SOUL, Upload, Quarantäne, Support-/Workflow-Chat), dann **einen** kontrollierten End-to-End-Chat-Test mit session.json-Cookie (Tokenkosten akzeptieren). Erst damit ist „Verdrahtung fertig“ belegt.
2. **Phase 2 — React-Seite entschlacken, weiter parallel**: Settings-Modal in Tab-Chunks splitten; `opacity:0`-Fade prüfen; doppelte Legacy-DOM-Knoten in `/app` reduzieren; Classic-Skripte nur dort laden, wo noch keine React-Entsprechung existiert; OTLP-Exporter deaktivieren. Nach jeder Änderung erneut messen (Ziel: Modal < 300 ms kalt).
3. **Phase 3 — Cutover**: Paritäts-Checkliste je View, Legacy-Route umleiten, danach alte Dateien entfernen. Erst hier wird HTML abgeschaltet.

## 6. Offene Fragen

- Soll der kontrollierte Chat-Test jetzt laufen (verbraucht Tokens)?
- Ist die `opacity:0`-Beobachtung reproduzierbar, wenn der Nutzer den Modal öffnet? Dann ist das der direkte „5-Sekunden“-Bug auf React-Seite.
- Soll Phase 2 vor Phase 1 beginnen? Empfehlung: nein — erst Verdrahtung, dann Performance, damit nicht doppelt gearbeitet wird.
