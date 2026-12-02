# WORKBUDDY PROMPT 03 — Scheduler-DDL aus dem 30s-Tick entfernen & Backup-Skript härten

- **Welle:** Welle A (Tag 1–2) | **Audit-IDs:** `08-02`, `10-07`, `10-Med (keep_days)`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `01`, `02`, `04` (disjunkte Dateien)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Ratchet-Regel:** `backend/workflow_scheduler.py` steht exakt auf Ratchet `2047`! End-LOC muss `<= 2047` bleiben (netto <= 0 Zeilen). `scripts/archon_daily_backup.py` hat keinen engen Ratchet, bitte trotzdem unter `220 LOC` halten.
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `backend/workflow_scheduler.py` Zeilen 700–775 und die Stelle `init_schedules_db` / Schema-Init.
2. `scripts/archon_daily_backup.py` komplett (186 Zeilen).

## Aufgabe (Schritt für Schritt)
1. **Fix `08-02` in `backend/workflow_scheduler.py` (LOC `<= 2047`!):**
   - Im 30-Sekunden-Tick-Loop (ca. Zeilen 729–746) wird derzeit pro Schedule-Zeile ein `CREATE TABLE IF NOT EXISTS ...` (DDL) ausgeführt, was unnötige SQLite-Write-Locks erzeugt.
   - Verschiebe diese Tabellen-Initialisierung in die einmalige Initialisierung (z. B. `init_schedules_db()` bzw. ein pro `db_path` gecachtes Set `_INITIALIZED_SCHEDULER_DBS`, genau wie `_MC_TABLES_INITIALIZED` in `archon/core/mission_control.py`), sodass pro Datenbankpfad die DDL genau einmal läuft und im 30s-Tick **0 DDL-Statements** abgesetzt werden.
2. **Fix `10-07` & `keep_days`-Guard in `scripts/archon_daily_backup.py`:**
   - Prüfe `keep_days`: wenn `keep_days < 1`, sofort `ValueError` / Abbruch mit Exit-Code `!= 0` (damit `keep_days <= 0` niemals alle bestehenden Archive löscht!).
   - Wenn während der Sicherung `errors` aufgetreten sind:
     - **Kein** stilles Exit `0`, sondern Exit-Code `1` (und klare Fehlermeldung).
     - Keine Rotation/Löschung alter intakter Backups durchführen, solange der aktuelle Lauf `errors` hat!
3. **Tests in `tests/test_p03_scheduler_ddl_and_backup.py`:**
   - Scheduler-Tick-Funktion zweimal auf einer `tmp_path`-DB ausführen und per `sqlite3` `set_trace_callback` beweisen, dass beim zweiten Tick kein `CREATE TABLE` mehr abgesetzt wird.
   - `archon_daily_backup` mit `keep_days=0` und `keep_days=-5` lehnt fail-closed ab und löscht keine bestehenden `.tar.gz`-Dateien.
   - `archon_daily_backup` mit simuliertem Kopierfehler liefert Exit-Code != 0 und löscht alte Archive nicht.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p03_scheduler_ddl_and_backup.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/workflow_scheduler.py scripts/archon_daily_backup.py tests/test_p03_scheduler_ddl_and_backup.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/workflow_scheduler.py scripts/archon_daily_backup.py tests/test_p03_scheduler_ddl_and_backup.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "fix(ops): Scheduler-DDL aus Tick-Loop entfernt & Daily-Backup fail-closed (08-02/10-07)"`
