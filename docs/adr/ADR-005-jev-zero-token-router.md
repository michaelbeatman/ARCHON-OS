# ADR-005: 0-Token JEV-Router (Deterministische Intent-Vorfilterung)

- **Status:** Akzeptiert (v0.6.x → v1.0 Core)
- **Komponenten:** `jev_router.py` (`match_local_fast_path`, `classify_prompt`, `prune_tools`)
- **Marktvergleich:** Standard-Agenten senden selbst triviale Eingaben („Hallo“, „Danke“, Status-Pings) samt vollständigem System-Prompt und Tool-Katalog (oft 2.000–8.000 Input-Tokens) an das LLM.

## Entscheidung

Vor jedem LLM-Aufruf prüft `jev_router.match_local_fast_path(prompt)` eingehende Eingaben rein deterministisch (0 LLM-Tokens, kein Netzwerk-Call):
- Erkannte Fast-Path-Intents werden lokal im Mikrosekundenbereich beantwortet oder gezielt klassifiziert, ohne den gesamten System-Prompt und Tool-Schema-Overhead ans LLM zu schicken.
- Komplexe Anfragen passieren den Filter unverzögert an OmniRoute / das Zielmodell.

## Gemessene Verifikation (M138, 07.12.2026)

Ausführung: `python scripts/run_m138_governance_benchmarks.py`

| Metrik | Messwert |
|---|---|
| Geprüfte Prompts im Mix-Benchmark | **200 Prompts** |
| Deterministische 0-Token-Treffer (Fast-Path) | **25 Treffer (~8.750 eingesparte Tokens)** |
| Filter-Latenz (p50 / p95 / Mittelwert) | **0,0008 ms / 0,0013 ms / 0,0009 ms** (< 1,5 µs) |

## Konsequenzen

- **Positiv:** Sofortige Antwortzeit (< 1 ms) und 100 % Token-Ersparnis auf trivialen Eingaben bei faktisch null Overhead auf komplexen Prompts.
- **Trade-off:** Fast-Path-Regeln müssen konservativ bleiben, damit komplexe Rückfragen niemals fälschlich abgefangen werden.
