# Cost & Token Guard (Core-Hook)

Überwacht das tägliche LLM-Budget über alle Agenten-Profile hinweg direkt am Kernel-Hook `on_task_completed`.

## Funktionen
- Echtzeit-Erfassung kumulierter Token-Kosten pro Tag
- Konfigurierbare Warnschwelle (`alert_threshold_percent`)
- Optionaler Hard-Block bei Budget-Überschreitung (`block_on_exceeded`)
- Stellt Agenten das Tool `check_token_budget` bereit

## Architektur
Läuft in-process über die `core_hook`-Bridge (`archon.guard.cost_guard`) ohne Subprozess-Latenz.
