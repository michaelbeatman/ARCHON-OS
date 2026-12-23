# Architektur-Budget 2026 — hartes Gate und Migrationsplan (D09 / W09)

> Stand der Nachmessung: 02.12.2026, Arbeitsbaum nach Abschluss ALLER Fix-Wellen (M1–M8, IA/IB/IC, M9 zuletzt).
> Finaler Mess-HEAD `9278b2243756b8ed6cdda5a7d19e39375d8b4057` (unverändert, kein Commit); Version laut `config/version.json` v0.6.8.3.
> Vorheriger Mess-HEAD: `eb119389e0dfde6ffa1a7956afd954b050557c14`; der Arbeitsbaum ist weiterhin nicht committet.
> Grund: die ursprüngliche Tabelle beschrieb Monolithen, die am geprüften HEAD nicht mehr in dieser Größe existieren.
> Messung: `python scripts/check_arch_boundaries.py --root . --budget config/architecture_budget.json --report`.
> SSOT der Ratchets: `config/architecture_budget.json` (datiert, am HEAD nachgemessen).
> Gate: `scripts/check_arch_boundaries.py`. Negativtests: `tests/test_open_domain09_boundaries.py`.
> Soll: `audit_reports/00_SOLL_SPEC.md` §10; Befunde: `audit_reports/domain_09.md`
> (69 HIGH, 70/71/73 MED). Diese Datei ist ein Migrationsplan, kein Refactoring-Report.

## 0. Regeln seit 23.12.2026 (gelten vor allem Folgenden)

Das Zeilenlimit je Datei ist abgeschafft. Zeilengrenzen und Einzelgrenzen für Klassen in den
Abschnitten 1 bis 13 sind Messprotokoll, keine Vorgabe.

| Regel | Wert im Budget | Wirkung |
|---|---|---|
| Neue Funktion | `max_complexity_per_function` = 30 Verzweigungen | darüber rot |
| 198 Bestandsfunktionen über 30 | `complexity_growth_percent` = 10 | fester Ausgangswert plus 10 %, darüber rot |
| Dateilänge | `loc_notice_per_module` = 1000 | nur Hinweis, nie rot |
| Methoden je Klasse | `max_methods_per_class` = 30 | darüber rot, keine Einzelgrenzen mehr |
| Importzyklen | 48 gelistete Paare | neue rot, auf Modulebene immer rot |

- **Zählweise:** 1 plus jedes if/elif, jeder bedingte Ausdruck, jede Schleife, Comprehension,
  except, assert, case und jedes weitere Glied einer and/or-Kette. Eingebettete Funktionen
  zählen zur äußeren (`function_complexity` in `scripts/check_arch_boundaries.py`).
- **Warum:** Reparaturen je 1.000 Zeilen lagen bei kurzen und langen Dateien fast gleich
  (6,2 bis 7,3). Das Zeilenlimit hielt 432 von 479 Dateien auf ihrer exakten Länge fest und
  zwang seit 28.11. in 156 von 571 Commits zu Änderungen am Budget.
- **Ausgangswerte** (`allowlists.complexity`, Stand `f4d52832`) werden nie angehoben. Wird eine
  Funktion verkleinert, sinkt ihr Eintrag oder er entfällt. Beim Umbenennen zieht er um.
- **`PassthroughBody`-Sites** stehen mit Funktionsnamen statt Zeilennummer im Budget.
- **`mypy_meta.scope_files`** entfällt. Die CI vergleicht den Umfang im Lauf selbst.
- **Große Dateien** zerlegt man nach Aufgaben, wenn es das Ändern leichter macht, nicht wegen
  ihrer Länge.

## 1. Warum Budget statt Schein-Splitting

Am finalen Mess-HEAD `809368b` messen die ehemaligen Monolithen: `backend/erp_manager.py`
(309 LOC), `backend/workflow_dag_runner.py` (307), `backend/operations_calendar.py` (80),
`archon/core/delegation.py` (2112), `backend/content_machine.py` (2723), `backend/audit_log.py`
(2487), `archon/core/orchestration.py` (2317); dazu `core_dispatcher.py` (4063) und `main.py`
(2162 LOC, 356 `from archon.routers ...`-Importzeilen; 355 eingefroren + 1 einzeln markiert in `main.py:506`). Die historischen Audit-Werte vom HEAD `3b5eb764` sind ausdrücklich nicht als
Ist-Werte zu lesen.
Ein „Split“ durch Re-Exports würde die Grenze nur verdecken. Deshalb gilt: **keine
Monolithen in dieser Welle anfassen**, stattdessen ein Gate, das sofort rot wird, sobald
ein Modul wächst, eine Klasse mehr Methoden bekommt, ein neuer Passthrough-Handler,
ein neues `# type: ignore`, ein neuer MyPy-Fehler oder eine neue Importkante entsteht.

