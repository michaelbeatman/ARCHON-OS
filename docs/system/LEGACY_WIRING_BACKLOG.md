# Legacy-Wiring-Backlog (Audit 12.12.2026)

Zweck: Arbeitsliste für den geordneten Abbau der Legacy-Verdrahtung (M145-Fortsetzung)
und für Nachbauten mit Antigravity. Design-ReThink/Theme erst danach (User-Entscheidung
12.12.2026). Klasse D (Abschaltung) wird **vor** Umsetzung erneut besprochen.

Methode: mechanischer Abgleich aller `data-legacy-*`-Referenzen in `ui/src` gegen
Bus-Handler (`legacyActions.ts`), geladene Classic-Skripte und Backend-Endpunkte
(Skripte lokal: `.hermes/legacy_audit.py`, `.hermes/legacy_audit2.py`).
„Offen“ heißt: kein echter Handler gefunden bzw. nur generisches Fallback-Verhalten.
Vor jedem Nachbau per Klick in `/app` verifizieren (einige Views sind nativ ersetzt).

## Erledigt in dieser Runde (nicht erneut anfassen)

- **Gateway-Manager**: echte Ports (`open/close/fetch/start/stop/toggleAutostart/
  stopAll/saveIdleTimeout/toggleActive`) mit Render + Widget-Update; flache
  Vorab-Handler ersetzt. Backend: `/api/v1/gateway/{list,start,stop,autostart,
  stop-all,config}` (`archon/routers/gateway.py`).
- **ERP**: `saveErpItemFromDrawer`, `saveCurrentErpItem`, `submitErpOfferDocument`,
  `open/closeErpBankImportModal`, `submitErpBankImport`, `loadErpBankTransactions`
  als Bus-Ports aus `static/erp_studio.js` (POSTs mit Erfolgsprüfung; D-16-Honest-
  Fehlerpfad beim Beleg). `handleErpBankFileSelect` Bestand (Größen-Guard) gilt.
- **Privacy-Modal**: Open-Port inkl. Privacy-Status-Fill (`/api/llm-providers/
  privacy-status`); Close über DialogHost-Alias.
- **Brain-Theme-Close**, **Approvals-Subtab-Fallback** (`switchSubViews`).
- **SYNC-Buttons**: Verdrahtung für Mission-Control (`fetchMissionControlData`),
  Operations/Kanban (`archon:operations-refresh`), Agenten (`archon:profiles-changed`).
- **B**: Passkey-Familie (`passkey_hitl.js`, Lazy-Load), AuthManager-Familie
  (`auth_manager.js`, Lazy-Load, nur die 4 referenzierten Methoden),
  `verifyZeroEgressSettingsPosture` + ContextCompactor Load/Save als Ports.
- **C**: `switchResearchSubTab`, `setDesignSubTab` als echte Handler
  (`switchSubViews` statt Namens-Heuristik).
- **Agenten-Chat-Send**: echter Port (`POST /api/chat/stream`, SSE-Deltas,
  User-Bubble mit Resend, Copy/Speaker-Aktionen, Retry-Handler,
  `speakAgentMessage`). Bus-Konventionen: Anhänge werden vom Bestand in den
  Text inliniert (kein Upload-Flow mehr), Bubbles im Load-Render-Stil,
  Streaming als Klartext (kein Markdown).

## P0-Aufräumen (erledigt 12.12.2026)

- **22 tote Handler gestrichen (154 Zeilen)**: u. a. CRM-Drawer-Dubletten
  (`loadContacts`, `openContactDrawer` — Classic `crm_studio.js` führt),
  Marketplace-Familie, `setLanguage`, `renderOperationsProjects`,
  ERP-Altlasten (`selectErpAddress`, `openErpItemDrawer`,
  `openDocumentInTemplateEditor`) sowie die unerreichbaren
  `window.*`-Duplikatschlüssel der Passkey-Familie.
- **Auth-Schlüssel korrigiert**: Die Bestands-Handler `handleToggleAuth`
  (POST `/api/auth/toggle`) und `openOwnPasswordDialog` (DialogHost-Event)
  waren über die Dotted-Referenzen (`window.authManager.…` → Parse-Name
  `authManager.…`) unerreichbar — per Key-Rename erreichbar gemacht statt
  Lazy-Duplikate. Der falsche Plain-Port `renderSettingsUsersTable`
  (lud Profile statt Auth-User) gelöscht; Lazy-Classic gilt.
- **Nachverdrahtet**: Bank-Tx-Liste lädt beim Modal-Öffnen nach;
  Chat-Retry-Button in beiden Fehlerpfaden (SSE-`error` + Verbindungsfehler).
- **Routen**: `/v2` und `/login` → 302 auf `/app` (React prüft Session zentral
  und zeigt ihr eigenes Login-Gate). `/legacy` bleibt vorerst Fallback.

## A-Rest: Attrappen / fehlendes Markup (Antigravity-Nachbau)

