# ADR-004: Effect-Ledger (`PENDING → COMMITTED/FAILED/UNKNOWN`) & Crash-Recovery

- **Status:** Akzeptiert (v0.6.x → v1.0 Core)
- **Komponenten:** `backend/event_mesh.py` (`EffectLedger`), `backend/idempotency_guard.py`, `backend/dead_letter_queue.py`
- **Marktvergleich:** Klassische Agenten-Loops führen Seiteneffekte (E-Mails, Webhooks, Datei-Writes) „fire-and-forget“ aus. Stürzt ein Worker mitten im Call ab, führt ein Retry zu doppelten E-Mails oder korrupten Zuständen.

## Entscheidung

Jeder mutierende Seiteneffekt wird vor Ausführung über einen deterministischen `idempotency_key` im **Effect-Ledger** reserviert:
1. **`reserve(...)`:** Erstaufruf liefert `status: "reserved"` (`PENDING`); identische Folgeaufrufe liefern `status: "existing"` und blockieren Doppel-Ausführungen.
2. **`mark_unknown(...)` bei Crash/Timeout:** Markiert unsichere Ausgänge explizit als `UNKNOWN` statt blind neu zu starten.
3. **`list_unresolved()` → `reconcile(...)`:** Erzwingt explizite Klärung (`COMMITTED` oder `FAILED`). Nach `COMMITTED` liefert `can_retry(key) == False`.

## Gemessene Verifikation (M138, 07.12.2026)

Ausführung: `python scripts/run_m138_governance_benchmarks.py`

| Metrik | Messwert |
|---|---|
| Idempotenz-Duplikate blockiert | **25 / 25 blockiert (100 %)** |
| Simulierte Worker-Crashes (`UNKNOWN → list_unresolved → reconcile → COMMITTED`) | **25 / 25 verifiziert (100 %)** |
| Latenz für kompletten Reserve+Dup+Crash+Reconcile-Zyklus (p50 / p95) | **25,51 ms / 36,65 ms** |

## Konsequenzen

- **Positiv:** Verlässliche Exactly-Once-Semantik für externe Seiteneffekte ohne externes Temporal/Kafka-Cluster.
- **Trade-off:** Zusätzlicher SQLite-State und Reconciliation-Schritt bei echten Worker-Abstürzen.