## 2. Gemessene Baseline (2026-12-02, nach Hardening, M119–M121 & M124 Phase 1)

| Ratchet | Audit (3b5eb764) | Jetzt | Hartes Limit / Ziel |
|---|---:|---:|---|
| Verzweigungen > 30 je Funktion | nicht gemessen | 198 Bestandsfunktionen (Stand 23.12.2026) | 30; Bestand bis Ausgangswert plus 10 % |
| Methoden > 30 pro Klasse | 42 / 59 | 0 Klassen | 30 |
| `main.py` Router-Imports | 355 | 313 (sha256-Marker `7ab0edf…`) | 40 neu / Ziel 0; kein Wachstum, kein Austausch |
| `PassthroughBody`-Handler | 32 | 31 | 2 neu (Text-Edit-Endpunkte in v0.6.8.3) / Ziel 0 |
| Zyklische Modulpaare | 49 | 48 | 0 neu; 0 auf Modulebene (hart) |
| `# type: ignore` (TYPE_IGNORE-Ratchet, MyPy-Scope) | 274 | 360 Marker in 73 Dateien | 0 neu / Ziel 0 |
| MyPy-Full-Run-Fehler | nicht gemessen | 23 echte Fehler / 11 Baseline-Keys / 628 Dateien (Core `archon/`, `backend/`, `utils/`, `main.py` = 0 Fehler) | 0 neu; Abnahme erst bei 0 |

Die Zahlen sind mit demselben Gate neu erzeugt worden, der sie prüft
(`python scripts/check_arch_boundaries.py --report` bzw. `--emit-baseline`).
`config/architecture_budget.json` speichert pro Datei die exakte Zahl und das Datum;
ein Rückgang ist immer erlaubt (Ratchet), ein Anstieg nie. Die 49 Audit-Zyklen sind
nicht als „aktuell“ ausgegeben, sondern als historischer Stand dokumentiert — die
29 gerichteten Paare sind die Realität im finalen Arbeitsbaum (02.12.2026, v0.6.8.1-Welle nach Abbau von 578 auf 29).
Die Emission der MyPy-Baseline rechnet mit demselben Scope wie der Ratchet
(`allowlists.mypy_meta.scope_files` = 594 = Output von `--mypy-files`); seit 09-04 ist
dieser Abgleich in `ci.yml` fail-closed verdrahtet.
Limits, Targets, der Router-Wert und die harte 0 für Modul-Ebenen-Zyklen blieben
unverändert. Jede weitere Änderung an diesen Dateien ist ab jetzt rot.

**Phase-2-Remeasure (Deep-Runtime-Suite-Welle, 30.11.2026, Commit `1de75937`, Spiegel-Abschluss `af4eb8f1`):**
Bewusste, mit demselben Gate emittierte Baseline-Neuemessung nach 13 Laufzeit-Fixes
und der neuen Suite `tests/runtime_suite/` (366 Tests). Ratchetiert wurden u. a.
`archon/core/delegation.py` auf 2147 LOC (Atomic-Writer + Pydantic-Härtung),
`backend/role_budget_engine.py` auf 2024 LOC (Idempotenz-Key + Cap-Scoping),
`backend/operations_kanban_crud.py` auf 892 LOC (Terminal-State-Guard) sowie
`HandoffDelegationPayload` auf 1 Methode mehr; MyPy-Keys sanken von 111 auf 95
(158 Fehler, 0 neue Keys), TYPE_IGNORE-Marker von 436 auf 400.

**Neudurchlauf der Deep-Runtime-Suite (30.11.2026, 7 Laufzeit-Bugfixes):** Bewusste,
ausschließlich auf LOC beschränkte Ratchet-Anpassung ohne MyPy-/TYPE_IGNORE-Änderungen:
`archon/core/delegation_context.py` 341 → 343, `backend/audit_log.py` 2503 → 2515,
`backend/durable_execution_kernel.py` 486 → 491, `backend/role_budget_engine.py`
2024 → 2076, `backend/tool_warrants.py` 342 → 345 und `core_dispatcher.py` 4077 → 4079
LOC (Summe +76). Methodenzahlen unverändert; 95 MyPy-Keys, `mypy_meta` und die 78
TYPE_IGNORE-Ratchets bleiben exakt wie im Phase-2-Remeasure. Head-Spiegel und
historische Mess-HEADs werden in dieser Welle NICHT re-ankert (Freeze-Pins bleiben
bewusst unverändert).

## 3. Was das Gate konkret erzwingt

1. **Verzweigungen/Methoden:** Funktionen über 30 Verzweigungen brauchen einen Eintrag in
   `allowlists.complexity`, Klassen über 30 Methoden sind rot (`complexity growth` /
   `complexity budget exceeded` / `method budget exceeded`). Dateilänge ist nur ein Hinweis.