1. **Approvals-Compliance-Panel**: Button ist verdrahtet
   (`setApprovalsSubTab('compliance')`), aber `#approvals-tab-compliance`
   existiert im Markup nicht → ehrlicher Toast. Panel (EU AI Act/GoBD) bauen.
2. **DashboardView ist eine Demo-Komponente**: Ansicht-Trio
   (Cockpit/Kanban/Audit) ohne Panels/Handler; Sync/Hilfe/Settings sind
   Demo-Toasts. Echte Dashboard-Komponente ist Redesign-Entscheidung.
3. **Inbox-Analyze-Button** (`inbox-modal-analyze-btn`): Classic bindet
   `onclick → dispatch_to_quickchat(payload)` beim Öffnen (static/index.html
   Z.4859, Payload-State `currentInboxModalPayload`). In React fehlt die
   Payload-Übergabe (InboxData → Bus). Als CustomEvent (`archon:inbox-analyze`
   mit Payload) oder Handler mit DOM-Reading umsetzen.
4. **SYNC für übrige Views**: dispatcht nur `archon:view-sync` (ohne Listener)
   + ehrlichen Toast. Zentrale Sync-Registry in App/Data-Komponenten nötig.
5. **Brain-Theme-Studio**: ~~nur Close verdrahtet~~ → mit P5d nativ gebaut
   (Galaxy per CSS-Variablen + localStorage, Quartz über
   `/api/v1/brain/quartz-config`).
6. **Gateway-Widget-Optik**: ~~funktional portiert, aber ohne Lucide-Icons~~
   → mit P5d nativ (Lucide, Widget-Update per Event + DOM-Status).

## B-Rest: nur in nicht geladenen Classic-Dateien definiert

Laufzeit heute: Totklick bzw. „Noch nicht verdrahtet“-Toast, außer wo unten
„generisch abgedeckt“ steht.

- **Settings-Editor-Familien** (`system_settings.js`, nicht geladen):
  Model-Routing-Editor (`load/saveModelRoutingSettings`, `renderModelRoutingRows`,
  `add/remove/collectModelRouteRow`), Autonomie-Module
  (`load/saveAutonomyModulesSettings` — Save-Handler-Existenz im Bus prüfen),
  `populatePasskeyUsersDropdown` (nur Dynamic-Endpoint, füllt Select nicht),
  `requirePasskeyForHitl`/`isDecisionPasskeyRequired` (nur Dynamic-Einträge).
- **Approval-Policies-Saves**: `savePolicySetting` (8×) aus
  `approval_policies_controller.js` — Handler-Existenz/Dynamic-Abdeckung prüfen,
  sonst Port auf die Settings-API.
- **Agenten-BotScreen/PbD/Marketplace** (`agent_profiles.js`, `skill_markt.js`,
  `prompt_studio.js`): `navigateCadreBotScreen`, `sendCadreBotScreenInstruction`,
  `toggleCadreBotScreenFullscreen`, `toggleBotScreenPbDRecording`,
  `emergencyAbortBotScreen`, `addPbDCommentary`, `insertAgentTabPromptTemplate`,
  `optimizeMasterChatPrompt`, `recruitSelectedMarketplaceTemplate`,
  `assignSelectedMarketplaceSkillToProfile`, `refreshCadreBotScreen`.
  Großer UI-Block — eigene Runde mit Antigravity (BotScreen-Interaktion).
- **Watchdog-Generiertansichten**: erledigt — mit Paket 2 (14.12.) ist
  `WatchdogView` direkt verdrahtet, Capture + Portal-Adapter gelöscht.
- **Chat-Polish** (nach Send-Port): Markdown-Rendering statt Klartext,
  User-Bubble-Edit (`editUserChatMessage`), Avatar/Name/Fancy-Cards wie im
  Classic (`appendAgentTabMessageBubble`), Dictation-Stop beim Senden ist
  verdrahtet, Attachment-Upload-Flow (`/api/chat/upload`) bewusst durch
  Bus-Inlining ersetzt.

## C-Rest: generische Namens-Heuristiken (falsch verdrahtet)

Dispatch-Reihenfolge in `installLegacyActions`: HANDLERS → Window-Funktion →
`invokeWindowLegacyExpr` (Window-Eval) → Namens-Heuristiken (`genericCopy`,
`genericDownload`, `genericTabSwitch`, `genericCollapse`, `genericDomAction`,
`genericFilter`, `genericSwitch`) → Dynamic-Endpoints.

- Jede Aktion, die nur über eine Heuristik „funktioniert“, bei Bus-Abbau durch
  einen echten Handler ersetzen (Kandidaten: `switchWatchdogSubTab`-Familie in
  toten Captures, weitere `set*Tab`-Namen ohne Handler).
- Zeilen-/Button-Finden per Sichttext (`findTarget`/`selectRow` mit
  `innerText`-Slug) ist i18n- und wortlautempfindlich — durch stabile
  IDs/Data-Attribute ersetzen.
