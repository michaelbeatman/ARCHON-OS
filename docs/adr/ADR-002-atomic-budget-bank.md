# ADR-002: Atomare BudgetBank (`reserve → settle/release`) vor LLM-Dispatch

- **Status:** Akzeptiert (v0.6.x → v1.0 Core)
- **Komponenten:** `backend/role_budget_engine.py` (`BudgetBank`), `backend/cost_estimator.py`
- **Marktvergleich:** Marktübliche Gateways (LiteLLM, Portkey, Kong) zählen Tokens typischerweise **nach** dem API-Aufruf. Bei parallelen Agenten-Fan-Outs entstehen Race Conditions, durch die Tages- oder Task-Budgets unbemerkt überschritten werden.

## Entscheidung

Jeder LLM-Aufruf durchläuft ein transaktionales Zwei-Phasen-Budget-Protokoll in SQLite WAL:
1. **`reserve(...)` vor Dispatch:** Reserviert geschätzte Tokens und Kosten atomar. Unregistrierte Tasks ohne hinterlegtes Ticket-Cap werden fail-closed mit `TASK_BUDGET_NOT_REGISTERED` abgewiesen.
2. **`settle(...)` nach Antwort:** Verrechnet den realen Verbrauch idempotent (`idempotency_key`) gegen die Reservierung.
3. **`release(...)` bei Abbruch/Fehler:** Gibt ungenutztes Budget sofort wieder frei.

## Gemessene Verifikation (M138, 07.12.2026)

Ausführung: `python scripts/run_m138_governance_benchmarks.py`

| Metrik | Messwert |
|---|---|
| Atomare `reserve → settle`-Zyklen | **30 / 30 erfolgreich (100 %)** |
| Fail-Closed-Block bei unregistriertem Task (`TASK_BUDGET_NOT_REGISTERED`) | **Verifiziert (`true`)** |
| Budget-Freigabe via `release()` bei Abbruch | **Verifiziert (`true`)** |
| Latenz pro vollständigem `reserve + settle`-Zyklus (p50 / p95) | **31,06 ms / 40,88 ms** |

## Konsequenzen

- **Positiv:** Keine unkontrollierten Kosten-Spitzen durch parallele Subagenten oder Endlosschleifen.
- **Trade-off:** ~31 ms SQLite-Transaktions-Overhead pro LLM-Dispatch (vernachlässigbar gegenüber 1.000–15.000 ms LLM-Antwortzeit).