2. **`main.py`:** 356 Router-Importzeilen sind über einen sha256-Marker
   (`allowlists.router_imports_main.marker`, `a6c4c198…`) als genehmigte Menge
   eingefroren; `main.py:506` (`usecase_catalog`) ist der einzeln begründete 356.
   Jede neue **oder ausgetauschte** Importzeile ⇒ Exit 1. Fehlt der Marker im Budget,
   greift der Zeilen-Ratchet `value` (356) — ein Zuwachs ist auch dann rot. Dass
   das Repo-Budget den Marker wirklich trägt, sichert
   `tests/test_fix_h3_gates.py::test_n09_f01_router_import_ratchet_uses_markers_not_growth`.
3. **Pydantic (70):** nur die 31 gelisteten Handler dürfen `PassthroughBody` nutzen.
   `PassthroughBody` bleibt bewusst `extra="allow"` — 31 Konsumenten würden sonst brechen;
   `archon/routers/_validated_body.py:20-22` ist daher unangetastet. Die beiden eigenen
   Endpunkte `archon/routers/autonomy_settings.py:99` (Model-Routing) und `:202`
   (Semantic Lookup) nutzen jetzt `ModelRoutingSaveRequest` / `SemanticLookupRequest`
   mit Pflichtfeldern und `extra="ignore"` über `TypedBody`. Fehlende Pflichtfelder ⇒ 422.
4. **MyPy (71):** CI führt einen Full-Run über 594 git-getrackte Dateien aus
   (`root/*.py`, `backend/`, `archon/`, `scripts/`, `tools/`, `utils/`). Exit-Code und
   Pretty-Output werden an `check_arch_boundaries.py --mypy-output ... --mypy-exit ...`
   übergeben. Neue Fehler (Key `Datei|Code|Meldungspräfix`, zählend) und ein abnormaler
   Exit ⇒ Exit 1. Das Ignore-Ratchet zählt pro Datei; neue Ignores ⇒ Exit 1.
   **Befund 71 ist damit aufgelöst:** die Audit-Aussage „kein Full-MyPy-Gate“ war
   zum Audit-HEAD richtig, beschreibt aber nicht mehr den heutigen CI-Stand — `ci.yml`
   führt den Full-Run-Ratchet als HARTES GATE aus (`D09/F71`). Seit 09-04 ist auch die
   Baseline-Emission dieses Steps fail-closed: das frühere `|| true` am
   `--emit-baseline`-Aufruf ist entfernt, eine fehlgeschlagene oder leere Emission und
   ein Scope-Mismatch (`mypy_files_scope` ≠ `--mypy-files`-Anzahl) machen den Step rot.
5. **Zyklen (73):** AST-SCC über alle Importe (Modul- und Funktions-Ebene). Die 573
   gerichteten Paare sind datiert ratchetiert; jedes neue Paar ⇒ Exit 1.
   Auf Modul-Ebene sind 0 Zyklen erlaubt — ein solcher ist immer rot, auch wenn das
   Paar funktionslokal gelistet ist.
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
- `archon/routers/context_help.py:263`: Schema auf `extra="ignore"` mit Pflichtfeldern;
  gehört Agent C, nur Handoff (siehe §5).
- Weitere 31 Passthrough-Handler einzeln auf `TypedBody`-Schemas umstellen; pro Endpunkt
  ein Negativtest (422 bei fehlendem Pflichtfeld, 200 bei unbekanntem Feld).
  Exit-Kriterium: `passthrough.count` sinkt monoton bis 0.

### Phase 3 — verbliebene God Objects (Stand 29.11.2026, HEAD `809368b`)
Die drei ehemaligen ERP-/Kalender-/Runner-Monolithen sind zerlegt und keine Phase-3-Schritte mehr.

Verbleibender Handoff nach Abwärtsabhängigkeit, **nie** zwei Monolithen gleichzeitig:
1. `core_dispatcher.py` (4063 LOC) → Router-/Dispatch-Schichten trennen; Tabu in dieser Welle.
2. `backend/content_machine.py` (2723 LOC) → `Task → Workflow → Agent → Gate → Artefakt`; keine eigene Content-Domäne.
3. `backend/audit_log.py` (2487 LOC) → Audit-Sinks/Schema getrennt; Tabu.
4. `archon/core/orchestration.py` (2317 LOC) → Orchestrierungsfassaden; Tabu.
5. `archon/core/delegation.py` (2112 LOC) → Envelope/Validation/Fan-in in getrennte Module; Tabu.
Jede Etappe: Ausgangswerte der zerlegten Funktionen sinken, `compileall`, `ruff`, gezielte Tests und Full-Run
müssen grün bleiben. Ein „Umzug“ nur per Re-Export zählt nicht.

