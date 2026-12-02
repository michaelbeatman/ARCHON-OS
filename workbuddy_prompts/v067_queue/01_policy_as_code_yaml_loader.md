# WORKBUDDY PROMPT 01 — Policy-as-Code YAML-Loader, SHA-256-Fingerprint & Betrags-/Währungs-Härtung

- **Welle:** Welle A (Tag 1–2) | **Audit-IDs:** `14-02`, `14-03`, `14-04`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `02`, `03`, `04` (disjunkte Dateien)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Führe zuerst `git rev-parse --show-toplevel` aus — muss `AgenticOS-2026` sein.
2. **Kein `git push`!** Nur lokaler Commit, wenn alle Gates grün sind.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Ratchet-Regel:** `backend/approval_policy_engine.py` steht exakt auf seinem Ratchet (`2265` LOC). Schreibe **alle neue Logik** in eine neue kleine Datei `backend/approval_policy_loader.py` (`<= 200 LOC`, strikt typisiert) und binde sie in `approval_policy_engine.py` über max. 3–5 Zeilen ein (kürze dafür 3–5 Kommentar-/Leerzeilen, damit `approval_policy_engine.py <= 2265` bleibt!).
5. PowerShell 5.1: niemals `&&` verwenden, sondern `; if ($LASTEXITCODE -eq 0) { ... }`. Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `config/approval_policy.yaml` (komplett, 61 Zeilen)
2. `backend/approval_policy_engine.py` Zeilen 1–80 und 1760–1830 (wo die Schwellen `50` / `500` / `5000` und `amount` ausgewertet werden)
3. `backend/audit_log.py` Signatur von `record_event` (nur die Funktionsdefinition prüfen)

## Aufgabe (Schritt für Schritt)
1. **Neues Modul `backend/approval_policy_loader.py` (`<= 200 LOC`, `--disallow-untyped-defs` sauber):**
   - Lädt `config/approval_policy.yaml` (Pfad per Parameter überschreibbar für Tests).
   - Validiert Pflichtstruktur: `schema_version == 1`, `policy_version` (nicht-leerer String), `approval_levels` (`auto.max_amount_eur`, `four_eyes.min_amount_eur`, `admin.min_amount_eur` streng monoton steigend `0 <= auto <= four_eyes <= admin`), `domino_limits`, `vendor_limits`, `roles`, `token`.
   - **Fail-Closed:** Bei fehlender, ungültiger oder korrupter YAML-Datei wird eine dedizierte `PolicyConfigError(RuntimeError)` geworfen (niemals still auf offene Defaults zurückfallen).
   - Berechnet deterministischen **SHA-256-Fingerprint** über kanonisiertes JSON (`json.dumps(data, sort_keys=True, separators=(",", ":"))`).
   - Liefert typisiertes Dataclass/Dict-Objekt `LoadedApprovalPolicy(data, version, sha256, source_path)` mit Prozess-Cache + `reload_approval_policy()`.
   - Stellt Hilfsfunktion `normalize_amount_eur(amount: Optional[float], currency: str = "EUR") -> Optional[float]` bereit: unterstützt `EUR` (1.0), `USD` (konservativer Sicherheitsfaktor, z. B. `1.0`, damit USD-Beträge nicht unter EUR-Grenzen rutschen), `GBP` (`1.25`), `CHF` (`1.10`) — unbekannte Währung führt fail-closed zu `ValueError` (bzw. Eskalation).
2. **Verdrahtung in `backend/approval_policy_engine.py` (LOC `<= 2265`!):**
   - Schwellenwerte (`auto`, `four_eyes`, `admin`) beim Laden/Evaluieren primär aus `load_approval_policy()` beziehen (DB-Einträge bleiben als dokumentierte Overrides erlaubt, dürfen aber nie lockerer sein als ein ungültiges YAML).
   - `policy_version` und `policy_sha256` bei Freigabe-Entscheidungen im Ergebnis/Audit-Metadata mitführen.
   - `currency`-Parameter in der Betragsprüfung über `normalize_amount_eur()` absichern (`14-04`).
3. **Tests in `tests/test_p01_policy_yaml_loader.py`:**
   - Gültige `config/approval_policy.yaml` lädt sauber und liefert deterministischen 64-Zeichen-SHA-256.
   - Korruptes YAML oder `auto > four_eyes` wirft `PolicyConfigError` (Fail-Closed).
   - `normalize_amount_eur(600, "USD")` löst mindestens `four_eyes` aus; unbekannte Währung `"XYZ"` wird fail-closed abgelehnt.
   - Bestehende Approval-Engine-Tests laufen weiter grün.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p01_policy_yaml_loader.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs backend/approval_policy_loader.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/approval_policy_engine.py tests/test_p01_policy_yaml_loader.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/approval_policy_loader.py backend/approval_policy_engine.py tests/test_p01_policy_yaml_loader.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss (nur wenn alle 5 Gates Exit 0 haben)
Stage nur die geänderten/neuen Dateien und erstelle lokalen Commit (KEIN `git push`):
`git commit -m "feat(governance): Policy-as-Code YAML-Loader mit SHA-256 & Waehrungs-Guard (14-02/04)"`
Melde am Ende kurz: neue LOC-Werte, Gate-Exit-Codes und Commit-Hash.
