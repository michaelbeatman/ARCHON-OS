# Verbleibende Nicht-Agenten-Views — Read-only Audit & Rebuild-Spezifikation (Paket 3 + Paket 4)

> **Status:** Audit-Snapshot 2026-12-14 auf HEAD `3cd1055a` („Legacy Paket 2“ ist während
> dieses Audits gelandet; `legacyActions.ts` hat 4.190 Zeilen). Rein lesend erstellt:
> keine Bestandsdatei geändert, kein Build, kein Docker, keine Live-Requests.
> Alle Endpunkt-/Schema-Angaben stammen aus gelesenen Routern
> (`archon/routers/`, `backend/operations_api.py`, `views_core.py`, `main.py`).
>
> **Parallelbetrieb:** Paket 2 (`watchdog`, `guardian`, `library`, `research`, `App.tsx`,
> `legacyActions.ts`, Docker) lief parallel und ist inzwischen committed. `App.tsx` und
> `legacyActions.ts` wurden hier nur gelesen. Streichlisten unten sind **Kandidatenlisten
> für koordinierte Commits** (Repo-grep pro Name ist Pflicht, Zeilennummern driften).
>
> **Einzige Schreibdatei dieses Audits:** diese Spezifikation.

---

## 0. Kurzfazit vorab

1. **Paket 3 ist zu ~90 % gebaut, nur nicht geschaltet.** Für `log-stream`, `showroom` und
   `ai-mastermind` existieren vollständige native Views (`views/logs/`,
   `views/showroom/`, `boardroom/`), aber `App.tsx` rendert weiter die Capture-Views aus
   `GENERATED_VIEWS` plus Portal-Datenschichten. Es fehlen nur Kleinigkeiten
   (Events-Tab im LogStream, MoA-Konfig/Diktat im Boardroom u. a., §1).
2. **Einzige Ausnahme ist `plugins`:** Es gibt *kein* natives Verzeichnis. Die Capture ist
   winzig (71 Zeilen), das Backend (`/api/v1/plugins`, 8 Routen) ist reichhaltig — hier muss
   eine neue native View gebaut werden (§1.1). Die Guardian-Plugins sind ein anderes Domain
   (`/api/guardian/plugins`) und kein Ersatz.
3. **Paket 4 ist ein dreifach kopierter Mega-Shell-Capture.** `OperationsView`,
   `AutomationView` und `MasterChatView` sind dieselbe Basisdatei (352 Zeilen, 54
   `data-legacy-*`), je Route 8 Substates für dieselben 8 Operations-Tabs — 27 Dateien,
   ~1.470 Legacy-Vorkommen, aber nur 28 eindeutige Handler-Namen. `/automation` ist per
   Navigation unerreichbar (kein Nav-Item → View-Key leer), `/master-chat` und
   `/workflow-engine` werden in `App.tsx` auf `/operations` umgeleitet.
4. **Die Operations-Tabs sind heute schon größtenteils nativ gefüllt:** Org, Workflows,
   Calendar und Usecases portalen die fertigen nativen Views in die Capture-Panes;
   Kanban und Chat laufen über ältere Portal-Ersatzbauten (`views/KanbanBoard.tsx`,
   `MasterChatCore.tsx`), für die es modernere native Module (`views/operations/`,
   `views/chat/`) gibt. Es fehlt nur die **Shell** — `operations/OperationsView.tsx` ist ein
   35-Zeilen-Platzhalter mit veralteter 6-Tab-Leiste (Workflows/Kalender fehlen).
5. **Classic-Skripte werden noch aus dem Legacy-Bus heraus nachgeladen:**
   `kanban_gantt_graph.js` (Kanban Board/Gantt/Graph-Umschalter) und
   `operations_kanban.js` (Org-Grid-Rendering). Beide haben native React-Gegenstücke
   (`GanttGraphPanel`, `OrgHierarchyPanel`/`HierarchyTree`) — die Skriptläder können mit
   Paket 4 entfallen.
6. **Empfohlene Reihenfolge:** Paket 3 in der Reihenfolge LogStream → Showroom →
   Boardroom → Plugins (jeweils: native View schalten, Capture/Data löschen, Handler
   streichen), danach Paket 4 in zwei Schritten: **4a** native Operations-Shell mit allen
   8 Tabs (Chat zunächst als `ChatCore`-Wrapper mit der Logik von `MasterChatCore` inkl.
   Inbox-Brücke), **4b** Chat-Engine auf `views/chat/` konsolidieren und Classic-Skript-
   Lader/Handler streichen (§3).

---

## 1. Paket 3 — Mittlere Views

Live-Renderpfad für alle vier Routen wie gehabt: `GENERATED_VIEWS` (Capture) →
`SubStateSwitch` (Snapshot-Tausch pro Tab) → DataLayer-Portale (`App.tsx`, bei jedem
`domEpoch`-Tausch frisch gemountet). Zählmethode:
`data-legacy-*` per Regex, Handler-Klassifikation gegen `HANDLERS` /
`LEGACY_ENDPOINTS` / `LEGACY_DYNAMIC_ENDPOINTS` in `legacyActions.ts`.

### 1.1 `plugins` — kein natives Pendant, aber kleiner Capture + reiches Backend

| Schicht | Befund |
|---|---|
| Capture | `generated/PluginsView.tsx`, 71 Zeilen, 8,8 KB, **4** `data-legacy-*` (3× click, 1× input), **keine Substates**. Statischer Fehlertext „HTTP 401“ in der Liste, leere Kategorie-Pillen. |
| Data | **Zwei konkurrierende Schreiber:** `PluginsData.tsx` (154 Zeilen) portalt Live-Karten aus `GET /api/v1/plugins` in `#plugins-unified-container` (Polling 60 s, versteckt Capture-Demo-Kinder) und `DataLists.tsx:76–81` füllt generisch `#settings-plugins-registry-list` aus demselben Endpunkt. |
| Handler (3 einzigartige) | `loadPluginSettingsRegistry` → `LEGACY_ENDPOINTS` `GET /api/plugins` (**tote Alt-Route**, laut `PluginsData`-Kommentar 502), `filterPluginSettingsRegistry` (HANDLER, DOM-Filter), `openContextHelp` (global, behalten). |
| Native View | **Existiert nicht.** Kein `views/plugins/`-Ordner, keine Route in `registry.tsx`. `guardian/GuardianPluginsPanel.tsx` verwaltet ein anderes Domain (`/api/guardian/plugins/*`, Guardian-Module mit Budget-Limits) — nicht verwechseln. |

Verifizierte Backend-Routen (`archon/routers/plugins.py`, Basis `/api/v1/plugins`):

| Endpunkt | Schema | Anmerkung |
|---|---|---|
| `GET /api/v1/plugins` | → `{status, plugins:[{id,name,version,description,author,category,permissions,hooks,enabled,…}]}` | Einzige Quelle, die Live-UI nutzt. |
| `POST /api/v1/plugins/{id}/toggle` | `{enable?: bool}` (Admin) → `{status,plugin_id,enabled}`; ohne `enable` toggelt der Server | 404 `plugins_plugin_not_found`. |
| `POST /api/v1/plugins/{id}/reload` | (Admin) → `{status,message}`; Fehlschlag 400 | |
| `GET /api/v1/plugins/{id}/config` | (Admin) → `{status,plugin_id,config,schema}` (`schema` = Manifest-`settings_schema`) | Dient als Formular-Schema für den Config-Editor. |
| `POST /api/v1/plugins/{id}/config` | freies JSON (`extra="allow"`) → `{status:"success"\|"error",config}` | Achtung: Fehler ist HTTP 200 mit `status:"error"` — UI muss den Body prüfen. |
| `POST /api/v1/plugins/discover` | (Admin) → `{status,plugins}` (lädt alle Plugins neu) | „Discover“-Button. |
| `GET /api/v1/plugins/tools` | → `{status,tools}` (exportierte Tools aller Plugins) | Für eine spätere Tools-Sektion. |
| `POST /api/v1/plugins/tools/execute` | `{tool_name,args,approval_id?}` (Admin) → Tool-Ergebnis durch Firewall-Guard; Gate-Verweigerung 403 mit Detail | Actor/Rolle/Tenant kommen aus der Session, nie aus dem Body. **Kein** Schnell-in-der-View-Ausführen ohne bewusste Produktentscheidung (HITL-Charakter). |
| `GET/POST /api/v1/modules`, `POST …/toggle` | Modul-Registry (Core/Addon/Alpha) | Gehört konzeptionell dazu; in der Plugins-View optional als eigene Sektion. |

**Rebuild-Empfehlung (neue Dateien `ui/src/views/plugins/`):**

