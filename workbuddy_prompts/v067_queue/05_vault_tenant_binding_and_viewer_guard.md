# WORKBUDDY PROMPT 05 — Vault Tenant-Bindung (`safe_path_within`) & Viewer-Write-Guard

- **Welle:** Welle B (Tag 3–4) | **Audit-IDs:** `03-03`, `03-04`, `03-05`
- **Modell-Empfehlung:** DeepSeek / Flash 4.1 geeignet
- **Parallel laufbar mit:** Prompt `06`, `07`, `08` (disjunkte Dateien)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei grünen Gates.
3. **Nie anfassen:** `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`, private Notizen in `obsidian_vault/`.
4. **LOC-Ratchet-Regel:** `archon/routers/brain.py` steht exakt auf Ratchet `701` (`cur=701, ratchet=701`). End-LOC von `brain.py` muss `<= 701` bleiben! `archon/routers/vault.py` hat `346` LOC (Ziel `<= 380`).
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `archon/routers/brain.py` Zeilen 295–380 (Vault-Dateizugriff & `safe_path` vs. `safe_path_within` / `realpath`).
2. `archon/routers/vault.py` Zeilen 180–346 (alle `POST`/`PUT`/`DELETE`-Handler und ob `Depends(_rbac.forbid_viewer_writes)` vorhanden ist).
3. `tests/test_library_book_content.py` (muss 100 % grün bleiben!).

## Aufgabe (Schritt für Schritt)
1. **Fix `03-03/04` in `archon/routers/brain.py` (LOC `<= 701`!):**
   - Prüfe, wie der aktive Tenant-Vault-Pfad über `tenant_context` (oder `get_active_vault_dir()` / `resolve_vault_root()`) bestimmt wird.
   - Ersetze unscharfes `safe_path` im Vault-Lese-/Schreibpfad durch striktes `safe_path_within(root, rel_path)` (bzw. `os.path.realpath` + `os.path.commonpath([real_root, real_target]) == real_root`), sodass Pfad-Traversal (`../`) und Symlink-Ausbrüche aus dem jeweiligen Tenant-Vault fail-closed mit HTTP `403`/`400` abgelehnt werden.
   - Bewahre das getestete Verhalten von `api_library_book_content` (`02_Wissensbibliothek` primär + `realpath`-geprüfter Fallback `03_Bibliothek_Wissen`).
2. **Fix `03-05` in `archon/routers/vault.py`:**
   - Stelle sicher, dass **jeder** mutierende Endpunkt (`@router.post`, `@router.put`, `@router.patch`, `@router.delete`) in `archon/routers/vault.py` explizit `dependencies=[Depends(_rbac.forbid_viewer_writes)]` (oder Router-weites RBAC-Dependency nach dem Muster der anderen Router in `archon/routers/`) trägt.
3. **Tests in `tests/test_p05_vault_tenant_and_rbac.py`:**
   - Pfad-Traversal (`../../.env` und Symlink außerhalb des Vault-Roots) in `brain.py` wird mit `400`/`403` abgelehnt.
   - Ein `viewer`-Nutzer wird bei mutierenden Endpunkten in `archon/routers/vault.py` mit `403 Forbidden` abgelehnt.
   - `tests/test_library_book_content.py` bleibt komplett grün.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p05_vault_tenant_and_rbac.py tests/test_library_book_content.py tests/test_f13_vault_and_path_jail.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy archon/routers/brain.py archon/routers/vault.py tests/test_p05_vault_tenant_and_rbac.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check archon/routers/brain.py archon/routers/vault.py tests/test_p05_vault_tenant_and_rbac.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "fix(vault): Tenant-Path-Jail safe_path_within in brain.py & Viewer-Write-Guard in vault.py (03-03/05)"`
