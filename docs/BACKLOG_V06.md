# BACKLOG v0.6.0 — Langzeit-/Infrastruktur-Tickets

**Stand:** 30.11.2026 · **Quelle:** `audit_reports/RUNTIME_SUITE_REPORT.md` §4 (belegte Coverage-Lücken) und §7 (Ausblick v0.6.0).
**Regel:** Diese Tickets sind NICHT in der aktuellen Welle umgesetzt. Sie verlangen echte Infrastruktur-/Zeit-Injektion und bleiben deshalb außerhalb des chirurgischen Test-Nachschlags. Keine Gate-Lockerung, keine Productivity-Änderung ohne eigene Freigabe.

| ID | Titel | Domäne | Priorität | Status |
|---|---|---|---|---|
| BL-V06-001 | SIGKILL/OOM mitten in der Transaktion | Crash-Recovery | P1 | OFFEN |
| BL-V06-002 | 1200-s-Watcherloop E2E (`_watch_delegated_task`) | Orchestrierung | P1 | OFFEN |
| BL-V06-003 | Symlink-/Junction-Escape-Test statt Windows-Skip | Zero-Trust | P2 | OFFEN |

---

## BL-V06-001 — SIGKILL/OOM mitten in der Transaktion

- **Domäne:** Crash-Recovery · **Priorität:** P1 · **Status:** OFFEN
- **Beleg der Lücke:** `RUNTIME_SUITE_REPORT.md` §4: „Echter SIGKILL/OOM mitten in der Transaktion nicht simulierbar"; Suite 04 prüft Atomarität nur über kontrollierte Crash-Injektion (`os.replace`).
- **Problem:** Die bestehenden Atomic-Write-/Settlement-Tests simulieren Exceptions im selben Prozess. Damit ist nicht bewiesen, dass ein hart getöteter Prozess zwischen DB-Commit und Vault-/Anker-Schreibvorgang keine halben Artefakte und keinen residualen Budget-Verbrauch hinterlässt.
- **Scope (vorgeschlagen):** separateKind-Prozesse gegen `tmp_path`-DB + `tmp_path`-Vault, Kill nach deterministischem Barrier-Signal, anschließend Recovery-Lauf und Chain-/Ledger-Check. Produktiv-Container und echte Archive bleiben tabu.
- **Exit-Kriterium:** 0 halb geschriebene Dateien, 0 residuale Reservierungen, `verify_integrity()['valid'] is True` nach dem Recovery, reproduzierbar über N Läufe.
- **Abhängigkeiten:** BL-V06-002 (Time-Steuerung hilft beim Wiedereintritt), eigene Freigabe für neue Prozess-Fixtures.

## BL-V06-002 — 1200-s-Watcherloop E2E

- **Domäne:** Orchestrierung / State-Machine · **Priorität:** P1 · **Status:** OFFEN
- **Beleg der Lücke:** `RUNTIME_SUITE_REPORT.md` §4: „`_watch_delegated_task`-Hauptloop (1200 s) nicht E2E"; Zombie-Reset (>6 h) und vollständiges Container-DDL nicht ausgelöst.
- **Problem:** Der Watchdog erkennt hängende Delegationen zeitbasiert. Solange die 1200-s-Schwelle nicht kontrolliert überschritten wird, sind Timeout-Klassifikation, Re-Spawn-Sperre und HITL-Eskalation nur als Bausteine, nicht als Ablauf geprüft.
- **Scope (vorgeschlagen):** injizierbare Clock/Intervall-SSOT im Testpfad (kein `time.sleep(1200)`), `tmp_path`-Kanban-/Mission-Control-Store, Zombie-Cutoff bei >6 h, Beobachtung des HITL-Kanals. Kein echter Container-Neustart ohne Freigabe.
- **Exit-Kriterium:** deterministischer Übergang `running → timed_out → terminal`, genau 1 HITL-Eskalation, kein Re-Spawn, Ablauf in <5 s Wandzeit.
- **Abhängigkeiten:** BL-V06-001 für Kill-/Wiedereintrittsfälle.

## BL-V06-003 — Symlink-/Junction-Escape-Test statt Windows-Skip

- **Domäne:** Zero-Trust · **Priorität:** P2 · **Status:** OFFEN
- **Beleg der Lücke:** `RUNTIME_SUITE_REPORT.md` §4: „Symlink-Escape-Test geskippt (Windows: keine `SeCreateSymbolicLinkPrivilege`)"; positiver Install-Pfad (pip/npm) und Vault-Edit-Route offen.
- **Problem:** Suite 06 beweist `..`-Traversal und absolute Pfade, aber nicht den Fall, dass ein erlaubter Workspace-Pfad über einen Symlink/Junction nach außen zeigt. Auf diesem Host wird der Fall übersprungen, nicht bestanden.
- **Scope (vorgeschlagen):** `#pragma: allowlist` nur mit begründeter Umgebungsprüfung — entweder Windows Developer Mode / Admin-Konsole mit `SeCreateSymbolicLinkPrivilege` oder NTFS-Junction über `mklink /J` in `tmp_path`. Zusätzlich Vault-Edit-Route und NUL-Level-FS-Test.
- **Exit-Kriterium:** 0 Skip bei vorhandener Privilegierung, `traversal_denied` für Symlink-Ziel außerhalb des Workspace, positiver Install-Pfad ebenfalls grün. Ohne Privilegierung bleibt der Test explizit `skip` mit Grund — kein stilles XPASS.
- **Abhängigkeiten:** eigene Freigabe für Developer Mode / junction-Erzeugung auf dem Host.