- `PluginsView.tsx` — Kopf (Titel, Aktiv-Badge aus `enabled`-Zählung, Aktualisieren =
  Refetch), Suche + Kategorie-Pillen (aus `category`-Werten abgeleitet), Karten-Grid.
- `usePlugins.ts` — Liste laden (8 s Timeout, kein 60-s-Polling nötig; manueller Refresh +
  Reload nach Mutationen), Toggle (`{enable:!enabled}` explizit schicken, nicht nur toggeln),
  Reload, Discover, Config GET/POST (POST-Antwort-`status` prüfen).
- `PluginConfigDialog.tsx` — Formular aus `schema` generieren (einfache Feldtypen:
  string/bool/number/select nach Schema-`type`/`enum`, Fallback: JSON-Textarea), Admin-Gate
  als Banner bei 503.
- Optional Sektion „Module“ (`/api/v1/modules`) und read-only Tool-Liste
  (`/plugins/tools`) — Execute-Button nur mit explizitem HITL-Confirm und Ergebnisanzeige.
- Muster aus `PluginsData` übernehmen: Timeout/Abort, Fehlertext mit HTTP-Status,
  „Keine Plugins installiert“-Leerzustand. Die zwei Schreiber vereinheitlichen (DataLists-
  Eintrag für `plugins` entfällt).

**Zu löschen:** `generated/PluginsView.tsx`, `PluginsData.tsx`, DataLists-Eintrag
`view:"plugins"` (nur dieser Eintrag, nicht die Datei). **Handler-Kandidaten:**
`loadPluginSettingsRegistry` (ENDPOINTS, tote `/api/plugins`-Route),
`filterPluginSettingsRegistry` (HANDLER). `openContextHelp` behalten.
**Klick-Tests:** Liste lädt (kein 401-Text), Suche/Kategorie filtern lokal;
Toggle schaltet und überlebt Reload; Config-Dialog lädt Schema, Speichern mit
`status:"error"`-Antwort wird als Fehler gezeigt; Reload-Button des Plugins meldet
400 ehrlich; Discover aktualisiert die Liste; Nicht-Admin sieht 503-Banner bei Mutationen.

### 1.2 `log-stream` — native View ~95 % fertig (nur Events-Tab fehlt)

| Schicht | Befund |
|---|---|
| Capture | `generated/LogStreamView.tsx` (373 Zeilen, 45,8 KB, 46 Legacy) + 5 Substates (`Agenten`, `Audit`, `Container`, `EventBus`, `Kommunikation`, je 46). Fünf Tabs: Container, Agenten(Profile), Audit, Event-Bus, Kommunikation. |
| Data | `LogStreamData.tsx` (675 Zeilen): Pull-Polling 3 s für Logzeilen (`all-logs`/`logs`/`profile-logs`), SSE-Probe + `EventSource /api/v1/events/stream` für Live-Events, Audit-Fallback bei totem Bus, Workflow-Events (`GET /api/v2/workflows/events`). Entfernt Capture-`data-legacy-click` von Tab-/Quellen-Buttons (sonst Bus-„nicht verdrahtet“ bzw. Rekursion bei `setLogStreamContainer`). `AuditLogTable.tsx` (190 Zeilen) portalt Audit-Zeilen in `#audit-log-table-body` (Polling 15 s, rein lesend, trotz `title`-Versprechen kein Klick-Detail). |
| Native | `views/logs/`: `LogStreamView` (95 Z.), `useLogStream` (297), `useLiveLogStream`, `logStreamEndpoint` (135), `StreamSourceSidebar`, `LogConsolePanel`, `AuditLogTab` (312), `CommFeedTab` (419), `AuditDetailModal`, `shared.ts`. Tabs: **Container, Agenten, Audit, Kommunikation (4)**. |
| Handler | 21 einzigartige: 20 HANDLERs (u. a. `setLogStreamContainer/Profile/SourceMode`, `toggleLogStreamPause/AutoScroll`, `clearLogStreamConsole`, `downloadLogStreamLogs`, `loadAuditLogEntries`, `verifyAuditLogChain`, `downloadAuditComplianceExport`, `handleAuditSearchInput`, `setAuditCategoryFilter`, `onLog*SearchInput`, `onLogStreamFilterChange`, `switchCommChannel`) + `sendOperationsBroadcast` (ENDPOINT `POST /api/operations/comm-feed/broadcast`). |

**Was der nativen View gegenüber Capture/Data fehlt:**

1. **Event-Bus-Tab fehlt komplett.** Capture/Data zeigen in `logstream-events-console`
   protokollierte Workflow-Events (`GET /api/v2/workflows/events?limit=100`, Polling 15 s)
   plus die Live-SSE-Events (`connected`, max. 40). Nativ gibt es nur die vier Tabs oben.
   → 5. Tab „Events“ ergänzen: Liste aus `/api/v2/workflows/events` (gleiche Felder
   `id,source,event_type,title,summary,status,created_at` wie `LogStreamData` rendert),
   optional Live-Events aus dem Event-Bus obenauf. Alternativ bewusst streichen und den
   Tab in den Workflows (Schedule/Events-Tab der Workflows-View) verlinken — Entscheidung
   im Paket, nicht stillschweigend.
2. **Header-„Live“-Badge ist hartcodiert** (`LogStreamView.tsx:67–70`, immer grün pulsierend),
   während `LogConsolePanel` den echten Modus (`live`/`polling` + Begründung) zeigt.
   → Header-Badge an `stream.liveMode`/`liveReason` binden.
3. **SSE-Strategie ist (bewusst) anders:** Nativ probt `resolveLogSse` erst die nicht
   existierenden `/api/v1/logs/stream`|`/api/logs/stream`, fällt dann auf reines 2,5-s-Polling
   zurück (Event-Bus trägt keine Logzeilen). Das deckt sich mit dem Backend-Befund
   (genau ein SSE-Endpunkt `GET /api/v1/events/stream`, `runtime_endpoints.py:242`).
   Die Live-Zeilen im Data-Terminal (SSE-Events als Zeilenblöcke) entfallen nativ — dafür
   gibt es SSE-Badges. Behalten, aber im UI-Text ehrlich bleiben („Polling 2,5 s“).
4. **Comm-Feed:** Nativ Polling (`CommFeedTab` fetcht `GET /api/operations/comm-feed`
   im Intervall + `POST …/broadcast`). Backend bietet zusätzlich `GET …/comm-feed/stream`;
   der F-061-Bridge-Poller pusht ohnehin in den globalen `archon:sse`-Bus. Polling ist
   kein Funktionsverlust — optional auf den Stream-Endpunkt heben.
5. Kleinigkeiten: Container-Liste ist beidseitig hartcodiert (Capture-Sidebar-Buttons ≡
   natives `AVAILABLE_CONTAINERS`, 8 Einträge); `all-logs` serverseitig nur 5 Container
   (+CRM/Pocketbase nur bei `POCKETBASE_ENABLED`). Audit: Nativ **mehr** als Live
   (Kategorie-/Textfilter, Hash-Verify, Export, Detail-Modal) — Live-`AuditLogTable` ist
   reine Anzeige ohne Filter (Capture-Filter-Handler hängen an nicht gerenderten Zeilen).

Verifizierte Backend-Routen:
`GET /api/v1/container/logs?container_name=&tail=` (Admin, 400 bei ungültigem Namen →
`{logs}` mit Server-Filterliste), `GET /api/v1/container/all-logs?tail=` (→ `{logs}`,
Zeilen mit `[container]`-Präfix; ohne Admin-Check im Handler),
`GET /api/v1/hermes/profile-logs?profile_id=&tail=` (Admin),
`GET /api/v1/container/metrics?container_name=` (→ CPU/Memory),
`GET /api/v1/events/stream` (SSE: `connected` + Bus-Payloads, 20-s-Keepalive),
`GET /api/operations/governance/audit-log?category=&search=&provider=&target_host=&limit=&offset=`
(Admin → `{status,total,limit,offset,entries[]}`),
`GET …/audit-log/llm-dispatches`, `POST …/audit-log/verify` (leerer Body genügt),
`GET …/audit-log/export?format=` (Download),
`GET /api/operations/comm-feed?limit=&agent_filter=` (Initial-Snapshot, startet Bridge),
`GET /api/operations/comm-feed/stream`, `POST /api/operations/comm-feed/broadcast`
`{author="commander",message,task_id?,target?}` → `{status,created_at}`,
`GET /api/operations/org-chart` (Avatare im Comm-Feed),
`GET /api/v2/workflows/events?limit=` (Events-Tab).