- **Design-Studio-Freeze** (`/api/v1/ui/save-text-replacements`,
  `/api/v1/ui/save-full-html` in `archon/routers/ui.py`) schreibt
  `static/index.html`, die nur noch unter `/legacy`/`/v2`/`/login` ausgeliefert
  wird — in D deaktivieren oder aufs React-Markup umlenken (Design-Entscheidung).

## D-Blocker (Abschaltung — erst nach Rücksprache!)

- 6.333 `data-legacy-*`-Elemente in 162 Dateien (generierte Views/Substates/
  Dialogs sind die Live-Markup-Oberfläche via Barrels in `App.tsx`,
  `SubStateSwitch`, `DialogHost`); Substates sind 8–10-fache Capture-Duplikate.
- Bus `ui/src/lib/legacyActions.ts` (~5.600 Zeilen) inkl. Window-Eval-Pfad.
- Live geladene Classic-Skripte zur Laufzeit: `crm_studio.js`,
  `finance_controller.js`, `treasury_studio.js` (CRM/Finance 1:1),
  `component_design_studio.js` + `css_live_studio.js` (Sidebar/Design-Studio),
  `kanban_gantt_graph.js` + `operations_kanban.js` (Operations, lazy),
  `erp_studio.js` **nicht** geladen,
  neu B: `passkey_hitl.js` + `auth_manager.js` (lazy bei erstem Aufruf).
- Routen auf Classic-Shell: `/legacy`, `/legacy/{path}`, `/v2`, `/login`
  → `static/index.html`; `/hud`, `/mobile` → eigene statische Dateien.
- Login ist noch die Classic-Shell — für D auf React-Login/Redirect umstellen.

## Verifikation je Baustein

1. Klick in `/app` auf die konkrete Schaltfläche (kein Toast „Noch nicht verdrahtet“).
2. Netzwerk: erwarteter Endpunkt mit korrektem Payload (DevTools/Container-Log).
3. `npm run build` in `ui/` (tsc + vite) muss grün sein; danach Image-Rebuild
   (`docker compose build archon-os`) + Recreate, Bundle-Stichprobe per grep.

## Ausführungsplan D (Reihenfolge, Stand 12.12.2026)

Pro Phase: Build grün → Image-Rebuild + Recreate → Klick-Spotcheck → Commit/Push.
Entscheidungs-Tore sind markiert — dort wird vor Baubeginn kurz mit dem Owner gesprochen.

- **P0 Aufräumen** — erledigt (s. o.): tote Handler, Schlüssel-Fixes,
  `/v2`-/`/login`-Redirects.