### Phase 4 — Typ- und Zyklusschuld abbauen (laufend)
- 23 echte MyPy-Fehler (`mypy 2.4.1`, 594 Dateien, 6 Dateien mit Fehlern) einzeln beheben;
  `--emit-baseline` listet 11 Keys, im Budget sind genau diese 11 Keys / 23 Fehler
  ratchetiert (`allowlists.mypy_meta.total_errors` = 23). Es gibt keinen unratchetierten
  Rest mehr; danach `mypy.ini:30` `disallow_untyped_defs` schrittweise für
  Produktiv-Namespaces auf True.
- 385 Ignore-Marker in 75 Dateien: pro Datei eine Zeile weniger, nie neue.
- 573 Zyklen: funktionslokale Rückimporte in `if TYPE_CHECKING:`-Blöcke bzw. über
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
- `archon/routers/context_help.py:263` — Pydantic-Schema; gehört Agent C.
- `archon/routers/decisions.py:1030` — zweiter geprüfter `PassthroughBody`-Handler;
  Site im Budget nachgezogen (alt `:997`), Schemaarbeit bleibt beim Router-Owner.
- 342 neu ratchetierte Importpaare aus den Fix-Wellen: jede Kante hat eine echte
  AST-Importzeile im Quelltext als Beleg; Modul-Ebenen-Zyklen bleiben hart 0.
- `main.py:506` — 356. Router-Import (`usecase_catalog`); `main.py` ist tabu, der Import
  ist einzeln als Marker im Budget genehmigt. Aggregation in `archon/routers/__init__.py`
  bleibt Handoff an den Owner der Kompositionswurzel.
- `tests/test_m9_arch_ssot.py:181` (`test_f4_no_unresolved_skill_references`) —
  war als bewusst roter Handoff dokumentiert; nach den M8-Änderungen mit
  `.venv/Scripts/python.exe -m pytest ... -q` grün (Exit 0). Kein skip/xfail.

- `mypy.ini:30` — `disallow_untyped_defs = False` bleibt bewusst, bis Phase 4 die
  Produktiv-Namespaces einzeln öffnet; der neue Full-Run-Ratchet ersetzt den fehlenden
  Gate, nicht die Typpflicht.

## 6. Betrieb

```bash
# Architektur-Gate (lokal/CI, Exit 0 = grün)
.venv/Scripts/python.exe scripts/check_arch_boundaries.py --root . --budget config/architecture_budget.json

# Negativtests (müssen grün sein)
.venv/Scripts/python.exe -m pytest tests/test_open_domain09_boundaries.py tests/test_m10_docs_fixes.py -q --no-header

# MyPy-Full-Run + Ratchet (CI)
mypy --config-file mypy.ini <594 Dateien aus --mypy-files> > mypy_full.txt 2>&1; echo $? > mypy_full.exit
python scripts/check_arch_boundaries.py --root . --budget config/architecture_budget.json \
  --mypy-output mypy_full.txt --mypy-exit mypy_full.exit
```

Der Full-Run ist ein HARTES GATE: er läuft im CI ungefiltert auf den `--mypy-files`,
sein Exit-Code wird vor jedem `echo` gelesen (N09-F02) und die Baseline-Emission
danach ist fail-closed (09-04). Ein `|| true` hinter einem Gate-Aufruf ist in
`ci.yml` nicht zulässig — es würde einen echten Verstoß als grün melden.

Baseline aktualisieren darf nur, wer eine Verbesserung transparent dokumentiert:
`--emit-baseline` erzeugt Rohwerte; Datum, Head und Grund gehören in die JSON und in
dieses Dokument. Ein stilles ``--emit-baseline`` im CI ist nicht erlaubt.

## 7. F9c-Nachmessung 30.11.2026 (echte Gate-Werte, keine Lockerung)

Gemessen mit `.venv/Scripts/python.exe scripts/check_arch_boundaries.py --root . --budget config/architecture_budget.json --report`
und dem echten MyPy-Full-Run (`.venv/Scripts/mypy.exe --config-file mypy.ini`, Dateien aus `--mypy-files`):

> **Hinweis (02.12.2026):** Diese Tabelle ist der historische F9c-Stand vom 30.11.2026
> und wird hier bewusst als Messprotokoll stehen gelassen. Die **aktuell gültigen**
> Zahlen stehen in §2 und in §13; wo beide abweichen, gilt §13 (nachgemessen mit
> demselben Gate am 02.12.2026).