**Zu löschen:** `generated/LogStreamView.tsx` + 5 Substates (+ Index-Einträge),
`LogStreamData.tsx`, `AuditLogTable.tsx`, DataLayer-Mounts für `log-stream` (P2-File,
koordiniert). **Handler-Kandidaten:** alle 20 o. g. HANDLERs + `sendOperationsBroadcast`
(nach Grep; `loadAuditLogEntries`/`verifyAuditLogChain` haben zusätzlich ENDPOINTS-
Einträge — beide Stellen prüfen).
**Klick-Tests:** Container wechseln (alle/Einzelner) → Zeilen + Metrik-Badge;
Profil wechseln lädt dessen Logs; Pause/Fortsetzen, Level-Filter ERR/WARN, Textsuche,
Tail 100/250/500, AutoScroll-Verhalten beim Hochscrollen, Zeile kopieren, Logs herunterladen;
Audit: Kategorie + Suche filtern serverseitig, Verify zeigt Ergebnis (gültig/fehlerhaft),
Export lädt Datei, Zeile öffnet Detail-Modal; Comm: Kanal-Filter, Nachricht senden erscheint;
Events-Tab (nach Ergänzung): Workflow-Events mit Zähler, Bus-down zeigt Statuszeile
`HTTP … · text/event-stream`, keine erfundenen Zeilen.

### 1.3 `showroom` — native View ist ein Superset (~95 %)

