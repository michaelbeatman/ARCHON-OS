# Architektur-Budget 2026 — hartes Gate und Migrationsplan (D09 / W09)

> Stand der Nachmessung: 29.11.2026, HEAD `eb119389e0dfde6ffa1a7956afd954b050557c14`, Version v0.6.2.5.
> Grund: die ursprüngliche Tabelle beschrieb Monolithen, die am geprüften HEAD nicht mehr in dieser Größe existieren.
> Messung: `python scripts/check_arch_boundaries.py --root . --budget config/architecture_budget.json --report`.
> SSOT der Ratchets: `config/architecture_budget.json` (datiert, am HEAD nachgemessen).
> Gate: `scripts/check_arch_boundaries.py`. Negativtests: `tests/test_open_domain09_boundaries.py`.
> Soll: `audit_reports/00_SOLL_SPEC.md` §10; Befunde: `audit_reports/domain_09.md`
> (69 HIGH, 70/71/73 MED). Diese Datei ist ein Migrationsplan, kein Refactoring-Report.

## 1. Warum Budget statt Schein-Splitting

Am geprüften HEAD `eb119389` messen die ehemaligen Monolithen: `backend/erp_manager.py`
(309 LOC), `backend/workflow_dag_runner.py` (307), `backend/operations_calendar.py` (80),
`archon/core/delegation.py` (1859), `backend/content_machine.py` (2715), `backend/audit_log.py`
(2333), `archon/core/orchestration.py` (2101); dazu `core_dispatcher.py` (3744) und `main.py`
(2143 LOC, 355 `from archon.routers ...`-Importzeilen). Die historischen Audit-Werte vom HEAD `3b5eb764` sind ausdrücklich nicht als
Ist-Werte zu lesen.
Ein „Split“ durch Re-Exports würde die Grenze nur verdecken. Deshalb gilt: **keine
Monolithen in dieser Welle anfassen**, stattdessen ein Gate, das sofort rot wird, sobald
ein Modul wächst, eine Klasse mehr Methoden bekommt, ein neuer Passthrough-Handler,
ein neues `# type: ignore`, ein neuer MyPy-Fehler oder eine neue Importkante entsteht.

## 2. Gemessene Baseline (2026-11-28, HEAD 4bed7a06)

| Ratchet | Audit (3b5eb764) | Jetzt | Hartes Limit / Ziel |
|---|---:|---:|---|
| Module > 400 LOC | 5 Monolithen | 144 Module | 400 LOC/Modul; Bestand nur bis ratchetierter Zeilenzahl |
| Methoden > 30 pro Klasse | 42 / 59 | 2 Klassen | 30; Bestand nur bis ratchetierter Zahl |
| `main.py` Router-Imports | 355 | 355 | 40 neu / Ziel 0; kein Wachstum |
| `PassthroughBody`-Handler | 32 | 31 (nach F70) | 0 neu / Ziel 0 |
| Zyklische Modulpaare | 49 | 156 | 0 neu; 0 auf Modulebene (hart) |
| `# type: ignore` (TYPE_IGNORE-Ratchet, MyPy-Scope) | 274 | 432 Marker in 79 Dateien | 0 neu / Ziel 0 |
| MyPy-Full-Run-Fehler | nicht gemessen | 21 Fehler / 18 Keys / 527 Dateien | 0 neu; Abnahme erst bei 0 |

Die Zahlen sind mit demselben Gate neu erzeugt worden, der sie prüft
(`python scripts/check_arch_boundaries.py --report` bzw. `--emit-baseline`).
`config/architecture_budget.json` speichert pro Datei die exakte Zahl und das Datum;
ein Rückgang ist immer erlaubt (Ratchet), ein Anstieg nie. Die 49 Audit-Zyklen sind
nicht als „aktuell“ ausgegeben, sondern als historischer Stand dokumentiert — die
156 Paare sind die Realität am aktuellen HEAD. Während der Messung haben parallele
Wellen `backend/onboarding_wizard.py`, `backend/workflow_node_plugins.py` und
`core_dispatcher.py` verändert; die Baseline wurde danach erneut gemessen. Jede
weitere Änderung an diesen Dateien ist ab jetzt rot.