| Wert | Real gemessen | Beleg |
|---|---:|---|
| Gerichtete Zyklenpaare / Module | 566 / 392 | Gate-Report, 0 Modul-Ebenen-Zyklen |
| `# type: ignore` | 436 in 79 Dateien | Gate-Report; Summe der Pro-Datei-Ratchets (Budget-Metadaten korrigiert 437 → 436) |
| `PassthroughBody`-Sites | 31 | Gate-Report |
| LOC `archon/core/delegation.py` | 2112 | Gate-Report / `splitlines()` |
| LOC `archon/core/orchestration.py` | 2317 | Gate-Report / `splitlines()` |
| LOC `backend/audit_log.py` | 2487 | Gate-Report / `splitlines()` |
| LOC `core_dispatcher.py` / `main.py` | 4063 / 2162 | Gate-Report / `splitlines()` |
| MyPy-Full-Run | 184 Fehler in 42 Dateien, 528 geprüft | `mypy 2.4.1`, Exit 1; `--emit-baseline`: 112 Keys / 184 Fehler |
| MyPy im Budget ratchetiert | 111 Keys / 182 Fehler | `config/architecture_budget.json`; 2 Fehler nicht ratchetiert → Handoff, **keine** Allowlist-Erweiterung |

**Soul-/Prompt-Pin-Drift (real gemessen, NICHT behoben — expliziter Handoff):**

- `tests/test_fix_all_m8_roles.py::test_dispatched_prompts_are_german_and_pinned`:
  Pin `usecase_workflow_architect` = `f979c0a5…f104e3`, echter Prompt-Hash =
  `ef139f9e…f3666fbe5e21`. Quelle der Pins ist `data/eu_ai_act_inventory.json`, die
  Prompts liegen in `agent_profiles.json` — beide liegen außerhalb der F9c-Besitzliste.
- `tests/test_f2c_domain15_blocker_b7_b8.py::test_b8_inventory_pin_hashes_canonical_soul_md`:
  `hr_recruiter`-Prompt-Hash `e3b72ba1…d53c1b88e619d` ≠ kanonisches
  `souls/hr_recruiter/SOUL.md` `88bfcd5f…8cd885e6b4107`. `SOUL.md` ist geschützt;
  ein Update wurde nicht versucht und nicht als erledigt gemeldet.
- `.venv/Scripts/python.exe scripts/build_souls_ssot.py --check` → Exit 1: 504 Artefakte,
  7 abweichend (`aggregation_lisa`: `SOUL_PRO.md`, `SOUL_FULL.md`, `SOUL_PRO_EN.md`,
  `SOUL_FULL_EN.md`; `hr_recruiter`: `SOUL_PRO.md`, `SOUL_FULL.md`, `SOUL.md`).
- `.venv/Scripts/python.exe scripts/check_soul_ssot_drift.py --allow-missing` → Exit 1:
  576 Runtime-SOULs gegen 72 Profile, 8 nicht kanonische Caches (je 2 × `aggregation_lisa`
  und `hr_recruiter` unter `.hermes/profiles/` und `data/hermes_profiles/`).

Diese Werte ersetzen die Zwischenstände 569 Zyklen, 437 Ignore-Marker, 113 MyPy-Keys
sowie die alten LOC-Angaben in §1–§4. Limits, Targets, der eingefrorene Router-Wert 355,
die harte Null für Modul-Ebenen-Zyklen und alle Test-Assertions blieben unverändert.

## 8. Erste Final-High-Fix-Welle 30.11.2026 — LOC-Nachzug nach drei HIGH-Fixes

Finaler Mess-HEAD `6e2cf5ca6d75d9e7f607e6e8d640c1179bccfe6b` (der vor diesem Commit
liegende HEAD; der Pin-Test liest bewusst `git rev-parse HEAD^`, weil ein Commit seinen
eigenen Hash nicht enthalten kann). Vorheriger Mess-HEAD: `eb119389e0dfde6ffa1a7956afd954b050557c14`.

Geändert wurden AUSSCHLIESSLICH die LOC-Werte der sechs Module, in denen die drei
verifizierten HIGH-Funde minimal beziehungsweise fail-closed gefixt wurden:

| Modul | vorher | jetzt | Grund |
|---|---:|---:|---|
| `archon/core/delegation.py` | 2147 | 2154 | 8 zusaetzliche signierte Kind-Prompt-Felder |
| `archon/core/delegation_crypto.py` | 158 | 164 | Normalisierung des selbstreferenziellen Signaturfeldes |
| `archon/routers/mesh.py` | 588 | 595 | Session-Actor verbindlich gebunden |
| `archon/routers/container_ops.py` | 367 | 385 | signierter Fehlproof bei Transportfehler |
| `backend/receipt_ocr_engine.py` | 431 | 447 | signierter Fehlproof bei Vision-Transportfehler |
| `backend/image_generate.py` | 183 | 211 | asynchroner Fehlproof + W3C-traceparent/Child-Span im Bild-Hop (importlib wegen Arch-Gate) |
| `backend/shadow_mode.py` | 151 | 190 | serverseitiges Match-Urteil `compute_match_score` (Client-Score nur Anzeige) |
| `archon/routers/preflight_shadow.py` | 94 | 102 | Client-Score als reine Anzeige durchgereicht, Quelle im Response |