- **P1 Settings-Dialoge nativ — Teilfortschritt 12.12.**: Das native
  Settings-System (`ui/src/views/settings/`, 6 Tabs) war bereits gebaut und
  registriert (`/settings`); die Modal-Tabs *users* und *update* sind jetzt
  darauf umgeschaltet (native `AuthPasskeyTab`/`BackupUpdateTab`),
  generierte Tabs gelöscht, obsolet gewordene Passkey-/Auth-Bus-Handler
  gestrichen (`auth_manager.js`/`passkey_hitl.js`-Lazyloads entfallen für
  diese Tabs; `handleCreateUserSubmit` bleibt für den noch vorhandenen
  NewUser-Dialog). Der *keys*-Tab (Service-Keys für n8n/Telegram/MCP —
  nicht die LLM-Provider-Keys des llm-Tabs) ist als native `ApiKeysTab`
  neu gebaut und umgeschaltet; generierte Tab + Create-Dialog gelöscht.
  Offen: nur noch design — je Tab entscheiden:
  native Entsprechung nutzen (llm/general/smtp/privacy existieren, Scope
  weicht teils ab) oder bauen. System-Tabs (P1e) nativ: services
  (Dienst-Karten mit Modell-/Rollen-Selects, Cache-Aktionen),
  frameworks (Boardroom-Editor mit Server-Gegenlesen) und credentials
  (React-Port des M98-Fragments: eingehende Tokens + Provider-Keys +
  OmniRoute-Scope) in `SettingsOpsTabs.tsx`; generierte Tabs gelöscht.
  Design-Tab (1.373 Zeilen, CDS-Studio) bleibt bis zum P6-Entscheid
  generiert. Suche + Kommunikation (P1f) nativ: globale Suche als
  Modal-State mit kuratiertem Index (`settingsSearchIndex.ts`, Scoring
  wie Classic, Sprung mit Fokus + Ring-Highlight); Comm-Tab mit echtem
  SMTP (Load/Save/Test), Telegram über Guardian-Plugin-Config (Token
  nur maskiert, Leer = unverändert) und n8n mit echtem Health-Ping
  statt Fake-Toasts. Die Kalender-Sync-Karte der Comm-Tab war im
  React-Modal bereits tot (Classic bindet seine eigene DOM-Kopie in
  der Kalender-Ansicht) und entfällt — Kalender-Einstellungen als
  eigener Baustein in der Kalender-Ansicht. Corporate-Tab (P1g) nativ:
  Firmen-Stammdaten (Auswahl/Neu/Speichern/Set-Active) + Vorlagen-Studio
  mit Live-Vorschau (sandboxed iframe statt innerHTML), Layout,
  Platzhalter-Chips, UStG-Panel und PDF/Druck-Gating wie Classic;
  ERP→Vorlagen-Brücke über sessionStorage-Intents (Modal-Initial-Tab +
  Pending-Dokument), die alten Dispatch-Pfade (setTab/openDocument…)
  sind damit abgelöst. Einzig verbleibender generierter Modal-Tab ist
  design (P6-Entscheid).
  Globale Save-Schaltfläche im Modal für native Tabs ausgeblendet.
  Kleine Settings-Blöcke (P1d) nativ: jev/memory/email-guard/validate als
  `/api/settings`-Block-Editoren + cost über `/api/guardian/config`
  (`SettingsPluginTabs.tsx`, inkl. Live-Test-Sandboxen); generierte Tabs
  gelöscht, Toggle-Bus-Handler gestrichen. Der globale Bus-Save sammelt
  jetzt nur Blöcke mit DOM-Anker — native Tabs verloren ihre IDs, ohne
  Guard hätte er Defaults (inkl. geleerten JEV-Key) zurückgeschrieben.
  Routing-Tab (P1b) nativ: `ModelRoutingPanel` (originalgetreuer Port:
  Load/Save `/api/settings/model-routing`, Autonomie-Selects, Support-Profil),
  Zero-Egress-Karte über Bus-Handler (bis P7) und eingebetteter
  `LlmProvidersTab` an Stelle der generierten Provider-Sektion +
  OmniRoute-Block (konsolidiert). Die generierten Kosten-Caps-Felder
  (`setting-routing-cap-*`) waren tot (kein Saver las sie) und wurden
  weggelassen — bei Bedarf als eigenes Feature mit Backend-Keys nachbauen.
  Kernel-Tab (P1c) nativ: `HermesConfigTab` (alle 14 Sektionen
  datengetrieben, Profil-Auswahl, SOUL-Global-Switch, Context-Compactor,
  Break-Glass, Raw-YAML); generierte Tab gelöscht, Bus-Kernel-/
  Compactor-/BreakGlass-Handler gestrichen. Die Autonomie-Modul-Karten
  (36 Module, Classic-`enrichAutonomyCardsAndThresholds`) fehlen nativ
  weiterhin — eigener Baustein im memory/autonomy-Block.
- **P2 ERP-Ansichten nativ — erledigt 13.12.**: `ItemsView` (P2a) und
  `OperationsErpView` (P2b) komplett nativ (Angebote/Pipeline/Verträge,
  Doc-Builder, Bank-Import als Komponenten-State); generierte Views +
  Substates + Drawer/Bank-Dialoge gelöscht, zugehörige Bus-Handler
  gestrichen. Verträge-Panel bleibt statischer Inhalt (kein Backend-
  Endpunkt) — bei Bedarf als eigenes Feature nachbauen.
- **P3 CRM nativ — erledigt 14.12.**: `AddressesView` + `ContactDrawer`
  (`ui/src/views/crm/`) ersetzen die Capture-Ansicht, 11 Substate-Kopien
  und den Drawer-Dialog: Kontakte/Kunden/Lieferanten als eine Tabelle
  mit Rollen-Filter (die Classic-Kunden-/Lieferanten-Views waren
  Banner-only), Nachrichten-Feed, Kalender, Bericht, Drawer mit
  Übersicht/Nachrichten/Kaufmännisch/Vorgänge/Ansprechpartner/DSGVO.
  Ansprechpartner persistieren jetzt über `ansprechpartner_json`
  (Classic hängte sie nur ins DOM); Diktat per MediaRecorder ohne
  alert/confirm; Dokumenten-Builder nur mit Server-Bestätigung.
  Zugehörige Bus-Handler (Drawer-/Doc-Familie) gestrichen.
- **P4 Finance nativ — erledigt 14.12.**: `FinanceView` + `TreasuryStudio`
  (`ui/src/views/finance/`) ersetzen Capture + 4 Substates: Belege mit
  Inspektor (PATCH-Freigabe/Editor, Upload), Analytics-KPIs, eSign-
  Verträge, Mahnwesen (Entwurf/Freigabe/Als-bezahlt/Rechnung-anlegen)
  und Treasury (Konten, Zahlungsfreigaben mit Passkey-HITL-Brücke,
  Ledger mit SHA-256-Kette). Zugehörige Bus-Handler gestrichen.
