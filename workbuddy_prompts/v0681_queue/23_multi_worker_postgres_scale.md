# PROMPT 23 — Multi-Worker & PostgreSQL Skalierungspfad (ab > 10 gleichzeitigen Nutzern)

## Ziel-Repository & Pre-Flight
- Ziel-Repo: `C:/.Antigravity-projekte/AgenticOS-2026` (NIEMALS `C:\Users\micha\ARCHON-OS-repo`).
- Pre-Flight: `git rev-parse --show-toplevel` ausführen und prüfen.
- **KEIN `git commit`, KEIN `git push`!** (Der Koordinator nimmt alle Pakete zentral ab.)
- **NIEMALS anfassen:** `CRM/`, `.env`, `*token.json`, `data/*.db`, `obsidian_vault/`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`, `config/architecture_budget.json`, `docker-compose.yml`, `main.py`, `backend/audit_log.py`, `backend/tenant_context.py`, `backend/kanban_sidecar.py`, `backend/llm_egress_guard.py`.

## Aufgabe (100 % additiv, 0 Konflikte mit v0.6.8 & Prompt 22)
Baue die saubere Skalierungs-Vorbereitung für Multi-Worker + PostgreSQL, während Single-Node-SQLite (WAL) unverändert der Default bleibt:

1. **`backend/db_backend.py`** (neu, **stdlib-only**, **<= 220 LOC**, `mypy --disallow-untyped-defs` 0 Fehler, **0 `backend.*`/`archon.*`-Importe**):
   - `DatabaseBackendConfig` (frozen dataclass: `dialect: Literal["sqlite", "postgresql"]`, `dsn: str`, `pool_min: int`, `pool_max: int`, `workers: int`, `statement_timeout_ms: int`).
   - `DatabaseConfigError(ValueError)`.
   - `load_db_backend_config(env: Optional[Mapping[str, str]] = None) -> DatabaseBackendConfig`:
     - Liest `ARCHON_DB_BACKEND` (Default `"sqlite"`), `ARCHON_DATABASE_URL`, `ARCHON_DB_POOL_MIN` (Default 2), `ARCHON_DB_POOL_MAX` (Default 10), `ARCHON_UVICORN_WORKERS` (Default 1), `ARCHON_DB_STATEMENT_TIMEOUT_MS` (Default 5000).
     - Validierung fail-closed:
       - Unbekannter Dialekt → `DatabaseConfigError`
       - **`dialect == "sqlite"` und `workers > 1`** → `DatabaseConfigError` (SQLite darf niemals mit mehreren Uvicorn-Workern gestartet werden — WAL-Lock-Contention / Split-Brain!)
       - `dialect == "postgresql"` ohne gültiges `postgresql://` oder `postgresql+psycopg://` DSN (oder ohne Host/DB-Name) → `DatabaseConfigError`
       - `pool_min < 1` oder `pool_max < pool_min` oder `workers < 1` → `DatabaseConfigError`
   - `redact_dsn(dsn: str) -> str`: maskiert Passwörter in PostgreSQL-DSNs (`postgresql://user:***@host:5432/db`) für sicheres Logging.
   - `validate_worker_topology(cfg: DatabaseBackendConfig) -> dict[str, Any]`: liefert strukturiertes Readiness-Dict (`dialect`, `workers`, `multi_worker_safe`, `redacted_dsn`, `pool_min`, `pool_max`) ohne Secrets.

2. **`docker-compose.scale.yml`** (bestehende Datei erweitern — bestehenden `openbao`-Service unter `profiles: ["kms"]` **UNVERÄNDERT** lassen!):
   - Optionalen Service `archon-postgres` unter `profiles: ["postgres"]` hinzufügen:
     - Image exakt gepinnt: `postgres:16.4-alpine`
     - Port-Binding strikt `127.0.0.1:5432:5432`
     - `security_opt: ["no-new-privileges:true"]`
     - `environment` über Env-Vars (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` mit `${ARCHON_PG_PASSWORD:?ARCHON_PG_PASSWORD required}` — kein Default-Passwort!)
     - Named Volume `archon_pg_data:/var/lib/postgresql/data`
     - Healthcheck: `pg_isready -U ${ARCHON_PG_USER:-archon} -d ${ARCHON_PG_DB:-archon}`
   - Validierung mit `docker compose -f docker-compose.scale.yml config -q` (Achtung: wegen `:?` beim Validieren kurz `$env:ARCHON_PG_PASSWORD="dummy-validate"` setzen und danach entfernen!).

3. **`docs/architecture/MULTI_WORKER_POSTGRES.md`** (neu, knapp, <= 90 Zeilen):
   - Wann SQLite (1 Worker, <= 10 gleichzeitige Nutzer) ausreicht und ab wann PostgreSQL + Multi-Worker greift (`docker compose -f docker-compose.scale.yml --profile postgres up -d`), Env-Variablen, Fail-Closed-Guard gegen `sqlite + workers > 1`.

4. **`tests/test_p23_multi_worker_postgres.py`** (neu, mind. 14 Tests):
   - Default-Env → `sqlite`, `workers=1`, `multi_worker_safe=False`
   - `sqlite` + `workers=2` → `DatabaseConfigError` (fail-closed!)
   - `postgresql` ohne DSN / falsches Schema (`mysql://...`) / fehlender Host → `DatabaseConfigError`
   - `postgresql` mit gültigem DSN + `workers=4` → OK, `multi_worker_safe=True`
   - `redact_dsn` maskiert Passwort zuverlässig (auch Sonderzeichen, ohne Passwort bleibt es stabil)
   - `validate_worker_topology` enthält niemals das Klartext-Passwort
   - `pool_min > pool_max` / `workers=0` → `DatabaseConfigError`
   - AST-Test: `backend/db_backend.py` ist rein stdlib (0 `backend.*`/`archon.*`-Importe)
   - `docker-compose.scale.yml` enthält weiterhin `openbao` (`kms`) UND neu `archon-postgres` (`postgres`, `127.0.0.1:5432:5432`, `no-new-privileges:true`, kein Hardcoded-Passwort).

## Verifikation (PowerShell 5.1, KEIN `&&`!)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p23_multi_worker_postgres.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs backend/db_backend.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy tests/test_p23_multi_worker_postgres.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/db_backend.py tests/test_p23_multi_worker_postgres.py }
$env:ARCHON_PG_PASSWORD="validate-only"; docker compose -f docker-compose.scale.yml config -q; Remove-Item Env:ARCHON_PG_PASSWORD
```
Am Ende kurz berichten (LOC, Testergebnis, kein Commit).