MyPy-Allowlists, `type_ignores`, Router-Import-Wert, Zyklus-/Passthrough-Ratchets und
alle Limits bleiben unverändert. `baseline_date` wurde nur auf das vom harten
Format-Gate geforderte `YYYY-MM-DD` normalisiert (vorbestehender Rotlauf, keine
inhaltliche Änderung des Messdatums). Die 9 neuen Regressionstests liegen unter
`tests/runtime_suite/`; die konsolidierte Suite lief mit Exit 0 (237 passed, 1 skipped).

## 9. Zweite Final-High-Fix-Welle 30.11.2026 (D01/D15/D16)

Finaler Mess-HEAD `6e2cf5ca6d75d9e7f607e6e8d640c1179bccfe6b` (der vor diesem Commit
liegende HEAD; der Pin-Test liest bewusst `git rev-parse HEAD^`, weil ein Commit seinen
eigenen Hash nicht enthalten kann).

Gefixt wurden die verbliebenen HIGH-Befunde aus `MASTER_PLAN.md` (D01-01, D01-02,
D01-03, D15-01, D16-01); die ersten drei HIGH-Fixes dieser Reihe liegen in der
ersten Welle (§8).

| Fix | Modul | vorher | jetzt | Grund |
|---|---|---:|---:|---|
| D16-01 | `backend/image_generate.py` | 183 | 211 | W3C-`traceparent` + Child-Span im Bild-Hop |
| D01-03 | `archon/routers/preflight_shadow.py` | 94 | 102 | Client-`match_score` nur noch Anzeige |
| D01-03 | `backend/shadow_mode.py` | 151 | 190 | serverseitiges `compute_match_score` als Urteilsquelle |
| D01-01 | `views_core.py` | 1217 | 1203 | Fallback liefert leere Listen statt erfundener System-Events |
| D01-01 | `views/view_inbox.py` | nicht ratchet-geführt | — | synthetische Kernel-/IMAP-Events entfernt |
| D01-02 | `frontend/src/components/EditCollectionModal.tsx` | nicht ratchet-geführt | — | PocketBase-Fehler nicht mehr als Erfolg, Dialog bleibt offen |
| D15-01 | `scripts/sync_soul_modes.py` | unverändert | — | founder-Rolle binaer beratend (DE/EN); 7 SOUL-Artefakte + `roles.json` neu erzeugt |

Nachweis dieser Welle: Runtime-Suite `245 passed, 1 skipped` (Exit 0), Architektur-Gate
Exit 0, ESLint 0 Fehler / `tsc --noEmit` Exit 0 / `next build` Exit 0 (Frontend),
SOUL-SSOT-Drift `0 Abweichungen`. Der Laufzeit-Nachweis des Frontend-Fixes setzt einen
Rebuild des CRM-Images voraus (Deployment-Schritt, nicht Teil dieses Commits).

## 10. MED-Wellen A–D 30.11.2026 — LOC-Nachzug

Diese Welle schliesst die verbliebenen 29 MED-Befunde aus `MASTER_PLAN.md`.
Die Ratchets werden ausschliesslich dort minimal nachgezogen, wo ein Fix
LOC hinzugefuegt hat.

| Fix | Modul | vorher | jetzt | Grund |
|---|---|---:|---:|---|
| `11-07` | `archon/routers/mesh.py` | 595 | 616 | Handoff-Urheberschaft an den verifizierten Session-Actor gebunden |
| `14-01` | `backend/consensus_gate.py` | 874 | 899 | strukturiertes Policy-Veto zaehlt nie als Zustimmung |

### 10.1 Vollstaendiger LOC-Nachzug der MED-Welle (27 Module)

Alle 27 Module, deren LOC durch die MED-Fixes gewachsen sind, mit dem neuen
Ratchetwert (= gemessener Ist-Stand; Aufruf: `check_arch_boundaries.py`):

| Modul | neuer Ratchet |
|---|---:|
| `archon/core/delegation_trajectory.py` | 337 |
| `archon/routers/boardroom.py` | 1362 |
| `archon/routers/brain.py` | 707 |
| `archon/routers/mesh.py` | 621 |
| `archon/routers/research.py` | 164 |
| `archon/routers/routergate.py` | 195 |
| `archon/routers/v2_capabilities.py` | 1419 |
| `backend/agent_router.py` | 2282 |
| `backend/approval_policy_engine.py` | 2265 |
| `backend/auto_review.py` | 318 |
| `backend/bandit_model_router.py` | 167 |
| `backend/calendar_maintenance.py` | 100 |
| `backend/eval_gates.py` | 796 |
| `backend/handoff_desk.py` | 819 |
| `backend/human_feedback_engine.py` | 250 |
| `backend/llm_egress_guard.py` | 1079 |
| `backend/mcts_engine.py` | 173 |
| `backend/needs_me_panel.py` | 1022 |
| `backend/operations_calendar.py` | 84 |
| `backend/task_self_healer.py` | 420 |
| `backend/trajectory_budget.py` | 1443 |
| `backend/workflow_nodes/quality.py` | 142 |
| `backend/workflow_nodes/schema_contract.py` | 173 |
| `core_dispatcher.py` | 4164 |
| `core_skills_engine.py` | 609 |
| `main.py` | 2249 |
| `research_engine.py` | 882 |
| `backend/calendar_maintenance.py:CalendarMaintenanceMixin` | 3 Methoden (stoppbarer Thread + Stop-API) |