## 3. Was das Gate konkret erzwingt

1. **LOC/Methoden:** Dateien über 400 LOC bzw. Klassen über 30 Methoden brauchen einen
   datierten Allowlist-Eintrag. Wert überschritten ⇒ Exit 1 (`LOC growth` / `method growth`).
2. **`main.py`:** 355 Router-Imports sind eingefroren; jede zusätzliche Importzeile ⇒ Exit 1.
3. **Pydantic (70):** nur die 31 gelisteten Handler dürfen `PassthroughBody` nutzen.
   `PassthroughBody` bleibt bewusst `extra="allow"` — 31 Konsumenten würden sonst brechen;
   `archon/routers/_validated_body.py:20-22` ist daher unangetastet. Die beiden eigenen
   Endpunkte `archon/routers/autonomy_settings.py:99` (Model-Routing) und `:202`
   (Semantic Lookup) nutzen jetzt `ModelRoutingSaveRequest` / `SemanticLookupRequest`
   mit Pflichtfeldern und `extra="ignore"` über `TypedBody`. Fehlende Pflichtfelder ⇒ 422.
4. **MyPy (71):** CI führt einen Full-Run über 490 git-getrackte Dateien aus
   (`root/*.py`, `backend/`, `archon/`, `scripts/`, `tools/`, `utils/`). Exit-Code und
   Pretty-Output werden an `check_arch_boundaries.py --mypy-output ... --mypy-exit ...`
   übergeben. Neue Fehler (Key `Datei|Code|Meldungspräfix`, zählend) und ein abnormaler
   Exit ⇒ Exit 1. Das Ignore-Ratchet zählt pro Datei; neue Ignores ⇒ Exit 1.
5. **Zyklen (73):** AST-SCC über alle Importe (Modul- und Funktions-Ebene). Die 156
   gerichteten Paare sind datiert ratchetiert; jedes neue Paar ⇒ Exit 1. Auf Modulebene
   sind 0 Zyklen erlaubt — ein solcher ist immer rot, auch wenn das Paar funktionslokal
   gelistet ist.
6. **Negativtests:** `tests/test_open_domain09_boundaries.py` prüft jede dieser Regeln
   mit synthetischen Verstößen (rot vor Patch) und den echten Repo-Scan (grün nach Patch).

## 4. Migrationsplan (Etappen, jede mit eigenem Exit-Kriterium)

### Phase 1 — Budget inhibitieren (erledigt, 2026-11-28)
- Gate + datierte Baseline + Doku + Negativtests + CI-Schritte liegen vor.
- Exit-Kriterium: `python scripts/check_arch_boundaries.py --root . --budget config/architecture_budget.json`
  → Exit 0; Negativtests grün; Full-MyPy-Ratchet grün.

### Phase 2 — Grenzflächen zuerst (Ziel: 4 Wochen)
- `main.py`: 355 Re-Export-Importzeilen in `archon/routers/__init__.py` verlagern und
  Routen über `include_router` direkt registrieren; 9 eigene `@app`-Endpunkte
  (`main.py:1047` livez bis `:1759` healing) in bestehende Router.
  **Tabu in dieser Welle** — Handoff an den Owner von `main.py`.
  Exit-Kriterium: `router_imports_main` < 355 (Ratchet sinkt), danach ≤ 40.
- `archon/routers/context_help.py:232`: Schema auf `extra="ignore"` mit Pflichtfeldern;
  gehört Agent C, nur Handoff (siehe §5).
- Weitere 29 Passthrough-Handler einzeln auf `TypedBody`-Schemas umstellen; pro Endpunkt
  ein Negativtest (422 bei fehlendem Pflichtfeld, 200 bei unbekanntem Feld).
  Exit-Kriterium: `passthrough.count` sinkt monoton bis 0.

### Phase 3 — verbliebene God Objects (Stand 29.11.2026, HEAD `eb119389`)
Die drei ehemaligen ERP-/Kalender-/Runner-Monolithen sind zerlegt und keine Phase-3-Schritte mehr.

