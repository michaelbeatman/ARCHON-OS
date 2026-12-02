# WORKBUDDY PROMPT 18 — `main.py` weiter entkernen: Startup-/Shutdown-Lifespan auslagern

- **Modell:** DeepSeek 4.1 Flash geeignet
- **Parallel laufbar mit:** Prompt `17`, `19`, `21` (und paralleler `core_dispatcher.py`-Zerlegung)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` sein.
2. **KEIN `git commit` und KEIN `git push`!** (Parallele Arbeit aktiv — der Koordinator committet zentral.)
3. **Nie anfassen:** `core_dispatcher.py`, `backend/db_paths.py`, `backend/trace_context.py`, `backend/autonomy_settings.py`, `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **Layer-Regel (`.importlinter`) beachten!**
   - `archon/core/**` darf **NIEMALS** `archon.routers` importieren (`core-no-router-imports`, hart geprüft durch `lint-imports`!).
   - Prüfe daher vor dem Auslagern: importiert der Lifespan-Block irgendetwas aus `archon.routers`? Wenn NEIN → `archon/core/lifespan.py` (`<= 260 LOC`). Wenn JA → `archon/services/lifespan.py` oder über Callbacks übergeben!
5. **Vertrags-Stabilität:** OpenAPI-Route-Count (`866`) und `naked_router_order()` (`44`) in `tests/test_d2_main_characterization.py` & `tests/test_d2_router_special_blocks.py` müssen **unverändert grün** bleiben; `main.py` muss **spürbar kleiner** werden (`< 2100 LOC`, war `2185`), und der `router_imports_main`-Marker (`313` Imports) darf sich nicht unbeabsichtigt verändern!
6. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `main.py` — suche nach `@asynccontextmanager`, `async def lifespan`, `startup`, `shutdown`, `_start_watchdog` oder Hintergrund-Loops.
2. `tests/test_d2_main_characterization.py`, `tests/test_d2_router_special_blocks.py`, `tests/test_f1e_domain10_shutdown_watchdog.py` (prüfen, welche Symbole Tests direkt aus `main` importieren!).

## Aufgabe (Schritt für Schritt)
1. **Extrahiere die Lifespan-Startup-/Shutdown-Logik** aus `main.py` in `archon/core/lifespan.py` (max. `280 LOC`, `--disallow-untyped-defs` sauber, **0 Importe aus `archon.routers`**!).
   - Alle von Tests auf `main` gepatchten Hooks (z. B. `start_background_watchdog`, `stop_background_watchdog` o. ä.) über einen expliziten `LifespanHooks`-Dataclass oder Parameter von `main.py` hineinreichen — damit `monkeypatch.setattr(main, ...)` in bestehenden Tests weiterhin 100 % greift!
2. **Verdrahte `build_app_lifespan(...)` in `main.py`:**
   - `main.py` ruft die ausgelagerte Lifespan-Fabrik auf; die Start- und Shutdown-Reihenfolge (inkl. Fail-Fast-Watchdog-Start aus `test_f1e_domain10_shutdown_watchdog.py`) bleibt **byte-identisch** im Verhalten.
   - `main.py` schrumpft deutlich unter `2100 LOC` (Ziel: `-100` bis `-250 LOC`).
3. **Tests in `tests/test_p18_main_lifespan_extraction.py`:**
   - `archon/core/lifespan.py` hat 0 statische/dynamische Importe aus `archon.routers`.
   - `main.py` ist strikt kleiner als `2185` LOC und enthält die Lifespan-Anbindung.
   - Startup- und Shutdown-Hooks werden in der erwarteten Reihenfolge aufgerufen; ein fehlgeschlagener Watchdog-Start bricht fail-fast ab.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p18_main_lifespan_extraction.py tests/test_d2_main_characterization.py tests/test_d2_router_special_blocks.py tests/test_f1e_domain10_shutdown_watchdog.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs archon/core/lifespan.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy main.py tests/test_p18_main_lifespan_extraction.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check archon/core/lifespan.py main.py tests/test_p18_main_lifespan_extraction.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m importlinter.cli }
```

## Abschluss
**KEIN `git commit`!** Melde kurz: `main.py` LOC vorher/nachher, `lifespan.py` LOC, alle Test-/MyPy-/Ruff-/`lint-imports`-Ergebnisse.