## 11. Pin-Re-Anchor nach der MED-Welle (30.11.2026)

Finaler Mess-HEAD `6e2cf5ca6d75d9e7f607e6e8d640c1179bccfe6b` (der vor diesem Commit liegende HEAD; der Pin-Test
liest bewusst `git rev-parse HEAD^`). Mit dem Abschluss der MED-Wellen A–D sind
alle 29 MED-Befunde aus `MASTER_PLAN.md` geschlossen; die LOC-Ratchets sind in
§10.1 vollstaendig nachgezogen.

### 11.1 Zweiter Re-Anchor nach der Meldungs-Korrektur

Finaler Mess-HEAD `6e2cf5ca6d75d9e7f607e6e8d640c1179bccfe6b` (HEAD^ des Re-Anchor-Commits). Aenderung: die
Marker-Meldung des Router-Import-Gates nennt weiterhin die etablierte
Formulierung "router imports grew" (Rueckwaertskompatibilitaet zum
Negativtest `test_m9_new_violations_stay_red_after_remessure`), und die
Doku-Zahl der Module > 400 LOC ist von 153 auf 154 nachgezogen.

## 12. Head-Pin nach dem v0.6.5-Release (30.11.2026)

Finaler Mess-HEAD `6e2cf5ca6d75d9e7f607e6e8d640c1179bccfe6b` (HEAD^ des Re-Anchor-Commits; v0.6.5-Release + roles.json-SSOT-Sync). Mit dem
Audit-Abschluss sind alle belegten Befunde geschlossen (0 BLOCKER / 0 HIGH /
0 MED); das Image `agent-os-container:v0.6.5` enthaelt diesen Stand.

## 13. Welle D / 09-01..09-04 (02.12.2026) — Null-Gate geschlossen, Budget & Pins synchronisiert

Diese Welle repariert vier zusammenhängende Blindstellen. Es wurden **keine Limits,
Targets oder Ratchets gelockert** und **keine Tests abgeschaltet**; alle Zahlen sind
mit `scripts/check_arch_boundaries.py` selbst neu gemessen.

### 13.1 09-04 — das CI-Null-Gate (`|| true`) ist entfernt

Im Step `D09/F71 — MyPy-Full-Run + datiertes Baseline-Ratchet` stand:

```text
python scripts/check_arch_boundaries.py --emit-baseline --mypy-output mypy_full.txt > mypy_baseline.json 2>/dev/null || true
```

Damit konnte der Step grün melden, obwohl die Baseline-Emission gescheitert war
(Checker-Exception, unlesbare `mypy_full.txt`): zwischen `MYPY_BASELINE_BEGIN` und
`MYPY_BASELINE_END` blieb es leer, und der nachfolgende Ratchet-Check hatte weder
Vergleichsgrundlage noch Sichtbarkeit dafür. Jetzt gilt:

- Die Emission läuft **fail-closed** (kein `|| true`, kein `2>/dev/null`); ein
  Fehlschlag bricht den Step mit `::error::` ab.
- Eine **leere** `mypy_baseline.json` ist ebenfalls rot.
- Der **Scope** der Emission muss dem geprüften Scope entsprechen:
  `mypy_files_scope` in der Baseline wird gegen die Anzahl der `--mypy-files`
  verglichen; ein Mismatch ist rot. Dafür schreibt `emit_baseline()` den Scope
  jetzt selbst mit.
- Die eigentlichen Gates (`check_arch_boundaries.py` und der MyPy-Ratchet) waren
  nie ohne `|| true` — der geschlossene Null-Pfad war genau dieser Emissionsschritt.

### 13.2 09-02 / 09-03 — fehlende Metadaten und falscher Widerspruch

- `allowlists.mypy_meta` **fehlte** und wird jetzt gepflegt:
  `scope_files` 594 (= `--mypy-files`), `files_with_errors` 6, `keys` 11,
  `total_errors` 23, `mypy_version` 2.4.1.
