# Archon OS v0.6.7 — WorkBuddy Execution Queue (16 durchnummerierte Prompts)

Dieser Ordner enthält **16 atomare, konfliktfrei geschnittene WorkBuddy-Prompts**, die alle offenen Befunde aus [MASTER_PLAN.md](../../audit_reports/audit_2026-12-02_v066/MASTER_PLAN.md), alle 6 Kern-Ideen aus der Architektur-Bewertung und die 20-Case Golden-Set-Benchmark-Suite schrittweise abarbeiten.

## Ehrliche Modell-Zuordnung (wichtig!)
- **14 von 16 Prompts (`01` bis `14`)** sind gezielt für **DeepSeek / Flash 4.1 (schnelle/günstige Modelle)** zugeschnitten: maximal 1–4 Dateien, neue Logik in kleine Helper-Module (`<= 250 LOC`), harte Checkliste, exakte PowerShell-5.1-Verifikationsbefehle.
- **2 Prompts (`15` und `16`)** greifen tief in `core_dispatcher.py` (4.164 LOC), `main.py` (2.255 LOC) und den Auto-Rollback-Pfad ein. Diese **NICHT** mit einem Flash-Modell ausführen — dafür ein starkes Modell (**Pro / Sonnet / Opus**) nutzen.

## Feste Spielregeln für jeden Durchlauf
1. **Immer nur ein Ziel-Repo:** `C:\.Antigravity-projekte\AgenticOS-2026` (niemals `C:\Users\micha\ARCHON-OS-repo`).
2. **Kein automatisches `git push`:** Jeder Prompt committet nur lokal (wenn alle Gates grün sind). Du pushst selbst nach jeder Welle.
3. **Nach jedem Prompt prüfen:** Am Ende der WorkBuddy-Ausgabe müssen `pytest=0`, `mypy=0`, `ruff=0` und `arch=0` stehen (bei UI-Prompts `typecheck=0`, `build=0`, `smoke=0`). Ist ein Gate rot, den nächsten Prompt erst nach Korrektur starten.
4. **Nach jeder Welle Container aktualisieren:**
   ```powershell
   $env:ARCHON_BUILD_COMMIT = (git rev-parse HEAD).Trim()
   docker compose up -d --build archon-os
   ```

---

## Zeitlich versetzter Ausführungsplan (5 Wellen)

