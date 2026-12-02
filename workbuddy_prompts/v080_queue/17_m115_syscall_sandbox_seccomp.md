# WORKBUDDY PROMPT 17 — M115 Syscall-Sandbox Stufe 1 (Seccomp-Profil & isolierte Docker-Flags)

- **Modell:** DeepSeek 4.1 Flash geeignet
- **Parallel laufbar mit:** Prompt `18`, `19`, `21` (und paralleler `core_dispatcher.py`-Zerlegung)
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` sein.
2. **KEIN `git commit` und KEIN `git push`!** (Es laufen parallele Änderungen im selben Repo — der Koordinator committet am Ende der Runde zentral.)
3. **Nie anfassen:** `core_dispatcher.py`, `main.py`, `CRM/`, `.env`, `data/*.db`, `config/ceo_inbox.json`, `config/kanban_meta.json`, `.workbuddy-ai/`.
4. **LOC-Ratchet:** `backend/ephemeral_sandbox.py` steht exakt auf Ratchet **`563`**, `backend/code_mode_sandbox.py` auf **`665`**. Schreibe alle neue Logik in ein neues Modul `backend/sandbox_seccomp.py` (`<= 180 LOC`, stdlib-only, `--disallow-untyped-defs` sauber) und halte `ephemeral_sandbox.py <= 563`!
5. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `backend/ephemeral_sandbox.py` Zeilen 1–140 und die Stelle, an der `docker run`-Flags gebaut werden.
2. `backend/code_mode_sandbox.py` Zeilen 1–80 (nur prüfen, ob es dieselbe Container-Hilfe nutzt).

## Aufgabe (Schritt für Schritt)
1. **Neues enges Seccomp-Profil `config/seccomp_agent_sandbox.json`:**
   - Standard-Action: `SCMP_ACT_ERRNO` (Default-Deny für alle nicht explizit erlaubten Syscalls!).
   - Erlaube die minimale sichere Posix-/Python-Laufzeitmenge (`read`, `write`, `openat`, `close`, `fstat`, `newfstatat`, `lseek`, `mmap`, `mprotect`, `munmap`, `brk`, `rt_sigaction`, `rt_sigprocmask`, `rt_sigreturn`, `ioctl`, `access`, `pipe2`, `select`, `poll`, `epoll_create1`, `epoll_ctl`, `epoll_wait`, `futex`, `clock_gettime`, `gettimeofday`, `nanosleep`, `getpid`, `gettid`, `getuid`, `geteuid`, `getgid`, `getegid`, `getcwd`, `getdents64`, `fcntl`, `dup`, `dup2`, `dup3`, `execve`, `exit`, `exit_group`, `wait4`, `clone`, `clone3`, `set_tid_address`, `set_robust_list`, `prlimit64`, `getrandom`, `statx`, `rseq`, `uname`, `arch_prctl`, `pread64`, `pwrite64`, `readlinkat`, `mkdirat`, `unlinkat`, `renameat2`).
   - **Explizit NICHT erlauben (und per Test prüfen!):** `ptrace`, `mount`, `umount2`, `bpf`, `kexec_load`, `init_module`, `finit_module`, `reboot`, `setns`, `unshare`, `chroot`, `pivot_root`, `socket`, `connect`, `bind`, `listen`, `accept`, `sendto`, `recvfrom` (Netzwerk ist ohnehin `--network=none`!).
2. **Neues Modul `backend/sandbox_seccomp.py` (`<= 180 LOC`, stdlib-only, `--disallow-untyped-defs` sauber):**
   - `FORBIDDEN_SYSCALLS = frozenset({"ptrace", "mount", "umount2", "bpf", "kexec_load", "init_module", "finit_module", "reboot", "setns", "unshare", "chroot", "pivot_root", "socket", "connect"})`
   - `load_and_validate_seccomp_profile(path: str | Path = ...) -> dict[str, Any]`: lädt JSON, prüft `defaultAction == "SCMP_ACT_ERRNO"`, prüft dass **kein** Syscall aus `FORBIDDEN_SYSCALLS` in einer `SCMP_ACT_ALLOW`-Regel steht (Fail-Closed `ValueError`!).
   - `build_hardened_docker_flags(*, seccomp_path: Optional[Path] = None, memory_mb: int = 256, cpus: float = 0.5, pids_limit: int = 64) -> list[str]`: liefert standardisierte Flags (`--network=none`, `--read-only`, `--cap-drop=ALL`, `--security-opt=no-new-privileges:true`, `--pids-limit=...`, `--memory=...m`, `--cpus=...`, `--tmpfs=/tmp:rw,noexec,nosuid,size=64m`, plus `--security-opt=seccomp=<path>` wenn Profil existiert & validiert ist).
3. **Minimal-Verdrahtung in `backend/ephemeral_sandbox.py` (LOC `<= 563`!):**
   - Binde `--security-opt=seccomp=<path>` (falls `config/seccomp_agent_sandbox.json` existiert und validiert) über `sandbox_seccomp` in den Docker-Run-Befehl ein, ohne bestehende Flags oder Tests zu brechen (LOC-neutral bleiben!).
4. **Tests in `tests/test_p17_syscall_sandbox_seccomp.py`:**
   - `config/seccomp_agent_sandbox.json` ist gültiges JSON mit `defaultAction == "SCMP_ACT_ERRNO"` und enthält 0 verbotene Syscalls.
   - Manipuliertes Profil mit `"ptrace"` oder `"mount"` in `SCMP_ACT_ALLOW` wird mit `ValueError` abgelehnt (Fail-Closed).
   - `build_hardened_docker_flags()` enthält `--network=none`, `--read-only`, `--cap-drop=ALL`, `--security-opt=no-new-privileges:true`, `--pids-limit=64` und `seccomp=`.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p17_syscall_sandbox_seccomp.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs backend/sandbox_seccomp.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy backend/ephemeral_sandbox.py tests/test_p17_syscall_sandbox_seccomp.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/sandbox_seccomp.py backend/ephemeral_sandbox.py tests/test_p17_syscall_sandbox_seccomp.py }
```

## Abschluss
**KEIN `git commit`!** Melde kurz: geänderte Dateien, neue LOC-Werte (`ephemeral_sandbox.py <= 563`) und alle Gate-Ergebnisse.
