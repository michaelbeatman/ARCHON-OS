# WORKBUDDY PROMPT 16 — Health-Gated Auto-Rollback im Updater & erster Entkernungs-Schritt für `main.py`

> **ACHTUNG — MODELL-HINWEIS:**
> **NICHT mit einem Flash-/DeepSeek-Kleinmodell ausführen!**
> Dieser Prompt berührt `backend/system_updater.py` (Update/Rollback-Lebenszyklus) und `main.py` (2.255 LOC, 356 Router-Imports). Bitte ausschließlich mit einem starken Reasoning-Modell (**Pro / Sonnet / Opus**) ausführen!

- **Welle:** Welle E (Tag 10+, Abschluss) | **Audit-IDs:** `10-01`, `09-Med (main.py Entkernung)`
- **Reihenfolge:** Als letzter Prompt der Queue ausführen
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei 100 % grünen Gates.
3. **Vertrags-Stabilität:** Der gesamte OpenAPI-Route-Count (`tests/test_d2_main_characterization.py` & `tests/test_d2_router_special_blocks.py`) darf sich durch die Router-Registrierung in `main.py` **nicht** versehentlich verändern!
4. **LOC-Ratchet:** `backend/system_updater.py` und `main.py` dürfen ihre Ratchets **niemals überschreiten** (`main.py` soll spürbar schrumpfen!).
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `backend/system_updater.py` Zeilen 900–1010 (`apply_update`, `schedule_delayed_reload`) und 1095–1125 (`rollback_snapshot`).
2. `main.py` — die Router-Import- und `app.include_router(...)`-Blöcke.
3. `tests/test_d2_main_characterization.py` und `tests/test_d2_router_special_blocks.py`.

## Aufgabe (Schritt für Schritt)
1. **Fix `10-01` — Health-Gated Auto-Rollback (`backend/update_health_gate.py`, neu, `<= 160 LOC`):**
   - Implementiere `verify_post_update_health(health_url: str = "http://127.0.0.1:8501/livez", *, attempts: int = 3, delay_s: float = 2.0, timeout_s: float = 3.0) -> tuple[bool, str]` (nutzt stdlib `urllib.request` mit festem Loopback-Host-Check!).
   - Implementiere `restart_and_verify_or_rollback(snapshot_id: str, *, restart_fn, health_fn, rollback_fn) -> dict[str, Any]`:
     - Führt Restart aus, prüft `/livez` bis zu 3×.
     - Nur wenn `/livez` HTTP 200 + `alive: true` liefert, wird `status: "verified_success"` zurückgegeben.
     - Bei 3× Fehlschlag wird **automatisch** `rollback_snapshot(snapshot_id)` ausgelöst und `status: "rolled_back"` (oder `"rollback_failed"`) samt Fehlerdetail geliefert — niemals blind `"success"`!
   - Binde dies in `backend/system_updater.py` (`schedule_delayed_reload` / `apply_update`) ein.
2. **Schritt 1 der `main.py`-Entkernung (`archon/core/router_registry.py`, neu, `<= 220 LOC`):**
   - Lagere die deklarative Liste der Standard-Router-Module und ihre Registrierung (`register_standard_routers(app)`) aus `main.py` in `archon/core/router_registry.py` aus (per `importlib.import_module` auf einer expliziten, statisch geprüften Modulliste — kein blindes `pkgutil`-Wildcard!).
   - Halte die exakte Registrierungsreihenfolge und den exakten Route-Count ein!
   - Reduziere dadurch die direkten Router-Imports in `main.py` deutlich (und aktualisiere `tests/test_d2_*` nur falls nötig — das Ziel ist: `test_d2_main_characterization.py` bleibt unverändert grün!).
3. **Tests in `tests/test_p16_update_health_gate.py`:**
   - Nach erfolgreichem Healthcheck (`200`) → `status == "verified_success"`, `rollback_fn` nicht gerufen.
   - Nach 3× fehlgeschlagenem Healthcheck (`503`/Timeout) → `rollback_fn(snapshot_id)` wird **automatisch** genau einmal gerufen, `status == "rolled_back"`.
   - `tests/test_d2_main_characterization.py` + `tests/test_d2_router_special_blocks.py` bleiben 100 % grün.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p16_update_health_gate.py tests/test_d2_main_characterization.py tests/test_d2_router_special_blocks.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs backend/update_health_gate.py archon/core/router_registry.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/system_updater.py main.py tests/test_p16_update_health_gate.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/update_health_gate.py archon/core/router_registry.py backend/system_updater.py main.py tests/test_p16_update_health_gate.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "feat(resilience): Health-Gated Auto-Rollback & deklarative Router-Registry fuer main.py (10-01)"`
