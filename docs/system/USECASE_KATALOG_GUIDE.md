# Hermes Usecase-Katalog (v0.6.4)

Der Usecase-Katalog ist ein Hermes-zentrierter Fundus belastbarer Anwendungsfälle. Er liegt als eigener Tab **Usecases** in der Ansicht **Operations** und wird nicht automatisch gestartet.

## Umfang und Datenstand

| Kennzahl | Wert |
|---|---:|
| Einträge gesamt | **708** |
| Agenten-Kader | **72 Profile** in 8 Domänen |
| Offizieller Hermes-Seed | 395 (`static/data/usecase_catalog.json`) |
| Kuratierte Einträge | 313 (Vorlage `config/usecase_catalog_state.example.json`) |
| Shortlist | 120 |
| Archiv | 588 |
| Sprachen | 11 (`de en es fr it nl pt ru ja ko zh`) |

Der Seed wird aus der offiziellen `userStories.json` erzeugt; Ergänzungen kommen ausschließlich mit Beleg-URL. Jeder Eintrag hat `name_<lang>` und `quote_<lang>` in allen 11 Sprachen. Englisch ist bei fremdsprachigen Quellen der Originaltext.

## Schemas und Belegstärke

Kanonische Felder: `id`, `name`, `category`, `job_to_be_done`, `trigger_input`, `tool_chain`, `output`, `target_niche`, `money_model`, `price`, `source_url`, `source_date`, `source_type`, `evidence_level`, `status`, `effort`, `hitl_risk`, `claim`, `source_id`, `rating`, `rating_origin`, `discarded`.

Belegstärke: **0** Idee · **1** Blog/Post · **2** echter Build mit Code oder Screenshot · **3** bezahlter Kundenbeleg. Umsatzzahlen aus Community-, Kurs- oder Affiliate-Seiten sind Claims (`claim: true`) und erhöhen die Belegstärke nicht.

## Quellen und Scout

Die Quellenverwaltung ist eine Registry mit Registrieren/Austritten und Filter in der Ansicht — nicht im Modal. Registriert sind u. a. offiziell Hermes, n8n Forum (`Built with n8n`, Kategorie-ID 15), Indie Hackers und Starter Story. Skool-Quellen bleiben manuell (Login-Wand), Reddit benötigt OAuth; der Starter-Story-Daten-Script ist JS-only.

Der **Scout** durchsucht registrierte Quellen nach einer festen Regel (Beleg, Monetarisierung, Aktualität, Aufwand, Tools, Risiko) und legt daraus neue Cards an. Er läuft nur manuell über „Scout jetzt". Das n8n-Forum wird über `?page=n` paginiert; Feature-Requests werden per Keyword-Filter ausgeschlossen. Für große Imports den Scout-Code direkt im Projekt-venv aufrufen (`_load_state` / `_save_state`) — ohne OmniRoute und ohne Login. Siehe `agent-usecase-catalog/references/bulk-import-translation.md`.

## Bewertung und Kuratierung

- **Sterne:** Vorab-Rating pro Quelle in der Quellenzeile, Einzelkorrektur direkt auf der Karte. Manuelle Overrides haben Vorrang vor Quellen-Default und Auto-Score (`rating_origin` zeigt die Herkunft).
- **Verwerfen:** Karte per Symbol ausblenden; über den Filter wiederherstellbar.
- **Shortlist/Archiv:** 120 bzw. 588 Einträge, pagination über „Mehr laden". Nie tausende Cards auf einmal laden.

## Workflow-Entwicklung

„Workflow entwickeln" öffnet das Support-Hilfe-Modal als Workflow-Modal mit dem Profil `usecase_workflow_architect`. Der Grill-Dialog hat **keine feste Fragenzahl**: er fragt so lange nach (Werkzeugfreigabe, API-Key, Datenabfrage …), bis die Aufgabe erfüllbar ist — oder bricht bei fehlenden Grundbedingungen ab. Danach werden Name, Profile und Tools abgefragt und ein Workflow-Template erzeugt (`POST /api/v2/workflows/templates`). Die ID wird in `archon_wf_last_active_id` gemerkt, damit die Workflow-Ansicht beim Zurückkehren den letzten Workflow zeigt.

**Der Workflow startet nicht automatisch.** Starten erfolgt ausschließlich über den vorhandenen Start-Button in der Workflow-Ansicht.

## API (Router-Prefix `/api/usecases`)

| Endpoint | Zweck |
|---|---|
| `GET /query` | Shortlist/Archiv filtern, paginieren (`scope`, `source`, `category`, `min_rating`, `min_evidence`, `q`) |
| `GET /sources` | Registry lesen |
| `POST /sources` / `DELETE /sources/{id}` | Quelle registrieren / entfernen |
| `POST /scout` | Quellen scannen (`max_new`) — Admin-Sitzung erforderlich |
| `POST /url` | Einzelne öffentliche URL hinzufügen |
| `POST /discard` / `POST /restore` | Eintrag ausblenden / zurückholen |
| `POST /rating` | Single-Rating setzen |
| `DELETE /entry/{id}` | Eintrag löschen |

Schreibendpunkte erfordern eine Admin-Sitzung; bei abgelaufener Sitzung antwortet die API mit 503. Wiederholte Logins können die Session-Prüfung drosseln — einen gültigen Token wiederverwenden.

## Dateien

- `archon/routers/usecase_catalog.py` — Router, Registry, Scout, Ratings
- `static/data/usecase_catalog.json` — 395 Seed-Einträge, 11 Sprachen
- `config/usecase_catalog_state.json` (nicht im Repo, entsteht beim ersten Start aus der `.example.json`) — Registry, Shortlist, Archiv, 313 eigene Einträge
- `static/views/view_usecase_catalog.html`, `static/js/usecase_catalog.js` — Ansicht
- `static/js/operations_kanban.js` — Tab „Usecases" in Operations
- `souls/usecase_workflow_architect/` — Profil für den Grill-Dialog

## Bekannte Grenzen

Die kostenlose Übersetzung über gtx drosselt bei vielen Requests mit 429; Bulk-Imports deshalb in Batches über Subagenten oder mit Backoff. Die 395 Seed-Einträge und die 313 eigenen Einträge sind vollständig in 11 Sprachen übersetzt (`incomplete = 0`). Skool, Reddit und Starter Story sind keine automatischen Importquellen.
