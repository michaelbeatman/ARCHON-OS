# Multi-Worker & PostgreSQL — Skalierungspfad

Stand: Prompt 23 (v0.6.8-Linie). Gilt fuer `backend/db_backend.py`,
`docker-compose.scale.yml` (Profil `postgres`).

## Default bleibt SQLite

SQLite im WAL-Modus mit **einem** Uvicorn-Worker ist und bleibt der
Produktions-Default. Er ist die richtige Wahl, solange gilt:

- **ein** Prozess bedient alle Requests (`ARCHON_UVICORN_WORKERS=1`),
- bis ca. **10 gleichzeitige Nutzer** bzw. niedrige Schreiblast,
- ein Host, ein Volume — kein horizontales Skalieren.

SQLite skaliert Leser gut, Schreiber schlecht: genau ein Writer-Lock pro Datei.
WAL entschaerft das, hebt es aber nicht auf.

## Wann PostgreSQL + Multi-Worker

Umstellen, sobald **mehr als 10 gleichzeitige Nutzer** erwartet werden, die
Latenz bei parallelen Schreibvorgaengen stoert oder mehrere Worker/Container
laufen sollen. Dann:

```bash
# 1. Secret bereitstellen (kein Default-Passwort im Compose-File)
export ARCHON_PG_PASSWORD='<starkes-passwort>'

# 2. Datenbank starten (Profil "postgres", Bind nur 127.0.0.1:5432)
docker compose -f docker-compose.scale.yml --profile postgres up -d

# 3. App umstellen
ARCHON_DB_BACKEND=postgresql
ARCHON_DATABASE_URL="postgresql://archon:***@127.0.0.1:5432/archon"  # *** durch ARCHON_PG_PASSWORD ersetzen
ARCHON_UVICORN_WORKERS=4
```

Migration der Bestandsdaten muss **vor** dem Umschalten passieren; das Overlay
startet nur die leere Datenbank.

## Stellschrauben (Env)

| Variable | Default | Bedeutung |
|---|---|---|
| `ARCHON_DB_BACKEND` | `sqlite` | `sqlite` oder `postgresql` |
| `ARCHON_DATABASE_URL` | — | Pflicht bei `postgresql`; `postgresql://` oder `postgresql+psycopg://` |
| `ARCHON_DB_POOL_MIN` | `2` | minimale Pool-Verbindungen (>= 1) |
| `ARCHON_DB_POOL_MAX` | `10` | maximale Pool-Verbindungen (>= `pool_min`) |
| `ARCHON_UVICORN_WORKERS` | `1` | Worker-Prozesse (>= 1) |
| `ARCHON_DB_STATEMENT_TIMEOUT_MS` | `5000` | Statement-Timeout in ms (>= 1) |
| `ARCHON_PG_PASSWORD` | — | nur Compose: fehlt sie, verweigert der Start |

## Fail-Closed-Guard

`load_db_backend_config()` wirft `DatabaseConfigError` (eine `ValueError`), statt
eine unklare Konfiguration zu starten:

- `ARCHON_DB_BACKEND` unbekannt (z. B. `mysql`),
- **`sqlite` zusammen mit `workers > 1`** — WAL-Lock-Contention und Split-Brain,
  weil jeder Worker eigene Caches und Tenant-Kontexte haelt,
- `postgresql` ohne DSN, ohne Host/Datenbanknamen oder mit fremdem Schema,
- `pool_min < 1`, `pool_max < pool_min`, `workers < 1`, Timeout `< 1`.

`validate_worker_topology()` liefert ein sicheres Readiness-Dict (Dialekt,
Worker, `multi_worker_safe`, `redacted_dsn`, Pool, Timeout). `redact_dsn()`
maskiert das Passwort vor jedem Log — Klartext-Passwoerter tauchen dort nie auf.
