# ADR-003: Signierte Tool-Warrants & Passkey-HITL-Freigaben

- **Status:** Akzeptiert (v0.6.x → v1.0 Core)
- **Komponenten:** `backend/tool_warrants.py`, `backend/tool_runtime.py`, `backend/passkey_hitl.py`
- **Marktvergleich:** Standard-Agenten-Frameworks übergeben Tools statisch im Prompt oder über globale API-Keys. Prompt-Injection im Kontext kann dadurch beliebige privilegierte Tools auslösen.

## Entscheidung

Privilegierte Werkzeuge (`pay`, `mcp__*`, Schreib-/System-Tools) erfordern am zentralen `tool_runtime.py`-Chokepoint einen kurzlebigen, kryptografisch signierten **Tool-Warrant** (`issue_warrant` / `verify_warrant_for_call`), gebunden an:
- **Session-ID** (kein Replay in fremden Sessions),
- **erlaubte Tool-Allowlist** (kein Scope-Ausbruch),
- **TTL** (automatischer Ablauf),
- **HMAC-Signatur** (Manipulation sofort erkennbar).

Kritische Kategorien (Zahlungen, Budget-Überschreitungen, destruktive Eingriffe) werden zusätzlich über **WebAuthn/Passkey-HITL** (`backend/passkey_hitl.py`) an menschliche Einmal-Freigaben gekoppelt.

## Gemessene Verifikation (M138, 07.12.2026)

Ausführung: `python scripts/run_m138_governance_benchmarks.py`

| Metrik | Messwert |
|---|---|
| Gültige Warrant-Verifikationen | **200 / 200 akzeptiert (100 %)** |
| Negativtests (falsches Tool, falsche Session, abgelaufene TTL, manipulierte Signatur) | **4 / 4 abgelehnt (100 %)** |
| Verifikations-Latenz (p50 / p95) | **0,0205 ms / 0,0306 ms** (~20 µs) |

## Konsequenzen

- **Positiv:** Kryptografische Durchsetzung von Least-Privilege pro Session bei faktisch null Latenz-Overhead (~0,02 ms).
- **Trade-off:** Delegierende Agenten müssen Warrants explizit ausstellen und weiterreichen.
