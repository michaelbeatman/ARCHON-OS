# WORKBUDDY PROMPT 08 — Tote Altlasten entfernen & `docker-compose.yml` Neben-Services härten

- **Welle:** Welle B (Tag 3–4) | **Audit-IDs:** `10-03`, `10-05`, `15-03`, `01-04`, `01-08`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `05`, `06`, `07` (disjunkte Dateien)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`, `archon-os` Hauptservice-Mount-Funktionalität nicht brechen!
4. **Wichtig bei Routen-Löschung:** Wenn `/plugin/toggle` entfernt wird, prüfe `tests/test_d2_main_characterization.py` und `tests/test_d2_router_special_blocks.py` (Route-Count-Pin `866` → `865`!) und passe den Pin ehrlich an, falls die Route wirklich gezählt war!
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. Prüfe per Suche, ob noch irgendeine Datei im Repo `backend/Dockerfile`, `config/agents.json`, `suspend_task` oder `/plugin/toggle` referenziert (inkl. `tests/`!).
2. `docker-compose.yml` — alle Services außerhalb `archon-os` auf fehlendes `security_opt: ["no-new-privileges:true"]` prüfen.

## Aufgabe (Schritt für Schritt)
1. **Tote Dateien & Code-Reste sauber entfernen (nur wenn Grep 0 echte Produktiv-Caller bestätigt!):**
   - `backend/Dockerfile` löschen (`10-03`, ungehärtet und von Compose ungenutzt).
   - `config/agents.json` löschen (`15-03`, tote 9-ID-Kopie ohne Referenzen — **NICHT** die Root-`agents.json` löschen!).
   - `suspend_task()` in `backend/agent_router.py` (`01-08`, wirft nur `NotImplementedError`, 0 Produktiv-Caller) entfernen, sofern kein Test es explizit fordert (falls ein Test es prüft, zuerst prüfen und nur entfernen, wenn sauber bereinigt).
   - Ungenutzten `/plugin/toggle`-Alias (`01-04`, 0 UI-Consumer) entfernen — falls dadurch der OpenAPI-Route-Count sinkt, den Pin in `tests/test_d2_main_characterization.py` & `tests/test_d2_router_special_blocks.py` synchronisieren.
2. **Compose-Härtung (`10-05`) in `docker-compose.yml`:**
   - Ergänze bei allen Services in `docker-compose.yml`, die es noch nicht haben, mindestens `security_opt: ["no-new-privileges:true"]`.
   - Ergänze `cap_drop: ["ALL"]` überall dort, wo der Service keine Kernel-Capabilities benötigt (bei Datenbanken/Proxy-Containern ggf. nötige Minimal-Capabilities wie `CHOWN`/`SETUID`/`SETGID`/`NET_BIND_SERVICE` belassen oder dokumentieren, damit kein Container beim Start bricht!).
   - **Laufende Services (`archon-os`, `omniroute`, `docker-socket-proxy`) nicht kaputt-konfigurieren!** Validiere zwingend mit `docker compose -f docker-compose.yml config -q`.
3. **Verifikationstests:**
   - `tests/test_p08_cleanup_and_compose.py`: prüft, dass `backend/Dockerfile` und `config/agents.json` nicht mehr existieren und alle Services in `docker-compose.yml` `no-new-privileges:true` tragen.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
docker compose -f docker-compose.yml config -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m pytest tests/test_p08_cleanup_and_compose.py tests/test_d2_main_characterization.py tests/test_d2_router_special_blocks.py -q }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check tests/test_p08_cleanup_and_compose.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "chore(hardening): Tote Altlasten entfernt & docker-compose Services mit no-new-privileges gehaertet (10-03/05, 15-03)"`
