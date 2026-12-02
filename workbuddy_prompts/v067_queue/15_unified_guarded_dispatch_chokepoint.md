# WORKBUDDY PROMPT 15 — Zentraler `_guarded_dispatch()`-Chokepoint in `core_dispatcher.py`

> **ACHTUNG — MODELL-HINWEIS:**
> **NICHT mit einem Flash-/DeepSeek-Kleinmodell ausführen!**
> Dieser Prompt greift in `core_dispatcher.py` (4.164 LOC) ein. Bitte ausschließlich mit einem starken Reasoning-Modell (**Pro / Sonnet / Opus**) ausführen!

- **Welle:** Welle E (Tag 10+) | **Audit-IDs:** `13-01`, `02-01`, `13-06`, `14-05`
- **Reihenfolge:** Sequenziell, nach Abschluss von Welle A–D
- **Ziel-Repo (exakt):** `C:\.Antigravity-projekte\AgenticOS-2026` (NICHT `C:\Users\micha\ARCHON-OS-repo`)

## Harte Leitplanken
1. Pre-Flight: `git rev-parse --show-toplevel` muss `AgenticOS-2026` zeigen.
2. **Kein `git push`!** Nur lokaler Commit bei 100 % grünen Gates.
3. **LOC-Ratchet:** `core_dispatcher.py` steht auf Ratchet `4164` (`<= 4164` — Ziel ist **kleiner werden**, nicht größer!). Neue Chokepoint-Helfer nach `backend/dispatch_chokepoint.py` (`<= 220 LOC`, `--disallow-untyped-defs` sauber) auslagern.
4. PowerShell 5.1: kein `&&`, Python immer `.\.venv\Scripts\python.exe`.

## Pflicht-Lektüre vor dem Schreiben
1. `core_dispatcher.py` Zeilen 1900–1960 (Bandit-Modellwechsel nach Egress-Gate `02-01`).
2. `core_dispatcher.py` Zeilen 3040–3120 (die 3 ungeschützten Early-Return-Container-Zweige `hermes`/`odysseus`/`openclaw`, `13-01`).
3. `backend/agent_router.py` Zeilen 1735–1790 (Stream-Token-Reservierung `13-06`).
4. `backend/trajectory_budget.py` (`reserve_hop`, `settle_hop`, `reserve_tokens`).

## Aufgabe (Schritt für Schritt)
1. **Neues Modul `backend/dispatch_chokepoint.py` (`<= 220 LOC`):**
   - Zentralisiert die unveränderliche Invariante:
     `Egress-Check -> Trajectory/Hop-Reserve -> Budget-Reserve -> Execution (mit echtem Cancellation-Propagation) -> Settle/Release im finally`.
   - Kein Dispatch-Pfad darf noch vor `reserve_hop` / `reserve_tokens` frühzeitig mit `return` aussteigen (`13-01`).
2. **Fix `02-01` (Bandit nach Egress-Gate):**
   - Wenn der Bandit das Zielmodell in `core_dispatcher.py:1928-1935` umschreibt, muss das neue Zielmodell **erneut** gegen den Egress-Guard und die zulässige Modell-Allowlist geprüft werden (bei Ablehnung: beim vorher geprüften Modell bleiben oder fail-closed abbrechen).
3. **Fix `13-01` (Container-Zweige vereinheitlichen):**
   - Die 3 Zweige (`hermes`, `odysseus`, `openclaw`) laufen durch denselben Chokepoint (`reserve_hop`, Budget-Cap, `settle`), sodass auch eine künftige Profil-ID `hermes` niemals Guards abschalten kann.
4. **Fix `13-06` (Stream-Token-Reservierung):**
   - Statt blind pauschal 4096 Tokens zu reservieren ohne saubere Nachabrechnung: Reservierung dynamisch aus `max_tokens` (gedeckelt) und echtem `settle`/Release im `finally` des Streams.
5. **Tests in `tests/test_p15_guarded_dispatch_chokepoint.py`:**
   - Ein Profil mit ID `"hermes"` durchläuft nachweislich `reserve_hop` und bricht bei `DEPTH_EXCEEDED` / `CYCLE_DETECTED` ab.
   - Ein Bandit-Modellwechsel auf einen Cloud-Provider im Zero-Egress-Modus wird blockiert.
   - Stream-Abbruch gibt reserviertes Budget im `finally` frei.

## Pflicht-Verifikation (PowerShell 5.1)
```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_p15_guarded_dispatch_chokepoint.py tests/test_zero_egress_and_dispatch_audit.py tests/test_f3_welle_domain02_13.py -q
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy --disallow-untyped-defs backend/dispatch_chokepoint.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m mypy core_dispatcher.py backend/agent_router.py tests/test_p15_guarded_dispatch_chokepoint.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe -m ruff check backend/dispatch_chokepoint.py core_dispatcher.py backend/agent_router.py tests/test_p15_guarded_dispatch_chokepoint.py }
if ($LASTEXITCODE -eq 0) { .\.venv\Scripts\python.exe scripts/check_arch_boundaries.py }
```

## Abschluss
Lokaler Commit (KEIN `git push`):
`git commit -m "refactor(dispatch): Zentraler _guarded_dispatch Chokepoint & Bandit-Re-Check (13-01/06, 02-01)"`