- **P5 Rest-Views & Sonderfälle — läuft (ab 14.12., echte Komponenten)**:
  Dashboard (P5a) nativ echt: Live-KPIs (Health/Guardian/Profile),
  echte HITL-Gates mit Freigabe/Ablehnung + Begründung, Kanban-Vorschau,
  Governance-Audit-Feed, Token-Sparkline aus dem Mission-Control-State,
  funktionale Segmente Cockpit/Kanban/Audit (Demo-Toasts/-Chips entfernt).
  Inbox (P5b) nativ: 4 Kanäle + CEO-Fallback in einer Komponente
  (InboxData-Portal-Schicht absorbiert/entfernt), Split-Detail +
  Detail-Modal, Freigabe-Queue mit Review-Modal (Approve/Edit/Snooze/
  Regenerate/Reject wie Bus-Vertrag), Pins/Farben/Trust lokal;
  Analyze-Chat jetzt echt verdrahtet (Event + sessionStorage-Intent →
  MasterChatCore sendet in den Chat). Approvals (P5c) nativ komplett:
  Ansicht direkt per Barrel (Portal-Schicht ApprovalPoliciesData
  entfernt), ergänzt um Autonomie-Modul-Editor (36 Gruppen,
  Classic-Saver-Semantik), Memory-Konsolidierungs-Karte und
  EU-AI-Act-Compliance-Panel (Inventar/Guardrails, Art.-4-Register,
  Verfahrensdokumentation/GoBD-Snapshot). Brain-Studio/Gateway/Privacy
  (P5d) nativ: `BrainThemeStudioDialog` + `GatewayManagerDialog` in
  `ui/src/shell/`, `PrivacySettingsDialog` in `ui/src/views/settings/` —
  Barrel zeigt auf die nativen Komponenten, generierte Dialoge gelöscht.
  Privacy-Save jetzt echt über `POST /api/llm-providers/privacy-routing`
  (vorher Bus-Stub `{privacy_updated:true}`), Mistral-Key wird nie
  angezeigt/mitgesendet wenn unverändert; Gateway komplett über
  `/api/v1/gateway/*` inkl. `archon:gateway-updated`-Event + Widget-
  Status; Galaxy über CSS-Variablen + localStorage
  (`archon_galaxy_settings`, Classic-Presetwerte), Quartz-Load/-Save über
  `/api/v1/brain/quartz-config` (Raw-Config bleibt erhalten). Das
  Brain-Studio hatte weder in React noch im Classic einen Öffner-Aufruf
  (Modal unerreichbar) — neuer Sidebar-Icon-Button (SlidersHorizontal)
  dispatcht jetzt `openBrainThemeStudioModal`. Zugehörige
  Bus-Handler + Dynamic-Einträge gestrichen; Opener (`openGatewayManager-
  Modal`, `openPrivacySettingsModal`) und Widget-Toggle
  (`toggleActiveAgentGateway` für die noch generierte Agentenansicht)
  bleiben bewusst. App.tsx-Cleanup: obsolete Classic-Loader `CrmData` +
  `FinanceData` inkl. Dateien entfernt (CRM/Finance sind nativ, die
  DOM-Anker existieren nicht mehr). `data-legacy-*` in `ui/src`:
  4.672 → 4.601; `legacyActions.ts`: 4.645 → 4.437 Zeilen.
  Portal-Views direkt verdrahtet (Paket 2, 14.12.): `watchdog`/
  `guardian`/`library`/`research` zeigen im Barrel direkt auf die nativen
  Views (Root-Wrapping inkl. `data-archon-datalist` + `overflow-y-auto`
  wie vorheriges Portal); Portal-Adapter `WatchdogData`/`GuardianData`/
  `LibraryData`/`ResearchData` + Capture-Views + 14 Substates gelöscht.
  Watchdog-Dialog-Captures (Auditor/Settings) ebenfalls gelöscht — in
  React ohne Öffner unerreichbar (Settings ist leere Hülle, Optionen
  deckt der native Tab ab); Auditor-Inhalte (Killswitch-Review) bei
  Bedarf als natives Panel nachbauen. 59 ausschließlich von diesen
  Captures genutzte Bus-Einträge gestrichen (AST-Stript, vorher
  referenzgeprüft). `data-legacy-*`: 4.601 → 4.013; `legacyActions.ts`:
  4.437 → 4.045 Zeilen. Mittlere Views direkt verdrahtet (Paket 3,
  14.12., nach `REMAINING_VIEWS_REBUILD_SPEC.md` §1): `log-stream`
  (Events-Tab neu: Workflow-Events + ehrlicher SSE-Status;
  Header-Badge an `liveMode/liveReason` gebunden), `showroom`
  (Sandbox-Hinweistext korrigiert, Policy unverändert), `ai-mastermind`
  (MoA-Referenzmodelle/Aggregator, Chairman-Select, Slot-Overrides,
  Custom-Slots mit echtem Profil, Diktat via `/api/voice/transcribe` —
  alles über echte Backend-Felder), `plugins` als **neue** native View
  (`views/plugins/`: Liste/Suche/Kategorie-Pillen/Toggle/Reload/
  Discover/Config-Dialog aus Manifest-Schema/Module/Tools read-only
  gegen `/api/v1/plugins`, nicht `/api/plugins`, nicht Guardian-Domain).
  Capture-Views + Substates + 6 Dialog-Captures (Boardroom-Detail/Live/
  MoA, Showroom-Html/Image, PluginConfig) + 5 Adapter (`LogStreamData`,
  `AuditLogTable`, `ShowroomData`, `BoardroomData`, `PluginsData`)
  gelöscht; DataLists-Plugins-Eintrag entfernt (ein Schreiber). 73
  ausschließlich von diesen Captures genutzte Bus-Einträge gestrichen
  (AST-Stript, vorher referenzgeprüft). `data-legacy-*`: 4.013 → 3.378;
  `legacyActions.ts`: 4.045 → 3.517 Zeilen. Operations-Shell (Paket 4a,
  14.12.): neue native `OperationsShellView` (8 Tabs, alle Panels
  gemountet/nur ein-/ausgeblendet, `?tab=`-Deep-Links; Redirects
  `/master-chat`→chat, `/workflow-engine`→workflows, `/automation`→
  automation). Projekte-Tab = `ProjectsPanel` auf der nativen
  `ProjectsOverviewPanel` + Berichts-Viewer (`vault/file` → MarkdownView)
  + Chat-Sprung per Callback, **ohne** Archiv-Button (keine Backend-
  Route). Kanban nativ (`OperationsKanbanView`, Board/Gantt/Graph ohne
  Classic-Skript); Org/Workflows/Kalender/n8n/Usecases direkt eingehängt.
  Chat in 4a als Übergangs-Mount des funktionierenden Kerns
  (`MasterChatCore`/`MasterChatData` in der Shell, Inbox-Brücke via
  Pending-Start + Event-Tabwechsel erhalten, Kompakt-Bug mit
  `session_id` gefixt) — volle Engine-Konsolidierung auf `views/chat/`
  ist 4b. `openOpsNewTaskModal`-Aufrufe (Inbox/Org/Bus) fängt die
  Shell-Brücke (`archon:ops-new-task`) ab; in der noch generierten
  Agentenansicht bleibt der Button bis zu deren Rebuild wirkungslos
  (Dialog-Capture gelöscht). Gelöscht: 3 Shell-Captures + 24 Substates
  + 3 Ops-Dialoge + `OperationsData` + `KanbanBoard` (inkl. totem
  Dashboard-Mount); Lazy-Lader `kanban_gantt_graph.js`/
  `operations_kanban.js` mit den Handlern gestrichen (58 Einträge,
  Chat-Familie erst 4b). `data-legacy-*`: 3.378 → 1.829;
  `legacyActions.ts`: 3.517 → 3.120 Zeilen. Chat-Engine konsolidiert
  (Paket 4b, 14.12.): `useMasterChat` auf volle Parität zum früheren
  Live-Kern gebracht (Provider-/Modell-Overrides session-lokal mit
  Preis-Lookup/-Refresh, SOUL-Pills pro Profil +
  `archon:profiles-changed`-Reload, Quarantäne-Schalter, Kontext-Status
  + Kompaktieren mit `session_id`, Prompt-Optimize über `/api/help/ask`,
  Anhang-Queue, Reasoning-Auswahl, 20-s-Sessions-Tick, Auto-Select der
  neuesten Sitzung) und rendert jetzt über `ChatCore` (views) in der
  Shell — Inbox-Brücke in der Engine (Pending beim Mount nach
  Profil-Ladung + Event-Live-Fall, single-flight, Pending wird beim
  Event-Konsum mitgelöscht; Shell schaltet per Event/Pending auf Chat).
  `MasterChatCore`/`MasterChatData` + 6-Tab-Platzhalter
  (`OperationsView`/`opsTabs`/`OpsTabStrip`) gelöscht; `ChatCore.tsx`
  bleibt für `AgentChatCore` (Paket 5b). DataLists-`operations`-Eintrag
  (mc-active-list) entfernt. 10 Master-Chat-exklusive Bus-Einträge
  gestrichen (Agenten-/Prompt-/CRM-Handler unangetastet für Paket 5).
  `data-legacy-*`: 1.829 (unverändert — alter Kern war bereits nativ);
  `legacyActions.ts`: 3.120 → 3.086 Zeilen. Agenten-Kader nativ
  (Paket 5a, 14.12.): `AgentProfilesView` zur vollständigen 8-Tab-Shell
  ausgebaut (Kader-Liste/Suche/Filter/„Neues Profil" mit
  `custom_agent_<ts>`-Draft, Übersicht mit Editor/SOUL-Pills/
  Aktivitäts-Log/Gateway-Karte, Personalakte mit Dossier/Raw + Scorecard
  + Operator-Notes, SOUL mit 403-Pin-Flow + ehrlichen 422/500-Fehlern,
  Fähigkeiten mit Katalog/Inspektor + echtem Marketplace-Assign +
  Tool-Patch über Voll-Payload, Avatar Dice/Reset/Library/Drop/Paste
  mit cache-stabilen URLs (Strip-Politik), Sofort-Save für
  Provider/Modell/Reasoning). Chat-Tab bis 5b vorhandene
  `ProfileChatTab`; BotScreen/Marktplatz/Operations ehrlich als
  „folgt in 5c" markiert. 9 Capture-Dateien + `AgentProfilesData`/
  `AgentProfilesSubData`/`AgentChatCore` gelöscht (`ChatCore.tsx` bleibt
  für Master-Chat); 41 Bus-Einträge gestrichen (`handleDiceClick` bleibt
  — lebt im AvatarPicker-Dialog weiter; Dialog-Öffner unverändert).
  `data-legacy-*`: 1.829 → 487; `legacyActions.ts`: 3.086 → 2.607
  Zeilen. Agenten-Chat auf SSE (Paket 5b, 14.12.): `useProfileChat` neu
  transportiert über den gemeinsamen Stream-Runner der nativen Engine
  (`POST /api/chat/stream` — `delta`/`chunk`/`blocked`/`error`/`done`
  werden alle ausgewertet, Blockiert-Texte landen als Hinweis statt zu
  verschwinden) statt des nicht-streamenden `/api/v1/agent/chat`.
  Sessions pro Profil (`GET /api/chat/sessions?profile_id=`, Wechsel,
  Neu, Umbenennen per PATCH), Modus Direct/Mission mit
  localStorage-Persistenz, session-lokale Provider-/Modell-/Reasoning-
  Overrides, Inline-Anhänge (Text ≤512 KB/8.000 Zeichen + `[Anhang:]`-
  Marker), Diktat (SpeechRecognition de-DE, Stop beim Senden), Paste-
  Anhänge, ArrowUp-Recall, Prompt-Chips, Optimize über
  `POST /api/prompts/optimize` (Fallback-Vorlage wird gekennzeichnet),
  Copy/TTS/Edit/Resend/Retry in den Chat-Bausteinen (optionale Props,
  rückwärtskompatibel), Master-Chat-Sprung per Event
  (`archon:master-chat-profile`, in `useMasterChat` konsumiert).
  Haftungs-Hinweis für regulierte Domänen erhalten. 17 obsolete
  Agent-Chat-Bus-Handler gestrichen (Grep-verifiziert; ChatCore/Dialog-
  Handler für 5c/Modals unangetastet). `data-legacy-*`: 487 → 481;
  `legacyActions.ts`: 2.607 → 2.221 Zeilen. BotScreen/Marktplatz/
  Operations fertig (Paket 5c, 14.12.): BotScreen-Tab ehrlich gegen
  die echten Endpunkte (Statuskarte `active:false`/
  `computer_use_unavailable` statt Fake-Desktop, Takeover/Resume/Abort/
  Interact typed mit Simulated-/409-Anzeige, Anweisung als echter Task
  via `POST /api/operations/tasks` nur bei `task_id` erfolgreich +
  `review`-Hinweis, Fullscreen, lokale UI-Gates gekennzeichnet);
  PbD-Panel (Start/Event/Status-Poll/Stop-and-Synthesize mit
  Demo-Etikett, Recorder-200-Fehler als Fehler); Marktplatz
  (Templates/Skills aus `/api/marketplace/*` mit 300-ms-Suche, Detail,
  Recruit mit ehrlicher 422-Grenze `negative_scope_required`,
  Skill-Assign über den 5a-Hook); Operations-Tab (Statuskarten,
  zugewiesene Kanban-Tasks echt gefiltert nach `assignee`,
  Gateway-Lifecycle inkl. Autostart/Idle-Timeout, „Neue Aufgabe" über
  die Shell-Brücke mit Assignee-Vorbelegung). 21 BotScreen-/PbD-/
  Marketplace-/Gateway-Bus-Einträge gestrichen (Grep-verifiziert;
  `openGatewayManagerModal` bleibt als Dialog-Öffner). Keine
  Capture-Dateien mehr zu löschen — die Kader-Ansicht ist vollständig
  nativ. `data-legacy-*`: 481 (unverändert — neue Tabs sind nativ);
  `legacyActions.ts`: 2.221 → 2.132 Zeilen. Dialog-Captures aufgelöst
  (Paket 6a, 14.12.): Aufrufer-Audit aller 22 Dialog-Dateien — 17 tote
  Dialoge ersatzlos gelöscht (u. a. AdhocSecurityChat, AuditDetail,
  AuthGate, FilePreview, LiabilityDisclaimer, AttachVaultDoc,
  CreateInvoice, EmailDraftReview, LocalChanges, McArtifact/McKpi,
  NewUser, PromptTemplate, RoleManager, SkillEditor, SystemUpdate,
  ToolConfig), 5 aktiv genutzte nativ gebaut und in `DialogHost.tsx`
  direkt registriert: `ContextHelpDialog` (echte Hilfe über
  `/api/help/context` + `/api/help/ask` mit Fallback-Kennzeichnung,
  `openContextHelp`-Helper mit sessionStorage-Intent),
  `AvatarPickerDialog` (Host-Container für die bestehende
  `AvatarLibraryContent`-Logik + `archon:avatar-picked`-Event),
  `LlmPriceCatalogDialog` (Live-Preise, echte Filter/Sortierung/
  Refresh), `SurePromptsDialog` (vereinter Studio+Fabric-Katalog,
  Server-Render mit lokalem Fallback, Favoriten, Anhänge, Apply ins
  aktive Eingabefeld), `SystemSettingsModal` (native Hülle aller
  Settings-Tabs; Design-Tab bleibt als einziger Legacy-Tab für 6b
  eingehängt, Footer-Save weiter über den Bus). Alle
  `openContextHelp`-Buttons (Addresses/Dashboard/Items/OperationsErp/
  Finance/Inbox/Corporate + Watchdog/Plugins) auf native
  `onClick`-Dispatches umgestellt — diese Views bei 0 `data-legacy-*`.
  `generated/dialogs/` enthält nur noch `tabs/SettingsDesignTab.tsx`;
  Registry-Datei gelöscht. 50 Dialog-Handler + 6 Helfer gestrichen
  (`saveSystemSettings` bleibt für 6b; `openGatewayManagerModal`
  bleibt als Dialog-Öffner). `data-legacy-*`: 481 → 282 (261 davon
  SettingsDesignTab, 13 Bus-Maschinerie in `legacyActions.ts`, 7
  Rest-Buttons u. a. Privacy-Karte im Routing-Tab);
  `legacyActions.ts`: 2.132 → 1.740 Zeilen. Offen: 6b (Design-Tab +
  Classic-Skripte entladen), P7 (Bus-Löschung).