| Schicht | Befund |
|---|---|
| Capture | `generated/ShowroomView.tsx` (211 Zeilen, 32,7 KB, 26 Legacy: click/input/**dblclick**) + 5 Substates (`Berichte`, `Endprodukte`, `Explorer`, `Medien`, `WebApps`, je 26). Tabs: Alle/Berichte/Medien/Endprodukte/WebApps. |
| Data | `ShowroomData.tsx` (627 Zeilen, rein lesend): Baum (`/tree`) + Apps (`/apps`) + Datei-Vorschau (`/file-content`) per Portal; **kein iframe** (PDF nur Download, HTML nur Quelltext), Kategorie per Window-Capture-Listener auf `filterShowroomCategory` (Bus ist „gesperrt“), Sync über `loadShowroomView`. |
| Native | `views/showroom/`: `ShowroomView` (237, Default-Export), `useShowroom` (309), `useShowroomCatalog` (123), `FileTreePanel`, `FileInspectorPanel`, `TrashPanel`, `ReportsPanel`, `AppsGalleryPanel`, `Feedback`, `errors`, `shared`. Tabs: **Dateien / Berichte / Apps** (lazy geladen). |
| Handler | 19 einzigartige: 17 HANDLERs (`filterShowroomCategory/Tree`, `loadShowroomView`, `setShowroomMarkdownMode`, `copyCurrentFileContent`, `copyCurrentHtmlContent`, `copyHtmlForWord`, `downloadCurrentShowroomFile`, `downloadHtmlFile`, `delete/restore/purgeCurrentShowroomFile`, `runShowroomCodeSandbox`, `closeShowroom*Modal`, `openCurrentIframeNewTab`) + `openContextHelp`; **ohne Eintrag:** `openShowroomImageModal` (nur generisches `open*`-Dialog-Event) und ein `add`-Artefakt aus Compound-Strings. |

**Native vs. Capture/Data — was fehlt bzw. sich ändert:**

1. **Kategorie-Tabs → Sektionen:** Capture filtert per Tab auf
   `zwischenberichte|medien|endprodukte`; nativ zeigt der Dateien-Tab alle Sektionen
   (`01_Zwischenberichte`, `02_Medien`, `03_Endprodukte`, `04_Auftraege` + Root-Dateien)
   gebündelt mit Suche. Funktional gleichwertig, aber Deep-Links/Substates
   (`?tab=medien` o. ä.) existieren nativ nicht — beim Switch bewusst verwerfen
   (Landung auf Dateien-Tab).
2. **Vorschau-Policy wechselt (Sicherheits-Entscheidung):** Data zeigt HTML nur als
   Quelltext und PDF nur als Download (kein iframe). Nativ rendert Markdown/HTML im
   Inspector (HTML als Quelltext-`<pre>`), Bilder mit Hinweis „Doppelklick für
   Großansicht“, PDF in `<iframe sandbox="">`, Apps in sandboxed iframe
   (`sandbox` ohne `allow-same-origin`, `referrerPolicy="no-referrer"`). Das ist
   vertretbar, aber eine **Policy-Änderung**: Beim Switch explizit abnehmen
   (Sandbox-Attribute unverändert lassen; der HTML-Bereich trägt den irreführenden
   Hinweistext `sandbox="allow-scripts allow-forms"`, obwohl gar kein iframe rendert —
   Text korrigieren).
3. **Mutationen nur nativ:** Löschen→Papierkorb, Wiederherstellen, endgültig Löschen
   (2-stufig mit Checkbox bei Purge), Auf-Desktop-Exportieren, Obsidian-Archivierung und
   Code-Sandbox sind nativ verdrahtet; Capture-Buttons dafür existieren, Data ignoriert sie.
4. **Berichte-Archiv nur nativ:** `/reports` + `/report-content` (lazy) — in der Capture
   läuft das über dieselben Zwischenberichte-Dateien. Kein Verlust, aber neue Oberfläche.
5. TrashPanel (Papierkorb-Liste aus dem Baum?) ist natives Extra — gegen Trash-Endpunkte
   nicht verifiziert (es gibt nur delete/restore/purge je `filepath`); beim Switch gegen
   `GET /tree`-Rücklieferung (Papierkorb-Einträge?) empirisch prüfen.

Verifizierte Backend-Routen (`views_core.py`, Prefix `/api/views`):
`GET /showroom/tree` → `{tree:[{id,title,folder,root_files[],sections{zwischenberichte,medien,endprodukte,auftraege},files_summary,primary_document,has_html_report,archived,…}]}`,
`GET /showroom/file-content?path=` → `{type,name,path,size,mtime,content?|data_url?}`,
`GET /showroom/reports`, `GET /showroom/report-content?filename=`,
`GET /showroom/apps` → `{apps:[{id,name,url,folder,date}]}`,
`GET /showroom/preview/app/{app_name}` (iframe-Frames für Apps),
`POST /showroom/file/delete|restore|purge` `{filepath}` → `{message,…}`,
`POST /showroom/export-desktop` `{filepath}`,
`POST /showroom/archive-to-obsidian?filename=`,
`POST /showroom/run-code` `{filepath?,code?,language?,stdin?}` → Ergebnis;
501 = Sandbox nicht verfügbar (fail-closed, nativ als erwarteter Zustand gerendert).

**Zu löschen:** `generated/ShowroomView.tsx` + 5 Substates (+ Index),
`ShowroomData.tsx`, DataLayer-Mount `showroom`. **Handler-Kandidaten:** die 17 o. g.
HANDLERs (nach Grep; `openShowroomImageModal` hat keinen Eintrag — nichts zu streichen).
**Klick-Tests:** Baum lädt, Projekt aufklappen, Suche filtert; Datei öffnen: Markdown
gerendert, Bild sichtbar, PDF-Vorschau/Download, HTML als Quelltext (kein Script läuft);
Apps-Tab: App wählen → sandboxed Vorschau + „in neuem Tab“; Sandbox-Lauf führen
(501-Fall ehrlich angezeigt); Löschen→Papierkorb, Restore, Purge nur mit Checkbox;
Desktop-Export + Obsidian-Archiv mit Erfolgsmeldung; Berichte-Tab lädt lazy und zeigt
Inhalt erst nach Öffnung.

### 1.4 `ai-mastermind` (Boardroom) — native View ~90 %, zwei Classic-Features fehlen

| Schicht | Befund |
|---|---|
| Capture | `generated/AiMastermindView.tsx` (357 Zeilen, 50,3 KB, 38 Legacy) + 3 Substates (`Bersicht`, `Debatte`, `Live`; je 318 Zeilen, 37). Tabs: Übersicht/Debatte/Live/Desk. |
| Data | `BoardroomData.tsx` (184 Zeilen): Frameworks (`GET /frameworks`, Polling 45 s) in Summary-Textarea + Select-Optionen (Fremd-Schreibzugriff), History (`GET /history`, derzeit leer) als Portal-Liste + Badge. **Kein** Debatten-Start, kein Stream — die eigentliche Debatte läuft im Capture über Legacy-Handler (`runBoardroomDebate` → `POST /api/boardroom/run` o. ä. im Bus bzw. Classic-Erben). |
| Native | `views/boardroom/`: `BoardroomView` (314) mit 5 Tabs (Debatte, Historie/„Übersicht“, Frameworks, War-Room, Trading Desk), `contracts.ts` (377; alle API-Konstanten + Wire-Typen, gegen `boardroom.py` gespiegelt), `useBoardroomDebate` (SSE via `stream.ts`), `SetupForm`, `LiveFeed`, `VerdictCard`, `HistoryPanel`, `FrameworkManager`, `WarRoomTab`, Trading-Desk-Komponenten. |
| Handler | 25 einzigartige: 24 HANDLERs (u. a. `runBoardroomDebate`, `stopBoardroomDebate`, `setBoardroomTab`, `addBoardroomCustomSlot`, `handleBoardroomFileSelected`, `onBoardroomChairman*`, `onBoardroomFrameworkChange`, `resetBoardroomFrameworkDefaults`, `filterBoardroomHistory`, `loadBoardroomHistory` s. u., `toggleBoardroomDictation`, `toggleMoAOptions`, `openMoAConfigModal`, `openLiveTabFromModal`, Transkript-Copy/Download/Export) + 1 ENDPOINT `loadBoardroomHistory` (`GET /api/boardroom/history`, funktioniert generisch). |

**Was der nativen View gegenüber Classic/Capture fehlt:**

1. **MoA-Konfiguration:** Nativ nur der `use_moa`-Schalter; Referenzmodelle/Aggregator
   (`moa_reference_models`, `moa_aggregator` im Backend-Request) bleiben default
   (`SetupForm`-Kopf dokumentiert das). Capture hat dafür `openMoAConfigModal`/
   `toggleMoAOptions`. → Entweder MoA-Config-Dialog nachbauen oder als
   Produktentscheidung dokumentieren („MoA nur an/aus“).
2. **Diktat:** Capture-Mikrofon (`toggleBoardroomDictation`, Browser-SpeechRecognition wie
   im Agenten-Chat). Nativ kein Diktat. → Optional nachrüsten (gleiches Muster wie
   Agenten-Chat in der Agenten-Spec §3.5) oder streichen.
3. **Chairman-Auswahl:** Classic hat explizite Vorsitzenden-Selects (Profil + Modell +
   Provider, persistiert via `persistBoardroomChairman` nach `localStorage`).
   Nativ sind Teilnehmer Slots (Profil-Checkboxen); der Chairman ergibt sich aus dem
   Stream-Ergebnis. Modell/Provider-Override pro Vorsitzendem fehlt. → Entscheiden:
   Slot-Modell ist das modernere Konzept; Chair-Override nur bei Bedarf nachrüsten.
4. **Custom Slots:** `addBoardroomCustomSlot` erlaubt freie Rollen-Slots jenseits der
   Profil-Liste. Nativ nur echte Profile als Slots. → Kleine Ergänzung im SetupForm
   (Freitext-Slot mit `role_name` + optionalem `profile_id`) oder streichen.
5. **Live-Dialog-Modal:** Capture-„Live“-Tab ist ein Modal über der Debatte
   (`openLiveTabFromModal`). Nativ ist der Live-Feed inline im Debatte-Tab — funktional
   gleichwertig, kein Nachbau nötig.
6. Push: Nativ lädt History nach Debatten-Ende neu (`useEffect` auf Phase) und den
   Katalog bei Sprachwechsel — das ersetzt das 45-s-Polling der Data-Schicht.

Verifizierte Backend-Routen (`archon/routers/boardroom.py`):
`POST /api/boardroom/run` `{task,framework="Steffi Kieffer Boardroom",slots?:[{role_name,profile_id,model_id?,provider?}] (max. Decken),rounds 1..MAX (default 2),reasoning_level="profile",use_moa,moa_reference_models?,moa_aggregator?,task_id?}` (Admin via Stream-Route),
`POST /api/boardroom/stream` (SSE, Admin `require_admin_or_503`) — Frames über
`stream.ts` dekodiert (turn/done/error u. a.),
`POST /api/boardroom/cancel` (ohne Body; **globaler** Kill-Switch für alle Debatten —
UI-Text muss das sagen, nativ tut es das),
`GET /api/boardroom/history` → **bare Arrayliste** (neueste zuerst),
`GET /api/boardroom/history/{id}`, `DELETE …/{id}`,
`GET /api/boardroom/frameworks` → `{Kategorie:{Name:Prompt}}` (+ `?lang=`),
`POST /api/boardroom/frameworks`, `POST /api/boardroom/frameworks/reset`,
`POST /api/boardroom/parse-attachment` (Datei → Text, serverseitig gekürzt, `is_truncated`),
`GET /api/hermes/profiles` (Slot-Picker),
`POST /api/simulation/war-room` `{topic="System-Update",proposal="",model?,task_id?}`
→ Simulator-Ergebnis (bei `blocked` mit HITL-Feldern),
`GET /api/simulation/war-room/history?limit=` → `{status,history}`.

**Zu löschen:** `generated/AiMastermindView.tsx` + 3 Substates (+ Index),
`BoardroomData.tsx`, DataLayer-Mount `ai-mastermind`. **Handler-Kandidaten:** die 24
o. g. HANDLERs + `loadBoardroomHistory` (ENDPOINTS). Achtung: `stopBoardroomDebate`
existiert parallel zur nativen Abort-Logik (`useBoardroomDebate.stop` lokal +
`killSwitch` global) — beide Pfade im Switch getrennt testen.
**Klick-Tests:** Frameworks laden (Kategorien/Anzahlen), Debatte starten → SSE-Turns
live, Verdict erscheint, Transkript kopieren/herunterladen; Stop beendet lokal,
Kill-Switch-Hinweis stoppt alle (nur mit Verständnis-Text); Anhang parsen (Kürzung sichtbar);
History: Suche, Detail öffnen, löschen (2-stufig falls vorhanden), nach Debatte neu geladen;
Framework-Manager: speichern + Reset mit Beschreibung; War-Room: Thema/Vorschlag
absenden → Ergebnis mit `blocked`-Anzeige falls zutreffend; Trading Desk: Setup/Feed/Ticket
ohne Abbruch beim Tab-Wechsel.

---

## 2. Paket 4 — Operations-Komplex

### 2.1 Topologie: drei Routen, ein Shell-Capture

| Route | Heute | Befund |
|---|---|---|
| `/operations` (Nav „Operations“) | `generated/OperationsView.tsx` + `Operations*SubView` (8) | Der einzige lebende Einstieg. 8 Tabs: `projects` (Default), `chat`, `kanban`, `org`, `workflows`, `automation` (n8n), `calendar`, `usecase`. |
| `/automation` | `generated/AutomationView.tsx` + `Automation*SubView` (8) | **Unerreichbar:** Kein Nav-Item mit Pfad `/automation` → `App` leitet keinen ViewKey ab → „keine Ansicht“. Die Dateien sind byte-nahe Kopien der Operations-Shell. |
| `/master-chat`, `/workflow-engine` | `generated/MasterChatView.tsx` + `MasterChat*SubView` (8) | `App.tsx` leitet beide auf `/operations` um (ohne Tab-Parameter — der Nutzer landet auf dem Projekte-Tab, nicht im Chat!). Capture-Dateien effektiv tot. |

Zählung (Hauptdatei identisch strukturiert: 352 Zeilen, 54 Legacy):

| Route | Haupt | Substates | Legacy gesamt (mit Duplikaten) |
|---|---|---|---|
| operations | 53,3 KB | 8 × (Kalender 62 KB, Usecases 73,7 KB, Rest je 53,3 KB) | 54 + 433 = **487** |
| automation | 53,3 KB | 8 × analog | **487** |
| master-chat | 53,3 KB | 8 × (417–519 Zeilen, Chat/Kalender/Usecases-Panes schwerer) | **494** |

Tab-Mechanik heute: Klick auf `#ops-subtab-btn-*` → `SubStateSwitch` setzt den Slug
(regex über `data-legacy-click`-Argument) → ganzer Baum wird durch den passenden
Snapshot ersetzt → DataLayer remountet (`key={domEpoch}`) → Portal-Komponenten docken an
die neuen Container an (§1, Agenten-Spec §1.1 sinngemäß). Zusätzlich beobachtet
`OperationsData` den DOM per `MutationObserver` und findet seine Ziele
(`operations-projects-container`, `master-chat-sessions-list`, `ops-view-org`,
`ops-workflow-templates-mount`, `ops-view-usecase`, `ops-view-calendar`) immer wieder neu.
Der `setOperationsTab`-ENDPOINT (`POST /static/views/operations_view.html`) ist totes
Dekor — die Umschaltung macht ausschließlich der SubStateSwitch.

### 2.2 Tab-für-Tab: wer füllt heute was, was ist nativ bereit?

| Tab (Capture-Pane) | Live-Füller heute | Natives Modul | Bereitschaft / Lücke |
|---|---|---|---|
| **Projekte** (`#operations-projects-container`) | Eigenbau in `OperationsData.tsx`: Karten aus `GET /projects/overview`, Filter/Suche, Detail-Modal (Übersicht/Dateien-Zähler/Bericht via `GET /vault/file`), Archiv-Button, Chat-Sprung per DOM-Klick auf `#ops-subtab-btn-chat` | `org/ProjectsOverviewPanel.tsx` (+ `ProjectCard`, `ProjectFilesPanel` mit echten Dateien aus `GET /projects/{id}/files`, `EconomicsKpiBar`) in `OrgOperationsView` (Projekt-Zentrale-Tab) | **~85 %.** Fehlt: Berichts-Viewer (Hauptdokument-Text, nativ nur Badge „Bericht“), Archiv-Aktion (Backend-Route `POST /projects/{id}/archive` **existiert nicht** — der Live-Button postet ins Leere und schluckt den Fehler; entweder Button streichen oder Backend-Route als separates Ticket), Chat-Sprung als Callback statt DOM-Klick. |
| **Chat** (`#ops-view-chat`) | `MasterChatCore.tsx` (539 Z., `ChatCore`-Portal) + `MasterChatData.tsx` (Kontext-Meter/Kosten/Kompakt-Button). Sessions-Liste zusätzlich als Textliste in `OperationsData` (`#master-chat-sessions-list`, nur Anzeige) | `views/chat/`: `MasterChatView` (169) + `useMasterChat` (419) + `chatStream`/`streamParser` (208/218) auf `ChatPanel` | Modul ist der sauberere Engine-Pfad, aber **~70 % Parität**: Es fehlen Inbox-Brücke, Quarantäne-Schalter, SOUL-Modus pro Profil, Provider-/Modell-Overrides mit Preis-Lookup, Kontext-Status + Kompaktieren, Prompt-Optimize. Details §2.4. |
| **Kanban** (`#ops-kanban-columns-container`) | `views/KanbanBoard.tsx` (586 Z.): 5 Spalten, Drag&Drop (`PATCH …/status`), Approve, Bulk (move/assign/tag), Filter (Suche/Assignee/Prio), Board aus `GET /kanban/tasks` + Profile | `views/operations/OperationsKanbanView.tsx` (295) + `useKanban`/`useKanbanActions`, `KanbanToolbar`, `BulkActionBar`, `TaskDetailDrawer`, `ArchivePanel`, `GanttGraphPanel`, `NewTaskModal` | **Nativ ist ein Superset** (Board/Gantt/Graph, Meta/WIP, Stats, Archiv-Liste, Detail-Drawer mit Kommentaren, Quality-Review + Override, HITL, Undo-Token). Keiner der beiden pollen/SSE — Aktualisierung nur per Reload nach Aktionen (keine Regression). Dashboard-Mount von `KanbanBoard` ist tot (kein Ziel-Container im nativen Dashboard). |
| **Organisation** (`#ops-view-org`) | `OrgOperationsView` wird von `OperationsData` **bereits nativ** in die Pane portalt (Capture-Flow-Chart bleibt als modusabhängiger Unterbaum stehen) | `views/org/OrgOperationsView.tsx` (255) mit `OrgHierarchyPanel` (Flow/Grid), `BudgetsPanel`, `ProjectsOverviewPanel` | **Live-nativ.** Beim Shell-Switch entfällt nur die Capture-Hülle. Classic-Rendering (`renderOperationsOrgChart` aus `operations_kanban.js`) wird nur fürs Capture-Grid gebraucht — nativ ersetzt durch `HierarchyTree`. |
| **Workflows** (`#ops-workflow-templates-mount`) | `WorkflowsView` wird **bereits nativ** portalt (trotz Mount-Namens „templates“ die volle View) | `views/workflows/` (27 Dateien): Tabs Studio( Matrix-Editor)/Templates/Runs/Schedule, DAG-Tools, Checkpoints | **Live-nativ.** Nur Shell-Wechsel. |
| **n8n-Automation** (`#ops-view-automation`) | `OperationsData` setzt per MutationObserver den Capture-iframe (`#automation-n8n-iframe`) auf `/n8n-proxy/` (Auto-Start des Containers serverseitig im Proxy) | `views/automation/N8nAutomationView.tsx` (50 Z.): iframe `/n8n-proxy/` + externer Link | **Live-äquivalent.** Natives Modul direkt einhängen; Proxy-Verhalten (Auto-Start, Asset-Rewrites, WS `/n8n-proxy/rest/push`) unverändert serverseitig. |
| **Kalender** (`#ops-view-calendar`) | `CalendarView` wird **bereits nativ** portalt | `views/calendar/` (15 Dateien): Kalender/Grid/Quick-Add/EventModal, Quellen+ICS, Booking-Typen | **Live-nativ.** Backend `operations_calendar.py` Prefix `/api/v1/calendar` (Events CRUD, Sources+Sync, ICS import/export, Booking, Focus-Slots, OAuth, NL-Query). |
| **Usecases** (`#ops-view-usecase`) | `UsecaseCatalogView` wird **bereits nativ** portalt | `views/usecases/` (6 Dateien): Katalog mit Filtern (Scope shortlist/archive, Rating, Evidence), Sources-Panel, Scout, Discard/Rating/Delete | **Live-nativ.** Backend `usecase_catalog.py` Prefix `/api/usecases` (query/sources/url/scout/discard/rating). |

### 2.3 Classic-Skripte, die noch geladen werden

| Skript | Lader | Zweck im Capture | Nativer Ersatz |
|---|---|---|---|
| `/static/js/kanban_gantt_graph.js` | HANDLER `setOpsKanbanViewMode` (`legacyActions.ts`, lazy `<script>` bei erstem Board/Gantt/Graph-Klick; ohne Fenster-Funktion Toast „nicht geladen“) | Umschalten der Capture-Kanban-Ansichten Board ↔ Gantt ↔ Graph (`window.setOpsKanbanViewMode`) | `operations/GanttGraphPanel.tsx` (Gantt-Tabelle + Layer-Graph) im `OperationsKanbanView`-Modus-Umschalter — **kein Skript nötig**. |
| `/static/js/operations_kanban.js` | HANDLER `setOpsOrgViewMode` (nur Grid-Modus, wenn Chart-Container leer) | `setOpsOrgViewMode` + `renderOperationsOrgChart(org-chart-Daten)` fürs Capture-Grid | `org/OrgHierarchyPanel` (Flow/Grid-Umschalter) + `HierarchyTree` (interaktiver Baum) — **kein Skript nötig**. |
| `/static/js/auth_manager.js` | HANDLER `withAuthManager` (nur Settings/Accounts) | Passkey-/User-Verwaltung Classic | Nicht P4 (Settings-Domäne, unberührt lassen). |
| `component_design_studio.js`, `css_live_studio.js` | `Sidebar.tsx` (`scriptLaden`) | Design-Studio global | Nicht P4 (Design-Domäne, unberührt lassen). |

Verbleibende Handler rund um die Skriptlader: `setOpsKanbanViewMode`,
`setOpsOrgViewMode` (HANDLERs). Sie definieren Fenster-Funktionen, die nur das geladene
Classic-Skript bereitstellt — nach dem Shell-Switch sind sie obsolet (Grep: keine
anderen Aufrufer außerhalb der Captures zu erwarten, vor Streichung verifizieren).

### 2.4 Chat im Detail: `MasterChatCore` (live) vs. `views/chat/` (nativ) + Inbox-Brücke

**Live-Pfad** (`MasterChatCore` → `ChatCore` in `#ops-view-chat`):
Profile (geteilter Cache `chatProfiles.ts`, einmalig), Sessions
(`GET /api/chat/sessions`, 20-s-Tick), Verlauf (`…/{id}/messages`), Senden
`POST /api/chat/stream` (delta/…/done, `session_id` aus `done` übernehmen, Sessions neu laden),
Modus Direct/Mission, Reasoning (`mittel` default), Anhänge (`POST /api/chat/upload` →
Pfad wird als `[Datei angehängt: …]`-Zeile mitgesendet), Provider-/Modell-Overrides
(session-lokal, Preis-Lookup aus `GET /api/llm-providers/prices` inkl. `?refresh=1`,
Modellliste aus `/api/llm-providers/models`, Provider aus `/api/llm-providers/available`),
SOUL-Modus pro Profil (`POST /api/hermes/profiles/{id}/soul-mode`, optimistisch + Reload +
`archon:profiles-changed`-Broadcast an alle Instanzen), Quarantäne
(`GET/POST /api/chat/quarantine`), Kontext (`GET /api/chat/context-status`, Fehlertext
unverfälscht), Kompaktieren, Prompt-Optimize über `POST /api/help/ask`
(`{view_id:"prompt_studio",…}` — **nicht** `/api/prompts/optimize`; Rückgabe `answer`),
SurePrompts/Preis-Katalog als Dialog-Events (P5d). Kopfkommentar („Senden folgt“,
`onSend` wird nicht übergeben) ist veraltet — `senden` ist verdrahtet.

**Der Kompakt-Bug:** Beide Live-Schichten posten `POST /api/chat/compact-session` mit
**leerem Body**, das Backend verlangt aber `{session_id (Pflicht), model?}`
(`context_meter.py:115–117`) → 422. `MasterChatCore` loggt nur `console.warn`,
`MasterChatData` zeigt „fehlgeschlagen (422)“. Nativ korrekt mit `session_id` senden
(oder Button erst nach Verifikation aktivieren). Der Stream selbst emittiert
`compaction_marker`-Events — der native `streamParser` verarbeitet sie bereits.

**Nativer Pfad** (`views/chat/`): `useMasterChat` (Sessions/Verlauf/Rename/Upload,
SSE-Turn über `chatStream` mit eigenem `fetch` statt `apiFetch`, `streamParser` für
`delta/chunk/mission_created/compaction_marker/error/done`), `SessionSidebar` (Filter,
Rename, Neu), `ChatPanel` mit Modell-Picker (`GET /api/models`), Direkt/Mission-Umschalter,
Retry am letzten Turn. Fehlende Parität gegenüber live:

1. **Inbox-Brücke** (s. u.) — komplett abwesend.
2. **Quarantäne** (Status + Toggle pro Profil) — abwesend; Backend sperrt den Stream
   serverseitig, UI muss den Zustand wenigstens anzeigen.
3. **SOUL-Modus pro Profil** (Pills + `POST …/soul-mode`) — abwesend.
4. **Kontext-Meter + Kompaktieren** (`context-status`/`compact-session` mit `session_id`) — abwesend.
5. **Preise/Provider:** Nativ nur Modellliste (`/api/models`, bare Strings) ohne
   Preis-Anzeige, Provider-Filter oder Refresh; live hat Preis-Lookup inkl. OmniRoute-
   Präfix-Auflösung und Sentinel-Filter.
6. **Prompt-Optimize:** Live über `/api/help/ask`; nativ gar nicht. (Backend-Alternative
   `/api/prompts/optimize` mit `{prompt}` existiert und liefert 5-Felder-Prompt bzw.
   200-Fallback — bei der Konsolidierung einen Pfad wählen, s. Agenten-Spec §2.7.)
7. **Diktat/TTS:** Weder `components/chat` noch `views/chat` haben SpeechRecognition/
   speechSynthesis (nur Retry/Copy/Markdown in Bubbles). Classic hatte Diktat im
   Master-Chat ebenfalls (Capture-Buttons) — für Parität ergänzen oder streichen.

**Inbox→MasterChat-Analyze-Brücke (P5b, erhalten):**

- Sender (`views/inbox/InboxView.tsx:341–365`, „In Konsole“): baut Text aus
  Titel/From/Datum/Quelle/Body (bricht mit Fehler ab, wenn der Body leer ist), setzt
  `sessionStorage["archon:inbox-analyze-pending"] = text` **und** dispatcht
  `archon:inbox-to-chat {content}` (Live-Fall), dann Navigation nach `/app/operations`.
- Konsument (`MasterChatCore.tsx:276–301`): Event-Listener ruft sofort `senden(content)`;
  beim Betreten von Operations wird der sessionStorage-Intent einmalig gelesen+gelöscht
  und nach 900 ms gesendet (`sendenRef` gegen stale Closures). Gesendet wird mit dem
  jeweils aktiven (bzw. ersten) Profil bzw. Default — kein Profil wird übertragen.
- Stolpersteine für den Rebuild:
  1. Der Intent feuert **tab-unabhängig**: Heute sendet der Chat auch, wenn der
     Projekte-Tab sichtbar ist (Portal hängt im versteckten Pane). Nativ muss der
     Konsum die Shell auf den Chat-Tab schalten (oder die Nachricht sichtbar in den
     Verlauf legen), sonst „verschwindet“ die Analyse.
  2. 900-ms-Verzögerung existiert, weil Profile/Sessions beim Mount noch laden.
     Nativ: senden erst nach `profilesLoaded && sessionsSettled`, einmalig (Pending
     vor dem Senden löschen — Reihenfolge wie heute).
  3. Doppelauslösung vermeiden: Event **und** Pending können beide feuern (Live-Fall).
     Heute entschärft durch `sessionStorage.removeItem` + single-flight `streamt`-Guard
     in `senden`; nativ denselben Guard (ein In-Flight-Turn) beibehalten und zusätzlich
     Pending beim Event-Konsum ebenfalls löschen.
  4. Profilwahl: Die Brücke überträgt nur Text. Optional `detail.agentId` künftig
     mitschicken (Inbox kennt kein Zielprofil) — Kompatibilität: fehlendes Feld = Default.

### 2.5 Backend-Verträge Paket 4 (verifiziert)

| Bereich | Endpunkte (Methode/Pfad) | Hinweise |
|---|---|---|
| Kanban | `GET /api/operations/kanban/tasks?archived=` → Spalten-Buckets; `POST …/tasks` `{title,…}` (Admin, Ersteller aus Session); `PATCH …/tasks/{id}/status` (beide UIs nutzen **PATCH**); `GET …/tasks/{id}`; `POST …/tasks/{id}/comments`; `POST …/approve`; `POST …/quality-review` (+`/override`); `POST /api/operations/kanban/tasks/{id}/hitl` (`kanban.py`); `POST /api/operations/kanban/bulk` → `{affected_count,undo_token}`; `POST …/bulk/undo` `{undo_token}`; `GET/POST …/kanban/meta` (WIP/Palette); `GET …/kanban/stats`; `GET …/kanban/gantt?default_hours=`; `GET …/kanban/graph`; `POST …/kanban/reset-zombies` | Tasks-Status `review` = Approval-Gate (kein Auto-Start). `toggleOpsKanbanArchive` im Bus postet auf `…/tasks?archived=true` — das ist die **GET-Liste**, kein Toggle (toter ENDPOINT). |
| Projekte | `GET /api/operations/projects/overview?refresh=` → `{total,all,in_progress,completed,planned,archived}`; `GET …/projects/{id}/files`; `GET/PUT …/projects/{id}/meta`; `GET /api/operations/vault/file?path=` (+`/vault/find`); `GET /api/operations/kpi/output-economics` | **Kein** `POST …/archive` (Live-Button tot). `GET /api/v1/agent/{id}/projects` ist ein anderer, agentenbezogener Endpunkt. |
| Org | `GET /api/operations/org-chart` (5-s-Cache, `{tier1_executive,teams,total_agents}`); `GET/POST/DELETE /api/operations/org-hierarchy` (POST `{nodes,links}`, DELETE = Reset auf 6 Standard-Teams, beide Admin); `GET/POST /api/operations/org/budgets` (409 bei Cap-Opt-out); `GET/POST /api/operations/governance/concurrency` (Admin) | Bus-Bug: `resetOrgHierarchyToDefault` ist als **POST** gemappt (speichert statt zu resetten) — nativ DELETE über `useOrgActions.resetHierarchy` (2-stufig). `saveCurrentOrgHierarchy`-HANDLER postet nur Flow-Nodes mit leeren `links` — die native `HierarchyTree` ist die SSOT-geführte Wahrheit. |
| Workflows | `GET/POST /api/v2/workflows/templates`, `DELETE …/{tpl_id}`, `POST …/{tpl_id}/run`, `POST …/templates/import-n8n`; `POST /dag/run`, `GET /dag/runs[/{id}]`, `POST …/resume`; `GET/POST /schedules`, `DELETE …/{id}`; `GET /events`, `POST /events/emit`, `POST /events/{id}/replay`; `GET/POST /event-policies`; `GET /node-plugins` (+Marketplace install/delete/custom); `GET/POST /api/operations/workflows/checkpoints[/{id}/resume]`, `POST …/runs/{id}/resume-suspended`; `GET /dag/schema`, `POST /dag/validate`, `POST /dag/mermaid` (unter `/api/operations/workflows/dag/…`) | Entspricht exakt `workflows/endpoints.ts`. Start materialisiert Kanban-Tasks (async). |
| Kalender | Prefix `/api/v1/calendar`: `GET/POST /events`, `PATCH/DELETE /events/{id}`, `POST …/invite|rsvp|push`, `POST /quick-add`, `GET /focus-slots`, `GET/POST/DELETE /sources` (+`/{id}/sync|watch`), `POST /import-ics`, `GET /export.ics`, `GET/POST/DELETE /booking-types`, `GET/POST /booking/{slug}`, `GET /resources`, `GET /free-busy`, `GET/POST /oauth/config`, OAuth-Start/Callback, `POST /nl-query`, `POST /maintenance/run` | Writes admin-gated (503 sonst) — UI-Banner, kein Defekt. Zusätzlich WS-Router (`ws_router`) im Backend; nativ nicht konsumiert. |
| Usecases | Prefix `/api/usecases`: `GET /query?scope=shortlist\|archive&…` → `{total,items}`, `GET/POST/PATCH/DELETE /sources[/{id}]`, `POST /url`, `POST /scout`, `POST /discard`, `POST /rating`, `DELETE /entry/{id}` | Native `PAGE_SIZE = 48` (Legacy-Parität); Live-`OperationsData` fetcht `?limit=60` nur für die (inzwischen native) Portal-View — beim Switch alleinige Wahrheit ist die native View. |
| Chat | `GET /api/chat/sessions?profile_id=`; `GET …/{id}/messages`; `POST …/{id}/rename` + `PATCH …/{id}` `{title}`; `POST /api/chat/stream` (SSE, s. Agenten-Spec §2.5); `POST /api/chat/upload` (Multipart, 25 MB); `GET /api/chat/context-status?session_id=&model?` → `{used_tokens,max_tokens,…,compacted_parts}`; `POST /api/chat/compact-session` `{session_id (Pflicht),model?}`; `GET/POST /api/chat/quarantine`; `GET /api/guardian/stats?timeframe=all` (Kosten) | Kompakt ohne `session_id` = 422 (Live-Bug, §2.4). |
| n8n | `/n8n-proxy/` + `/{path:path}` (alle Methoden) + WS `/n8n-proxy/rest/push` (`proxies.py:180–354`), Auto-Start des `n8n`-Containers bei gestopptem Zustand, Asset-Rewrites auf `/n8n-proxy/…` | iframe-Src zeigt auf den Proxy; externer Link `/n8n-proxy/`. Kein REST-Contract der UI nötig. |
| Projekte/Vault | s. o. `vault/file` unter Operations-Prefix; alternativ `/api/vault/file` (`vault.py`) — OperationsData nutzt die Operations-Variante. | Beim Portieren **eine** Variante wählen und Response-Shape pinnen (`{content}` vs `{text}`). |

### 2.6 Teilschritte 4a / 4b (empfohlen, ohne Regression)

**Vorbereitung (in 4a enthalten):** Neue Shell `views/operations/OperationsShellView.tsx`
(oder `OperationsView.tsx` umbauen; der 35-Zeilen-Platzhalter wird ersetzt):
8 Tabs mit denselben Slugs wie die Capture-Panes
(`projects, chat, kanban, org, workflows, automation, calendar, usecase`), alle Panels
**gemountet** und nur ein-/ausgeblendet (Chat-Stream und Kanban-Zustand überleben
Tab-Wechsel — Muster wie Boardroom-Desk). Das alte `opsTabs.ts` (6 Tabs, Bild-Icons)
wird auf die 8 Capture-Tabs erweitert oder durch die Shell ersetzt; `OpsTabStrip`
weiterverwenden. Deep-Link-Parameter `?tab=<slug>` auslesen (für
Redirects `/master-chat` → `chat`, `/workflow-engine` → `workflows`,
`/automation` → `automation`, `/chat|/workflows|/calendar|/usecases|/org` aus dem
Registry-Schattenpfad → entsprechender Tab). Redirects in `App.tsx` (P2-File)
koordiniert auf `…/operations?tab=…` umstellen.

**4a — Shell + Tabs ohne Chat-Engine-Wechsel:**

- Tabs Projekte (Port aus `OperationsData` nach `views/operations/ProjectsPanel.tsx`:
  Overview-Badges, Filter/Suche, Detail-Modal; Bericht-Viewer via `vault/file` mit
  MarkdownView statt `<pre>`; Archiv-Button **streichen**, bis eine Backend-Route existiert;
  Chat-Sprung als `onOpenChat`-Callback der Shell), Organisation
  (`OrgOperationsView` direkt), Workflows (`WorkflowsView` direkt), Kalender
  (`CalendarView` direkt), Usecases (`UsecaseCatalogView` direkt),
  n8n (`N8nAutomationView` direkt), Kanban (`OperationsKanbanView` nativ — ersetzt
  `views/KanbanBoard.tsx` inkl. Gantt/Graph statt Classic-Skript),
  Chat (**Übergangsweise** `ChatCore`-Wrapper mit der Logik aus `MasterChatCore` +
  `MasterChatData` als `views/operations/MasterChatTab.tsx`: SSE, Sessions, Kontext/Kosten,
  Kompakt **mit** `session_id`, Quarantäne, SOUL-Pills, Preis-Overrides, Inbox-Brücke §2.4).
- `+ Aufgabe`-Button im Kanban: nativer `NewTaskModal` der Operations-Module intern;
  externer Aufruf über `archon:open-dialog {name:"openNewTaskModal"}` (DialogHost/P5d)
  bleibt bestehen (Inbox „Task erstellen“ dispatcht `openOpsNewTaskModal` — Namens-
  differenz im Switch mit P5d klären, nicht stillschweigend umbenennen).
- Switch: `GENERATED_VIEWS["operations"]` → Shell (einzeilig in `generated/index.ts`,
  analog Agenten-Spec §4.0); DataLayer-Mounts für `operations`
  (`KanbanBoard`/`MasterChatData`/`MasterChatCore`/`OperationsData`) entfernen
  (P2-`App.tsx`, koordiniert; der tote Dashboard-Kanban-Mount gleich mit).
- Löschen: `generated/OperationsView.tsx` + `Operations*SubView` (8),
  `generated/AutomationView.tsx` + `Automation*SubView` (8),
  `generated/MasterChatView.tsx` + `MasterChat*SubView` (8), Index-Einträge,
  `OperationsData.tsx`, `MasterChatData.tsx`, `MasterChatCore.tsx`,
  `views/KanbanBoard.tsx`, DataLists-Eintrag `operations` (Mission-Control-Liste —
  vor Löschung prüfen, ob die MC-Liste anderweitig einen Native-Eigner hat; sonst
  Eintrag behalten).
- Handler-Kandidaten nach 4a (Grep-Pflicht): `setOperationsTab` (ENDPOINTS, tot),
  `loadOperationsProjects` (ENDPOINT; Sync-Verhalten baut die Shell nativ nach),
  `loadOperationsData` (HANDLER; Dashboard-Sync?), `renderOperationsProjects`/
  `setProjectsFilter` (keine Einträge — nichts zu streichen),
  `openNewTaskModal` (kein HANDLER — Dialog-Dispatch bleibt).

**Klick-Tests 4a:** Jeder der 8 Tabs lädt seine Daten (Netzwerk: keine Portal-Polling-
Artefakte, keine Capture-Texte); Projekte: Filter/Suche/Detail/Bericht; Kanban:
Board/Gantt/Graph umschalten (kein `<script>`-Load im Netzwerk), Karte ziehen
(`PATCH …/status`), Detail-Drawer mit Kommentar + Quality-Review + HITL, Bulk
Move/Assign/Tag + Undo-Toast, Archiv-Liste, WIP-Speichern, Neue-Aufgabe-Modal;
Org: Flow/Grid-Umschaltung ohne Skript-Load, Hierarchie speichern/reset (2-stufig),
Budgets/Concurrency speichern (503-Banner als Nicht-Admin);
Workflows: Studio/Templates/Runs/Schedule laden, Template starten erzeugt Tasks;
Kalender: Monat/Liste, Anlegen/Bearbeiten/Löschen, Quellen-Sync, ICS-Export;
Usecases: Query-Filter, Rating/Discard, Sources-Panel;
n8n: iframe lädt `/n8n-proxy/` (ggf. Auto-Start abwarten), externer Link;
Chat (Übergang): wie Live (4b-Tests unten) inkl. Inbox-Brücke aus der Inbox heraus:
„In Konsole“ landet sichtbar im Chat-Tab mit gesendeter Nachricht;
Deep-Links `/app/master-chat`, `/app/workflow-engine`, `/app/automation` landen auf
den richtigen Tabs.

**4b — Chat-Engine konsolidieren + Classic-Reste entfernen:**

- `MasterChatTab` (4a) durch `views/chat/MasterChatView` ersetzen, nachdem die
  Paritätslücken aus §2.4 in `useMasterChat`/`MasterChatView` geschlossen sind:
  Inbox-Brücke (Listener + Pending + Tab-Wechsel durch die Shell per Callback/Prop),
  Quarantäne-Status/-Toggle, SOUL-Pills (`POST …/soul-mode` + `archon:profiles-changed`-
  Reload), Kontext-Meter/Kompakt (mit `session_id`), Preis-Anzeige + Provider-Filter
  (`/llm-providers/prices` GET, `?refresh=1` als GET), Prompt-Optimize (Pfad wählen:
  `/api/help/ask` wie live **oder** `/api/prompts/optimize` — Ergebnis-Abweichung
  dokumentieren), optional Diktat/TTS in `components/chat` (Muster Agenten-Spec §3.5).
- Classic-Lader streichen: `setOpsKanbanViewMode` inkl. `kanban_gantt_graph.js`-Load,
  `setOpsOrgViewMode` inkl. `operations_kanban.js`-Load/`renderOperationsOrgChart`-Fallback.
- Handler-Kandidaten nach 4b: `setOpsKanbanViewMode`, `setOpsOrgViewMode`,
  `autoAlignOrgHierarchy`, `saveCurrentOrgHierarchy` (HANDLER; ENDPOINTS-Dopplung —
  nativ ist `useOrgActions.saveHierarchy`), `loadOrgHierarchyPreset`,
  `saveOrgHierarchyPreset`, `undoLastOrgLayout`, `resetOrgHierarchyToDefault`
  (ENDPOINTS, POST-statt-DELETE-Bug), `clearOpsKanbanSelection`, `executeBulkDelete/Move/Tag`
  (HANDLERs; ENDPOINTS-Dopplungen prüfen), `toggleOpsBulkAssignMenu/MoveMenu/TagMenu`,
  `dismissOpsUndoToast`, `triggerOpsBulkUndo`, `onOpsKanbanFilterChange`,
  `saveOpsKanbanWip` (ENDPOINT), `toggleOpsKanbanArchive` (ENDPOINT, Methoden-Bug).
  Vor jeder Streichung Repo-grep ohne Captures (einige Namen könnten in anderen
  Generated-Views — Dashboard/Mission-Control — noch vorkommen).

**Klick-Tests 4b:** Chat-Parität wie 4a-Übergang (Senden/SSE/Mission/Upload/Rename/
Neue Session/Retry) plus: Inbox-Brücke (s. o.), Quarantäne an/aus blockiert Stream
sichtbar, SOUL-Pill wechselt serverseitig (Reload-Check), Kontext-Meter zeigt
`context-status` oder ehrlichen Fehler, Kompaktieren mit `session_id` läuft (kein 422),
Preis-Refresh per GET, Prompt-Optimize ersetzt Composer-Text, Kanban Board/Gantt/Graph
ohne Netz-Skript und ohne „nicht geladen“-Toast, Org-Grid ohne `operations_kanban.js`.

**Fallback:** Falls 4b die Chat-Parität nicht rechtzeitig erreicht, bleibt der
4a-Übergangs-Chat (`MasterChatTab` auf `ChatCore`) dauerhaft stehen — er ist funktional
vollständig; der Schritt ist dann nur Kosmetik/Architektur und kann entfallen.

---

## 3. Konsolidierter Umsetzungsplan (Reihenfolge & Zuordnung)

| Reihenfolge | View/Paket | Wiederverwendbar (nativ) | Zu bauen / zu portieren | Zu löschen nach Switch | Handler-Kandidaten (`legacyActions.ts`) |
|---|---|---|---|---|---|
| 1 | `log-stream` (P3) | `views/logs/` fast komplett (SSE-Probe, Polling, Audit mit Verify/Export/Detail, Comm) | Events-Tab (Workflow-Events), Header-Live-Badge ehrlich machen | `LogStreamView`+5 Substates, `LogStreamData`, `AuditLogTable` | 20 HANDLERs §1.2 + `sendOperationsBroadcast` |
| 2 | `showroom` (P3) | `views/showroom/` (Superset inkl. Mutationen/Sandbox/Trash/Reports) | Sandbox-Hinweistext korrigieren; Kategorie-Deep-Links verwerfen, PDF-iframe testen | `ShowroomView`+5 Substates, `ShowroomData` | 17 HANDLERs §1.3 |
| 3 | `ai-mastermind` (P3) | `views/boardroom/` (Debatte/Historie/Frameworks/WarRoom/Desk, SSE, Kill-Switch) | Entscheiden: MoA-Config, Diktat, Chairman-Override, Custom Slots (jeweils klein) | `AiMastermindView`+3 Substates, `BoardroomData` | 24 HANDLERs §1.4 + `loadBoardroomHistory` |
| 4 | `plugins` (P3) | Nur `PluginsData`-Logik (Fetch/Timeout) + Backend; Guardian-Panels als UI-Muster | **Neue** View `views/plugins/` (Liste/Suche/Pillen/Toggle/Reload/Config/Discover) | `PluginsView`, `PluginsData`, DataLists-Plugins-Eintrag | `loadPluginSettingsRegistry`, `filterPluginSettingsRegistry` |
| 5 | Operations **4a** (P4) | Org/Workflows/Calendar/Usecases (live-nativ), `operations/OperationsKanbanView`, `automation/N8nAutomationView` | Neue Shell (8 Tabs, gemountete Panels, `?tab=`), Projekte-Panel-Port (Bericht-Viewer), Chat-Übergangs-Tab (`ChatCore`+MasterChatCore-Logik inkl. Inbox-Brücke) | 27 Capture-Dateien (3 Routen × (1+8)), `OperationsData`, `MasterChatData`, `MasterChatCore`, `views/KanbanBoard` | `setOperationsTab`, `loadOperationsProjects`, `loadOperationsData` (§2.6/4a) |
| 6 | Operations **4b** (P4) | `views/chat/` (Engine, Sidebar, Parser) | Parität: Inbox-Brücke, Quarantäne, SOUL, Kontext/Kompakt (`session_id`!), Preise, Optimize; Classic-Lader ausbauen | Übergangstab aus 4a (Datei bzw. Importpfad) | Skript-Lader + Org/Kanban-Handler (§2.6/4b) |

**Echte Backend-Lücken, die vor dem jeweiligen Switch zu entscheiden sind:**

1. Kompaktieren ohne `session_id` → 422 (Live-Bug; nativ fixen, kein Backend-Ticket nötig).
2. Projekt-Archiv-Route fehlt (`POST /projects/{id}/archive` → kein Backend-Treffer);
   der Live-Button ist tot. Entweder Route bauen oder Button in 4a streichen.
3. MoA-Konfig/Diktat/Chairman-Override/Custom-Slots (Boardroom) — Produktentscheidungen,
   keine Blocker für den Switch.
4. Plugins-Discover/Toggle/Config sind Admin-gated — Nicht-Admin-UX (503-Banner)
   einplanen; `POST …/config` meldet Fehler als 200-`status:"error"`.
5. `resetOrgHierarchyToDefault` (Bus: POST) und `toggleOpsKanbanArchive` (Bus: POST auf
   GET-Liste) sind Legacy-Methoden-Bugs — im Rebuild gar nicht erst abbilden
   (DELETE Reset bzw. native Archiv-Liste aus `useKanban`).

## 4. Risiken & Verifikationshinweise

- Zeilennummern in `legacyActions.ts`/`App.tsx` driften durch P2/P5d — vor jedem Switch
  die Mounts (`DataLayer`), Dialog-Event-Namen und Handler-Einträge im aktuellen Stand
  erneut greppen; diese Spec nennt Namen und Pfade, keine Zeilen als Vertrag.
- Die Portal-Datenschichten entfernen Capture-`data-legacy-click` teilweise selbst
  (`LogStreamData`, `ShowroomData`) — nach dem Switch darf kein Handler mehr auf
  Capture-DOM-IDs (`#ops-*`, `#logstream-*`, `#showroom-*`, `#boardroom-*`) zeigen;
  Grep auf diese Präfixe in `legacyActions.ts` ist Teil der Abnahme.
- SubStateSwitch bleibt für andere Routen bestehen (Agenten-Kader u. a.) — Paket 3/4
  löscht nur die eigenen Snapshot-Einträge in `generated/substates/index.ts`
  (`log-stream`, `showroom`, `ai-mastermind`, `operations`, `automation`, `master-chat`).
- Chat ist sicherheitsrelevant (Quarantäne, Sanitizer, Upload): Beim Engine-Wechsel
  (4b) die SSE-Event-Verarbeitung (`blocked`/`chunk` nicht verschlucken) und Upload-Pfad
  (`[Datei angehängt: …]`) aus der Live-Implementierung testgetrieben übernehmen.
- n8n-iframe und Showroom-iframes sind die einzigen erlaubten Einbettungen; Sandbox-
  Attribute (`allow-scripts allow-forms` ohne `allow-same-origin` für Apps) nicht aufweichen.
