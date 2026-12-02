# Archon OS v0.8 — DeepSeek 4.1 Flash Queue (Prompts `17`–`21`)

Alle 5 Prompts in diesem Ordner sind gezielt für **DeepSeek 4.1 Flash** geschnitten und **100 % konfliktfrei** zur parallelen Zerlegung von `core_dispatcher.py`.

## Wichtige Spielregel für paralleles Arbeiten
- Alle Prompts in dieser Queue laufen **OHNE `git commit` und OHNE `git push`** — DeepSeek schreibt nur Dateien und prüft seine eigenen Tests + `mypy` + `ruff`.
- Am Ende jeder Runde sagst du im Hauptchat **„v0.8-Welle abnehmen“** — ich prüfe `check_arch_boundaries.py`, alle Tests zusammen und committe jedes Paket sauber getrennt.

## Ausführungsplan

| Welle | Prompt | Inhalt | Parallel erlaubt? | Dateien (disjunkt) | Status |
|---|---|---|---|---|---|
| **Runde 1** (sofort parallel!) | [17_m115_syscall_sandbox_seccomp.md](17_m115_syscall_sandbox_seccomp.md) | M115 Stufe 1: Seccomp-Profil + `--network=none`/`--pids-limit` Sandbox-Helper | Ja, parallel zu `18`, `19`, `21` | `config/seccomp_agent_sandbox.json`, `backend/sandbox_seccomp.py`, `backend/ephemeral_sandbox.py`, `tests/test_p17_*` | [x] `ec34aa42` |
| | [18_main_py_lifespan_extraction.md](18_main_py_lifespan_extraction.md) | `main.py` weiter entkernen: Startup-/Shutdown-Lifespan nach `archon/core/lifespan.py` | Ja, parallel zu `17`, `19`, `21` | `archon/core/lifespan.py`, `main.py`, `tests/test_p18_*` | [x] `c3731437` |
| | [19_cycles_wave1_trace_and_autonomy.md](19_cycles_wave1_trace_and_autonomy.md) | Import-Zyklen Teil 1: 6 Kanten an `trace_context` & `autonomy_settings` per Callback kappen (~55 Zyklen weg!) | Ja, parallel zu `17`, `18`, `21` | `backend/trace_context.py`, `backend/autonomy_settings.py`, `tests/test_p19_*` | [x] `39cb9ea4` |
| | [21_m122_kms_secrets_provider.md](21_m122_kms_secrets_provider.md) | M122 Externes KMS: `backend/secrets_provider.py` (`LocalEnv` Default + `OpenBaoVault` Adapter + Envelope-DEK) | Ja, parallel zu `17`, `18`, `19` | `backend/secrets_provider.py`, `backend/kms_envelope.py`, `docker-compose.scale.yml`, `tests/test_p21_*` | [x] `7ad0a77b` |
| **Runde 2** (nach `19`) | [20_cycles_wave2_db_paths_leaf.md](20_cycles_wave2_db_paths_leaf.md) | Import-Zyklen Teil 2: 2 Kanten an `db_paths` kappen (~53 weitere Zyklen weg!) | **Erst nach `19`** | `backend/db_paths.py`, `backend/tenant_context.py`, `backend/db_consolidation.py`, `tests/test_p20_*` | [x] `b4db00d5` |

> **v0.6.8-Welle komplett abgenommen (02.12.2026):** `core_dispatcher.py` auf **487 LOC** (`6f69f823`), Import-Zyklen von **578 auf 362** (-216 Zyklen / -37,4 %) gesenkt, 0 gelockerte LOC-Ratchets.