- **Paket 6b — React-Frontend 100 % nativ (14.12.)**: Letzte 4
  `data-legacy-click`-Buttons nativ verdrahtet (Routing-Tab:
  Zero-Egress-Posture per echtem Fetch mit State + Privacy-Modal per
  Event-Dispatch; Hermes-Kernel: Sprung zu Autonomie & Module per
  `archon:settings-navigate` + `?tab=autonomy` in der Approvals-Ansicht;
  Comm-Tab: Profil-Intent-Brücke `archon:settings-goto` +
  `archon:hermes-profile-intent` → Kernel lädt die `telegram_bot`-Config).
  Neuer nativer `SettingsDesignTab` (Hell/Dunkel/System über den
  ThemeProvider — Provider um `system`-Modus + `resolvedTheme` erweitert;
  Öffner fürs Brain-Theme-Studio; Platzhalter Baustein-Design-System);
  Footer-Save aus der Settings-Hülle entfernt. Gelöscht:
  `legacyActions.ts` (1.740 Z., inkl. `installLegacyActions()` in App),
  `SubStateSwitch.tsx`, `DataLists.tsx`, `domEpoch.ts`,
  `classicScripts.ts` (Sidebar-Studio öffnet jetzt nur noch das native
  `CssLiveStudio`; Theme-Toggle läuft über den Provider),
  `archon_tabs_contract.js`-Einbindung in `ui/index.html` (kein
  Zugriff aus React) und der gesamte Ordner `ui/src/views/generated/`
  (Routen-Map → `ui/src/views/routes.ts`). Ergebnis: **exakt 0**
  `data-legacy-*` in `ui/src`. Passkey/Auth bleibt nativ
  (`views/settings/webauthn.ts`); die Treasury-HITL-Brücke über
  `window.requirePasskeyForHitl` ist in React weiterhin optional
  (Verhalten unverändert) — die Classic-Skripte `auth_manager.js` /
  `passkey_hitl.js` lädt nur noch die klassische Shell unter `/legacy`.
- **P6 Classic-Skripte entladen — React-Seite erledigt (6b)**:
  Design-Studio-Skripte (`component_design_studio.js`,
  `css_live_studio.js`) werden von React nicht mehr geladen; Freeze-
  Endpunkte entfallen mit dem alten Design-Tab. Übrig bleibt nur die
  klassische Shell (`static/index.html`) als Fallback.
- **P7 Bus löschen — React-Seite erledigt (6b)**: Gate erreicht (0
  `data-legacy-*`, keine Classic-Lader, kein `generated/`). Offen
  bleibt nur das Backend-Sicherheitsnetz: `/legacy`, `/hud`, `/mobile`
  und `static/index.html` erst nach Nutzer-Spot-Checks entfernen oder
  als Redirect belassen *(Entscheid)*. Danach Design-ReThink/Theme.
