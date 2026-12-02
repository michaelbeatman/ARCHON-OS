# PROMPT 22 — M115 Stufe 2: gVisor (`runsc`) / Kata MicroVM Runtime-Adapter

## Ziel-Repository & Pre-Flight
- Ziel-Repo: `C:/.Antigravity-projekte/AgenticOS-2026` (NIEMALS `C:\Users\micha\ARCHON-OS-repo`).
- Pre-Flight: `git rev-parse --show-toplevel` ausführen und prüfen.
- **KEIN `git commit`, KEIN `git push`!** (Der Koordinator nimmt alle Pakete zentral ab.)
- **NIEMALS anfassen:** `CRM/`, `.env`, `*token.json`, `data/*.db`, `obsidian_vault/`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`, `config/architecture_budget.json`, `main.py`, `backend/audit_log.py`, `backend/tenant_context.py`, `backend/kanban_sidecar.py`, `backend/llm_egress_guard.py`.

## Aufgabe (100 % additiv, 0 Konflikte mit v0.6.8)
Baue die optionale M115-Stufe-2-Runtime-Schicht für isolierte Agenten-Sandbox-Container (gVisor `runsc` / Kata Containers `kata-runtime` mit sicherem Fallback auf hardened `runc` + Seccomp aus P17):

1. **`backend/sandbox_runtime.py`** (neu, **stdlib-only**, **<= 220 LOC**, `mypy --disallow-untyped-defs` 0 Fehler, **0 Importe aus `backend.*` oder `archon.*`** außer optionalem `backend.sandbox_seccomp` — noch besser: komplett stdlib-only!):
   - `RuntimePolicy` (`Literal["strict_microvm", "prefer_microvm", "hardened_runc"]`), Default aus `ARCHON_SANDBOX_RUNTIME_POLICY` (`"prefer_microvm"`).
   - `RuntimeProbeResult` (frozen dataclass: `selected_runtime: str`, `available_runtimes: tuple[str, ...]`, `is_microvm: bool`, `policy: str`, `reason: str`).
   - `SandboxRuntimeUnavailableError(RuntimeError)` für Fail-Closed bei `strict_microvm`, wenn weder `runsc` noch `kata-runtime` verfügbar ist.
   - `detect_available_runtimes(docker_info_runner=None) -> tuple[str, ...]`: ruft per injizierbarem Runner (Default `subprocess.run(["docker", "info", "--format", "{{json .Runtimes}}"], ...)`) die Docker-Runtimes ab und parst JSON sauber (Tests injizieren einen Fake-Runner ohne Docker-Daemon!).
   - `select_sandbox_runtime(policy=None, available_runtimes=None, preferred=("runsc", "kata-runtime")) -> RuntimeProbeResult`:
     - `strict_microvm`: verlangt eine Runtime aus `preferred` (`runsc` vor `kata-runtime`), sonst `raise SandboxRuntimeUnavailableError(...)` (fail-closed!).
     - `prefer_microvm`: nimmt `runsc` oder `kata-runtime`, falls vorhanden; sonst ehrlicher Fallback auf `"runc"` (`is_microvm=False`).
     - `hardened_runc`: wählt `"runc"` (`is_microvm=False`).
     - Ungültige Policy → `ValueError`.
   - `build_runtime_docker_flags(selection: RuntimeProbeResult) -> list[str]`: liefert `["--runtime=<selected>"]` für `runsc`/`kata-runtime`, bzw. `[]` für Standard-`runc`.

2. **`docs/security/M115_MICROVM_SANDBOX.md`** (neu, knapp, <= 90 Zeilen):
   - Installations- und Aktivierungsanleitung für gVisor (`runsc`) & Kata Containers auf Linux-Hosts, Erklärung der 3 Policy-Modi (`strict_microvm`, `prefer_microvm`, `hardened_runc`) und Hinweis, dass unter Windows/Docker Desktop automatisch `hardened_runc` + Seccomp (M115 Stufe 1) greift.

3. **`tests/test_p22_m115_microvm_runtime.py`** (neu, mind. 12 Tests):
   - `strict_microvm` ohne `runsc`/`kata-runtime` → `SandboxRuntimeUnavailableError`
   - `strict_microvm` mit `runsc` → `selected_runtime == "runsc"`, `is_microvm is True`, Flag `["--runtime=runsc"]`
   - `strict_microvm` nur mit `kata-runtime` → `selected_runtime == "kata-runtime"`, Flag `["--runtime=kata-runtime"]`
   - `prefer_microvm` ohne MicroVM → `runc`, `is_microvm is False`, Flags `[]`
   - `hardened_runc` ignoriert `runsc` → `runc`, Flags `[]`
   - Ungültige Policy → `ValueError`
   - `detect_available_runtimes` mit injiziertem Fake-Runner (valides JSON, kaputtes JSON, Subprocess-Fehler, Timeout)
   - AST-Test: `backend/sandbox_runtime.py` ist rein stdlib (0 `backend.*`/`archon.*`-Importe).

## Verifikation (PowerShell 5.1, KEIN `&&`!)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p22_m115_microvm_runtime.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs backend/sandbox_runtime.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy tests/test_p22_m115_microvm_runtime.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/sandbox_runtime.py tests/test_p22_m115_microvm_runtime.py }
```
Am Ende kurz berichten (LOC, Testergebnis, kein Commit).