| Welle & Zeitfenster | Prompt | Thema / Audit-IDs | Modell-Empfehlung | Parallel erlaubt? | Status |
|---|---|---|---|---|---|
| **Welle A — Tag 1–2**<br>Fundament, Policy & Stille Fehler | [01_policy_as_code_yaml_loader.md](01_policy_as_code_yaml_loader.md) | `14-02/03/04` Policy-YAML laden + SHA-256 + `amount` | **Flash / DeepSeek OK** | Ja, parallel zu `02`, `03`, `04` | [x] `d6ca6938` |
| | [02_finish_reason_truncation_guard.md](02_finish_reason_truncation_guard.md) | `12-01` + `12-07` `finish_reason`-Guard & Anti-Slop-Fix | **Flash / DeepSeek OK** | Ja, parallel zu `01`, `03`, `04` | [x] `2135a3ad` |
| | [03_scheduler_ddl_and_backup_hardening.md](03_scheduler_ddl_and_backup_hardening.md) | `08-02` + `10-07` Scheduler-DDL raus aus Tick & Backup-Exit | **Flash / DeepSeek OK** | Ja, parallel zu `01`, `02`, `04` | [x] `9f14a753` |
| | [04_dynamic_cloud_providers_and_restore_gate.md](04_dynamic_cloud_providers_and_restore_gate.md) | `04-03` + `03-02` + `07-01` Cloud-Provider, Restore-Pflichtmenge, Anchor | **Flash / DeepSeek OK** | Ja, parallel zu `01`, `02`, `03` | [x] `dda94f06` |
| **Welle B — Tag 3–4**<br>Security-Reste, Vault & Aufräumen | [05_vault_tenant_binding_and_viewer_guard.md](05_vault_tenant_binding_and_viewer_guard.md) | `03-03/04/05` Vault Tenant-Bindung & Viewer-Guard | **Flash / DeepSeek OK** | Ja, parallel zu `06`, `07`, `08` | [x] `543a6548` |
| | [06_audit_events_warrants_and_dispatch_errors.md](06_audit_events_warrants_and_dispatch_errors.md) | `05-01/02` + `04-02` Audit-Events für Warrants & Dispatch-Fehler | **Flash / DeepSeek OK** | Ja, parallel zu `05`, `07`, `08` | [x] `b44b8817`+`0ac36a70` |
| | [07_boardroom_caps_and_dag_validator_parity.md](07_boardroom_caps_and_dag_validator_parity.md) | `13-02` + `14-01` + `02-02/03/04` Boardroom-Caps & DAG-Parität | **Flash / DeepSeek OK** | Ja, parallel zu `05`, `06`, `08` | [x] `81bec7e8` |
| | [08_compose_hardening_and_dead_files_cleanup.md](08_compose_hardening_and_dead_files_cleanup.md) | `10-03/05` + `15-03` + `01-04/08` Tote Dateien weg & Compose härten | **Flash / DeepSeek OK** | Ja, parallel zu `05`, `06`, `07` | [x] `f00b7c7d` |
| **Welle C — Tag 5–6**<br>React-19 Live-UX & Tracing | [09_ui_logs_sse_badges_and_commfeed.md](09_ui_logs_sse_badges_and_commfeed.md) | `01-01/02/03` Logs-SSE, Kanban-Badges, CommFeed-Refresh | **Flash / DeepSeek OK** | Ja, parallel zu `10` (vor `11`) | [x] `e8563165` |
| | [10_ui_traceparent_and_proxy_tracing.md](10_ui_traceparent_and_proxy_tracing.md) | `16-01/02/04/05` W3C-`traceparent` in UI, Proxy & Ingress | **Flash / DeepSeek OK** | Ja, parallel zu `09` (vor `11`) | [x] `a0f1084f` |
| | [11_ui_api_ts_split_and_ci_smoke_gate.md](11_ui_api_ts_split_and_ci_smoke_gate.md) | `08-07/08` + CI-Smoke `api.ts` splitten & `npm run smoke` in CI | **Flash / DeepSeek OK** | **Nach `10`** (beide editieren `api.ts`) | [x] `eaf9a28a` |
| **Welle D — Tag 7–9**<br>SOTA 2026: Benchmark, SSOT & Gates | [12_golden_set_benchmark_runner.md](12_golden_set_benchmark_runner.md) | **Benchmark-Suite** (20 Cases in `config/eval_benchmarks/golden_set_v1.json`) | **Flash / DeepSeek OK** | Ja, parallel zu `13`, `14` | [x] `abe3dc1c` |
| | [13_unified_capability_registry_mcp_a2a.md](13_unified_capability_registry_mcp_a2a.md) | **Unified Capability-Registry** (MCP + A2A + M119 aus einer Quelle) | **Flash / DeepSeek OK** | Ja, parallel zu `12`, `14` | [x] `08f19639` |
| | [14_api_surface_pruning_and_gate_sync.md](14_api_surface_pruning_and_gate_sync.md) | `09-01/02/04` + Content-Machine-Abbau + CI-Null-Gate fixen | **Flash / DeepSeek OK** | **Nach `01`–`13`** (zieht Gate-Pins nach) | [x] `2ba2c888` |
| **Welle E — Tag 10+**<br>Kern-Architektur (Pro-Modell!) | [15_unified_guarded_dispatch_chokepoint.md](15_unified_guarded_dispatch_chokepoint.md) | `13-01` + `02-01` + `13-06` + `14-05` Zentrales `_guarded_dispatch()` | **NUR Pro / Sonnet / Opus** | Sequenziell | [x] `cd17883f` |
| | [16_health_gated_auto_rollback_and_main_slimming.md](16_health_gated_auto_rollback_and_main_slimming.md) | `10-01` + `09-Med` Health-Gated Auto-Rollback & `main.py` entkernen | **NUR Pro / Sonnet / Opus** | Sequenziell (als Abschluss) | [x] `426d3898` |

## Erwartete Reifegrad-Entwicklung
- **Start heute (`6ac27942`):** ~8,0 / 10
- **Nach Welle A + B (`01`–`08`):** ~8,4 / 10 (Policy-as-Code live, kein Truncation-Blindflug, alle Welle-1-Security-Lücken zu)
- **Nach Welle C + D (`09`–`14`):** ~8,7 / 10 (End-to-End-Tracing, 20-Case Golden-Set-Benchmark, Unified MCP/A2A Registry, saubere CI-Gates)
- **Nach Welle E (`15`–`16`):** ~9,0 / 10 (gehärtetes Produktionssystem mit zentralem Chokepoint, Auto-Rollback und entkerntem Einstiegspunkt)