Verbleibender Handoff nach Abwärtsabhängigkeit, **nie** zwei Monolithen gleichzeitig:
1. `core_dispatcher.py` (3744 LOC) → Router-/Dispatch-Schichten trennen; Tabu in dieser Welle.
2. `backend/content_machine.py` (2715 LOC) → `Task → Workflow → Agent → Gate → Artefakt`; keine eigene Content-Domäne.
3. `backend/audit_log.py` (2333 LOC) → Audit-Sinks/Schema getrennt; Tabu.
4. `archon/core/orchestration.py` (2101 LOC) → Orchestrierungsfassaden; Tabu.
5. `archon/core/delegation.py` (1859 LOC) → Envelope/Validation/Fan-in in getrennte Module; Tabu.
Jede Etappe: LOC-Wert im Budget sinkt, `compileall`, `ruff`, gezielte Tests und Full-Run
müssen grün bleiben. Ein „Umzug“ nur per Re-Export zählt nicht.

### Phase 4 — Typ- und Zyklusschuld abbauen (laufend)
- 21 MyPy-Fehler einzeln beheben (Datei:Code-Liste liegt in `mypy_errors`); danach
  `mypy.ini:30` `disallow_untyped_defs` schrittweise für Produktiv-Namespaces auf True.
- 432 Ignore-Zeilen: pro Datei eine Zeile weniger, nie neue. 11 `= None # type: ignore[assignment]`
  auf `Optional[...]` umstellen (Belege `main.py:1153`, `backend/execution_receipt_ledger.py:204,289`).
- 196 Zyklen: funktionslokale Rückimporte in `if TYPE_CHECKING:`-Blöcke bzw. über
  `archon/core/provider_registry.py` auflösen; Belegkette `backend/audit_log.py:29` →
  `backend/db_paths.py:144` → `backend/db_consolidation.py:831` (tabu).
- Exit-Kriterium Phase 4: 0 neue Zyklen, 0 neue Ignores, 0 MyPy-Fehler.

## 5. Handoffs (nicht in diesem Besitz, nicht angefasst)

- `main.py:148,1047,1759` — 355 Router-Imports und 9 eigene Endpunkte; echter Split
  durch Owner der Kompositionswurzel. `main.py` ist in dieser Welle tabu.
- `backend/content_machine.py:1`, `backend/audit_log.py:29`, `archon/core/delegation.py:1`,
  `archon/core/orchestration.py:1`, `core_dispatcher.py:1` — verbliebene God Objects;
  tabu, nur Budget-Ratchet gesetzt. ERP/Kalender/Runner sind bereits zerlegt.
- `backend/audit_log.py:29`, `backend/db_paths.py:144`, `backend/db_consolidation.py:831`,
  `backend/trace_context.py:150`, `backend/otel_tracer.py:134` — Zykluskanten;
  `audit_log.py` und `db_paths.py` tabu. Entflechtung über Provider-Registry.
- `archon/routers/context_help.py:232` — Pydantic-Schema; gehört Agent C.
- `mypy.ini:30` — `disallow_untyped_defs = False` bleibt bewusst, bis Phase 4 die
  Produktiv-Namespaces einzeln öffnet; der neue Full-Run-Ratchet ersetzt den fehlenden
  Gate, nicht die Typpflicht.

## 6. Betrieb

```bash
# Architektur-Gate (lokal/CI, Exit 0 = grün)
.venv/Scripts/python.exe scripts/check_arch_boundaries.py --root . --budget config/architecture_budget.json

# Negativtests (müssen grün sein)
.ci_venv/Scripts/python.exe -m pytest tests/test_open_domain09_boundaries.py -q --disable-warnings

# MyPy-Full-Run + Ratchet (CI)
mypy --config-file mypy.ini <490 Dateien> > mypy_full.txt 2>&1; echo $? > mypy_full.exit
python scripts/check_arch_boundaries.py --root . --budget config/architecture_budget.json \
  --mypy-output mypy_full.txt --mypy-exit mypy_full.exit
```

Baseline aktualisieren darf nur, wer eine Verbesserung transparent dokumentiert:
`--emit-baseline` erzeugt Rohwerte; Datum, Head und Grund gehören in die JSON und in
dieses Dokument. Ein stilles ``--emit-baseline`` im CI ist nicht erlaubt.