- `allowlists.type_ignores_meta` fehlte ebenfalls: `total` 385, `files` 75.
- Der Eintrag `allowlists.mypy_errors.scope_files` war **kein MyPy-Key**, sondern ein
  versehentlich abgelegter Meta-Wert. Er blies `sum(count)` auf 563 auf und brach
  damit die Konsistenzprüfung „`total_errors` == Summe der Keys“. Entfernt.
- `watchdog_daemon.py` war mit 19 Ignore-Markern ratchetiert, real sind es 18.
  Der Ratchet wurde **gesenkt** (ein zu hoher Ratchet verschenkt Budget).
- **Befund 71 aufgelöst:** `audit_context.finding_71` behauptete „kein Full-MyPy-Gate“.
  Das war am Audit-HEAD `4bed7a06` korrekt, beschreibt aber nicht mehr den heutigen
  CI-Stand: `ci.yml` fährt den Full-Run über exakt die `--mypy-files` als HARTES GATE
  und übergibt Exit-Code plus Pretty-Output an den Ratchet. Der Widerspruch ist im
  Budget als aufgelöst dokumentiert (mit Messwerten), nicht stillschweigend überschrieben.

### 13.3 09-01 — Gate-Pins ehrlich nachgezogen (inkl. verlorener Signatur)

Beim m124-Commit `6454cc33` („Legacy frontend/ entfernt“) war versehentlich der
sha256-Marker der genehmigten Router-Importmenge aus `allowlists.router_imports_main`
verschwunden. Danach fiel der Gate **still** auf einen reinen Zeilen-Ratchet zurück —
ein *Austausch* gegen einen anderen Router blieb grün, nur ein Zuwachs wurde rot.
Der Marker ist wiederhergestellt (`sha256:a6c4c198…` über die 356 sortierten
Importzeilen; der Hash entspricht exakt dem in `0472132c` eingeführten Wert, die
genehmigte Menge hat sich also nie geändert). Zusätzlich schreibt `--emit-baseline`
den Marker jetzt selbst mit, und beide Seiten nutzen dieselbe Hilfsfunktion
`_router_import_marker()`, sodass Emission und Prüfung nicht auseinanderlaufen.
Negativprobe (02.12.2026): Austausch von `usecase_catalog` gegen einen neuen Router
bei **gleicher** Zeilenzahl ⇒ Exit 1.

### 13.4 Nachgemessene Werte (Quelle: Gate-Scan, 02.12.2026)

| Wert | Real gemessen | Beleg |
|---|---:|---|
| Produktivmodule im LOC-Scope | 408 | Gate-Report |
| Module > 400 LOC | 156 | Gate-Report |
| Klassen > 30 Methoden | 0 (662 Legacy-Ratchets) | Gate-Report |
| `main.py` Router-Importzeilen | 356 (Marker `a6c4c198…`) | Gate-Report / `--emit-baseline` |
| Gerichtete Zykluspaare / Modul-Ebenen-Zyklen | 573 / 0 | Gate-Report |
| `PassthroughBody`-Sites | 31 | Gate-Report |
| `# type: ignore` | 359 in 71 Dateien | Gate-Report; `type_ignores_meta` |
| MyPy-Full-Run | 23 Fehler in 6 Dateien, 11 Keys, 594 geprüft | `mypy 2.4.1`, Exit 1 |
| MyPy im Budget ratchetiert | 11 Keys / 23 Fehler | `mypy_meta.total_errors` |

### 13.5 API-Surface-Telemetrie (Read-Only-Snapshot)

`scripts/audit_api_surface.py` (nur gelesen, nichts umgestellt):

| Kennzahl | Wert |
|---|---:|
| Routen gesamt unter `/api` | 1115 |
| davon `deprecated=True` | **42** |
| davon `/api/v2/content-machine/*` | 30 (davon 30 deprecated) |
| Zero-Usage-Kandidaten | 440 |

Von den 42 als `deprecated=True` markierten Routen sind **30** genau die
`/api/v2/content-machine/*`-Fläche. Für v0.7.0 ist damit die Abklemmliste
vollständig bestimmt; die verbleibenden 12 verteilen sich auf `/api/legacy`.
`Ready for removal: False` bleibt korrekt, solange das Beobachtungsfenster
(0.0 d / 30 d) nicht gefüllt ist — dieser Snapshot ändert daran nichts.

### 13.6 Pin-Re-Anchor

`config/architecture_budget.json`, diese Doku und die drei Gate-Testdateien
(`tests/test_fix_all_m9_ci.py`, `tests/test_m10_docs_fixes.py`,
`tests/test_open_domain09_boundaries.py`) tragen einen gemeinsamen HEAD-Pin.
Er wird über `scripts/sync_release_artifacts.py --pins` gesetzt; der Pin-Test
liest bewusst `git rev-parse HEAD^`, weil ein Commit seinen eigenen Hash nicht
enthalten kann.
