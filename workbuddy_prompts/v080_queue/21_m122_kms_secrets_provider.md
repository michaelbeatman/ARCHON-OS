# WORKBUDDY PROMPT 21 — M122 Externes KMS / Secret Provider (`LocalEnv` Default + `OpenBaoVault` + Envelope-DEK)

- **Modell:** DeepSeek 4.1 Flash geeignet
- **Parallel laufbar mit:** Prompt `17`, `18`, `19`, `20` (und paralleler `core_dispatcher.py`-Zerlegung — 100 % neue, isolierte Dateien!)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` sein.
2. **KEIN `git commit` und KEIN `git push`!** (Koordinator committet zentral.)
3. **100 % Additiv — keine bestehenden Module brechen!** `docker-compose.yml` **NICHT** ändern; das neue Enterprise-Overlay kommt in eine eigene Datei `docker-compose.scale.yml`.
4. **Nie anfassen:** `core_dispatcher.py`, `main.py`, `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
5. **LOC-Budget & Hygiene:** Beide neuen Python-Module (`backend/secrets_provider.py`, `backend/kms_envelope.py`) je **`<= 240 LOC`**, **stdlib-only** (kein `archon.*`-Import, keine neuen pip-Dependencies — OpenBao-HTTP-Client mit `urllib.request`!), `--disallow-untyped-defs` sauber.
6. **Secret-Scanner beachten!** In Tests niemals realistisch aussehende API-Keys wie `sk-...` oder `archon_live_...` im Klartext verwenden — verwende neutrale Strings wie `"test-secret-value-001"`.
7. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Aufgabe (Schritt für Schritt)
1. **Neues Modul `backend/secrets_provider.py` (`<= 240 LOC`, stdlib-only, `--disallow-untyped-defs` sauber):**
   - `SecretProvider` Protocol / ABC mit:
     - `get_secret(key: str, *, default: Optional[str] = None) -> Optional[str]`
     - `health() -> dict[str, Any]`
     - `provider_name: str`
   - `LocalEnvFileProvider`: liest aus `os.environ` (Default für Self-Hosting ohne Zusatz-Stack — 0 Bruch!).
   - `OpenBaoVaultProvider(base_url, token, mount="secret", timeout_s=5.0)`:
     - Validiert URL (nur `http`/`https`, kein offener SSRF-Quatsch; Default-URL z. B. `http://openbao:8200`).
     - Liest KV-v2 Secrets via `GET {base_url}/v1/{mount}/data/{key}` mit Header `X-Vault-Token` (über austauschbare HTTP-Transport-Funktion für saubere Offline-Tests!).
     - Fail-Closed bei HTTP-Fehler/Timeout (`SecretProviderError(RuntimeError)`).
   - Factory `get_secrets_provider() -> SecretProvider`: wählt anhand `ARCHON_SECRETS_PROVIDER` (`"env"` Default | `"openbao"`). Bei unbekanntem Provider → Fail-Closed `ValueError`.
2. **Neues Modul `backend/kms_envelope.py` (`<= 200 LOC`, stdlib-only, `--disallow-untyped-defs` sauber):**
   - Implementiert ein einfaches, deterministisch testbares **Envelope-DEK- & Audit-Epoch-Modell**:
     - `KeyEpochRing`: verwaltet mehrere versionierte HMAC-Epochen (`epoch: int`, `key_id: str`, `secret_bytes: bytes`, `active: bool`).
     - `sign_with_active_epoch(payload: bytes) -> dict[str, Any]` liefert `{"epoch": int, "key_id": str, "sig_hex": str}` (HMAC-SHA256).
     - `verify_with_epoch(payload: bytes, epoch: int, sig_hex: str) -> bool` nutzt `hmac.compare_digest` — ältere Epochen bleiben nach Rotation verifizierbar!
     - `rotate_epoch(new_secret: bytes, key_id: str) -> int`: erhöht Epoche monoton, markiert alte als `active=False` (behält sie zur Verifikation!).
3. **Neues optionales Overlay `docker-compose.scale.yml`:**
   - Definiert einen gehärteten `openbao`-Service (`ghcr.io/openbao/openbao:2.1.0`, `no-new-privileges:true`, lokales Loopback-Binding `127.0.0.1:8200:8200`, Healthcheck) als opt-in Profil `kms`.
   - Validierung mit `docker compose -f docker-compose.scale.yml config -q` muss Exit 0 liefern.
4. **Tests in `tests/test_p21_m122_kms_secrets.py`:**
   - `LocalEnvFileProvider` liest Env-Var korrekt und liefert `default` bei fehlendem Key.
   - `OpenBaoVaultProvider` parst KV-v2 JSON-Antwort (`data.data.<field>`) über gemockten Transport und wirft bei HTTP 403/500 fail-closed `SecretProviderError`.
   - `get_secrets_provider()` lehnt unbekannten Provider `"unknown_kms"` mit `ValueError` ab.
   - `KeyEpochRing`: Block aus Epoche 1 bleibt nach `rotate_epoch(...)` auf Epoche 2 weiterhin verifizierbar; manipulierte Signatur liefert `False`.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
docker compose -f docker-compose.scale.yml config -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m pytest tests/test_p21_m122_kms_secrets.py -q }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs backend/secrets_provider.py backend/kms_envelope.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy tests/test_p21_m122_kms_secrets.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/secrets_provider.py backend/kms_envelope.py tests/test_p21_m122_kms_secrets.py }
```

## Abschluss
**KEIN `git commit`!** Melde kurz: LOC-Werte der neuen Module, Compose-Check und alle Test-/MyPy-/Ruff-Ergebnisse.
