# Agenten-Kader — Read-only Audit & Rebuild-Spezifikation (Vorbereitung Paket 5)

> **Status:** Audit-Snapshot 2026-12-14, rein lesend erstellt (keine Bestandsdatei geändert,
> kein Build, kein Docker, keine Live-Requests). Alle Routen-/Schema-Angaben stammen aus dem
> gelesenen Backend-Code (`archon/routers/`, `backend/operations_api.py`, `archon/core/profiles.py`),
> nicht aus Handler-Namen oder Vermutungen.
>
> **Parallelbetrieb:** P5d (Modals / `App.tsx` / `legacyActions.ts` / Docker) arbeitet parallel.
> `legacyActions.ts`, `App.tsx` und `ui/src/shell/DialogHost.tsx` wurden hier **nur gelesen**.
> Alle Streichlisten in §4 gelten daher als *Kandidatenlisten für koordinierte Commits nach P5d*,
> nicht als Freigabe für parallele Edits an denselben Stellen.
>
> **Einzige Schreibdatei dieses Audits:** diese Spezifikation.

---

## 0. Kurzfazit vorab

1. **Live rendert die Capture-Schicht**, nicht die native. `App.tsx` wählt die View aus
   `GENERATED_VIEWS` (`ui/src/views/generated/index.ts:11` → `generated/AgentProfilesView.tsx`),
   `SubStateSwitch` tauscht bei Tab-Klicks komplette Snapshot-Kopien ein, und drei
   Portal-Komponenten (`AgentProfilesData`, `AgentProfilesSubData`, `AgentChatCore`) füllen
   DOM-IDs der Capture mit Leben. Die native Schicht `ui/src/views/profiles/` (14 Dateien,
   3.299 Zeilen) ist in `ui/src/views/registry.tsx:50,159` registriert, hat aber **keinen
   Importeur** (`APP_ROUTES` wird nirgends importiert) — sie ist ein Schattenpfad.
2. Die 8 SubViews sind **fast identische Vollkopien** der Haupt-View (je ~208 KB,
   `…Bersicht…` weicht in nur 6 Zeilen vom Haupt-Capture ab). Gesamt: 9 Dateien, ~1,9 MB.
3. Von 90 echten Handler-Namen in den Captures haben 69 einen echten `HANDLERS`-Eintrag in
   `legacyActions.ts`, 10 sind reine URL-Mappings (`LEGACY_ENDPOINTS`), 2 sind dynamische
   Endpunkte, **9 haben keinen Eintrag**. Die 10 URL-Mappings sind genau die kritischen
   BotScreen-/PbD-/Marketplace-/Prompt-Funktionen — und sie sind über den generischen Bus
   **faktisch tot**, weil `payloadFromDom()` Schlüssel ableitet, die nicht zu den
   Backend-Schemata passen (Details §2.6/§2.7).
4. Drei Backend-Endpunkte sind echt und fail-closed verdrahtet (SOUL/Pin, Marketplace-Assign,
   Operations-Tasks), aber der **Marktplatz-Recruit ist für neue Profile durch den
   Negative-Scope-Guard praktisch unerfüllbar** (§2.7) — Backend-Entscheidung nötig, kein
   reines Frontend-Thema.
5. Der Live-Chat-Tab ist doppelt gebrochen: `AgentChatCore` verdeckt die Capture-Hülle, liefert
   aber `sessions=[]`, `messages=[]` und **kein `onSend`** (Senden wirkungslos). Der echte
   SSE-Handler im Legacy-Bus ist dadurch unerreichbar.
6. Zwei Handler würden bei Klick **Daten löschen**: Personalakte speichern liest eine nicht
   existente DOM-ID und postet `markdown=""`; Operator-Notes speichern liest ebenfalls eine
   falsche ID und postet leere Notes (§1.6).
7. Die native Schicht deckt Kader-Liste/Editor/Avatar/Favorit/Delete gut ab (~85 % ihrer Zeilen
   wiederverwendbar), kennt aber **kein** SOUL, keine Personalakte/Scorecard, kein
   Skill-/Tool-Assignment, keinen Marktplatz, keinen BotScreen, keine Operations/Gateway und
   **kein neues Profil anlegen**. 5a–5c sind trotzdem sauber schneidbar (§4.4).

---

## 1. Bestandsaufnahme Ist-Zustand

### 1.1 Live-Renderpfad in `/app` (Agenten-Kader)

```
App.tsx (GENERATED_VIEWS["agent-profiles"])
 └─ generated/AgentProfilesView.tsx        (Capture, 1.317 Zeilen, 145 data-legacy-*)
     └─ SubStateSwitch                      (Tab-Klick → kompletter Snapshot-Tausch)
         └─ generated/substates/AgentProfiles*SubView.tsx  (8 Vollkopien)
DataLayer (key={domEpoch}, wird bei jedem Wurzel-Tausch frisch gemountet)
 ├─ AgentProfilesData.tsx                   (Liste + Editorfelder per Portal/DOM-IDs)
 ├─ AgentProfilesSubData.tsx                (SOUL, Personalakte, Skills, Scorecard,
 │                                            Activity, Marktplatz per Portal/DOM-IDs)
 └─ AgentChatCore.tsx                       (ChatCore-Portal in #agent-pane-chat,
                                              verdeckt die Capture-Hülle)
installLegacyActions()                       (globaler Bus für data-legacy-*)
DialogHost                                   (archon:open-dialog, P5d)
```

Wichtige Konsequenzen:

- Tab-Wechsel = kompletter DOM-Neumount; deshalb existieren die Remount-Sync-Hacks
  (§4.2) und die Portal-Hosts mit Polling (250 ms Intervall, 8 s Timeout).
- Die native View in `profiles/` wird von keinem dieser Pfade erreicht.

### 1.2 Capture-Dateien: Zählung

Methode: Regex `data-legacy-([a-z-]+)` pro Datei; Handler-Extraktion aus den Attributwerten.

| Datei | Zeilen | Zeichen | `data-legacy-*` gesamt | davon click | change | input | keydown | error | dragover/dragleave/drop/paste |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `generated/AgentProfilesView.tsx` | 1.317 | 208.073 | **145** | 111 | 16 | 8 | 4 | 2 | je 1 |
| `substates/AgentProfilesBersichtSubView.tsx` | 1.317 | 208.084 | **145** | 111 | 16 | 8 | 4 | 2 | je 1 |
| `substates/AgentProfilesChatSubView.tsx` | 1.336 | 210.167 | **149** | 114 | 16 | 8 | 4 | 3 | je 1 |
| `substates/AgentProfilesFHigkeitenSubView.tsx` | 1.336 | 210.181 | **149** | 114 | 16 | 8 | 4 | 3 | je 1 |
| `substates/AgentProfilesMarktplatzSubView.tsx` | 1.336 | 210.118 | **149** | 114 | 16 | 8 | 4 | 3 | je 1 |
| `substates/AgentProfilesOperationsSubView.tsx` | 1.336 | 210.173 | **149** | 114 | 16 | 8 | 4 | 3 | je 1 |
| `substates/AgentProfilesPersonalakteSubView.tsx` | 1.336 | 210.120 | **149** | 114 | 16 | 8 | 4 | 3 | je 1 |
| `substates/AgentProfilesScreenSubView.tsx` | 1.336 | 210.169 | **149** | 114 | 16 | 8 | 4 | 3 | je 1 |
| `substates/AgentProfilesSoulSubView.tsx` | 1.336 | 210.210 | **149** | 114 | 16 | 8 | 4 | 3 | je 1 |
| **Summe (Duplikate eingerechnet)** | | | **1.333** | | | | | | |

Befunde:

- `…Bersicht…` unterscheidet sich von der Haupt-View in **nur 6 Zeilen** (Kommentar,
  Avatar-`?v=`-Werte, ein Profil-ID-String). Die anderen 7 enthalten zusätzlich die jeweils
  aktivierte Pane (Chat-Schnellprompt-Chips nur in den Nicht-Übersicht-Kopien).
- **Wirkungslose Attributtypen:** Der Bus registriert Listener nur für `click`, `change`,
  `input`, `submit` (ohne Treffer hier) und Drag&Drop (`dragover/dragleave/drop`,
  `legacyActions.ts:4337–4417`). Es gibt **keinen** `keydown`-, `paste`- oder
  `error`-Listener. Damit sind pro Datei 4× `data-legacy-keydown` (Enter=Senden,
  ArrowUp=Recall im Chat), 1× `data-legacy-paste` (Chat-Anhänge) und 2–3×
  `data-legacy-error` (Avatar-Fallback) **inert**. `window.withAvatarRevision` wird zwar
  installiert (`legacyActions.ts:4335`), aber nie aufgerufen.
- `data-legacy-change/input`-Statements werden von `dispatchLegacyStatement()` **nur** über
  `HANDLERS` aufgelöst (keine Endpunkt-/Generic-Fallbacks, `legacyActions.ts:4324–4326`).

### 1.3 Handler-Inventar (90 echte Namen)

Aus allen Attributwerten der 9 Capture-Dateien: 96 Identifier mit `(`, davon 6 Pseudo
(`click`, `getElementById`, `if`, `preventDefault`, `trim`, `withAvatarRevision`) →
**90 echte Handler-Namen**. Klassifikation gegen `ui/src/lib/legacyActions.ts`
(Auflösungsreihenfolge im Bus: `HANDLERS` → Window-Funktionen → Generics →
`LEGACY_DYNAMIC_ENDPOINTS` → `LEGACY_ENDPOINTS` → Dialog-Event/Toast):

| Klasse | Anzahl | Namen |
|---|---:|---|
| Echter `HANDLERS`-Eintrag (bespoke Funktion) | 69 | u. a. `saveCurrentProfile`, `switchGlobalOrAgentSoulMode`, `sendAgentTabChatMessage`, `handleDiceClick`, `resetAvatarToDefault`, `addToolToProfileById`/`removeToolFromProfile`, `toggleActiveAgentGateway`, `saveInlineSoulMarkdown`, `saveOperatorNotes`, alle `onProfile*`/`onAgentTab*` |
| Nur `LEGACY_ENDPOINTS` (URL+Methode, Body = `payloadFromDom`) | 10 | `addPbDCommentary`, `assignSelectedMarketplaceSkillToProfile`, `emergencyAbortBotScreen`, `navigateCadreBotScreen`, `optimizeMasterChatPrompt`, `recruitSelectedMarketplaceTemplate`, `refreshAgentTabPrices`, `refreshCadreBotScreen`, `sendCadreBotScreenInstruction`, `toggleBotScreenPbDRecording` |
| Nur `LEGACY_DYNAMIC_ENDPOINTS` (URL mit `${id}`) | 2 | `applyProfileModelSelection` (`POST /api/hermes/profiles/${id}/model`), `refreshAgentScorecard` (`GET /api/operations/agents/${id}/scorecard`) |
| **Kein Eintrag** | 9 | `handleAgentTabInputPaste`, `insertAgentTabPromptTemplate`, `loadMarketplaceTemplates`, `loadSkillMarketplaceItems`, `onMarketplaceSearchInput`, `onProfileSearchOrFilter`, `onSkillMarketSearchInput`, `openNewTaskModal`, `toggleCadreBotScreenFullscreen` |

Zu den 9 ohne Eintrag:

- `toggleCadreBotScreenFullscreen`: generischer Regex-Zweig `toggle.*Fullscreen`
  (`legacyActions.ts:4542`) — sucht eine `-card`/`os-modal`-Ahnin; im BotScreen-Pane
  typischerweise wirkungslos, kein Backend nötig (nativ: `requestFullscreen`).
- `openNewTaskModal`: generischer `open*`-Zweig dispatcht `archon:open-dialog`
  (DialogHost/P5d). Argument `currentSelectedProfileId` wird als Literal-String
  übergeben (unaufgelöst) — das Modal kann damit keinen Assignee vorbelegen.
- `loadMarketplaceTemplates`, `loadSkillMarketplaceItems`, `onMarketplaceSearchInput`,
  `onSkillMarketSearchInput`, `onProfileSearchOrFilter`: nur als Callback-Namen in
  `clearSearchInput('id', () => …)` bzw. als Zweitstatement in Compound-Strings vorhanden.
  Der Handler ignoriert das Callback; funktioniert (wo überhaupt) nur, weil
  `AgentProfilesSubData` eigene native Listener an dieselben Inputs hängt.
- `insertAgentTabPromptTemplate` (2 Schnellprompt-Chips im Chat): tot — höchstens der
  generische `insert*`-DOM-Zweig (klont eine `[data-row]`, die es hier nicht gibt).
- `handleAgentTabInputPaste`: tot (kein Paste-Listener, §1.2).

Vollständige Liste der 69 HANDLERS-Namen:
`addToolToProfileById, autoResizeAgentTabInput, captureScreenForAgentChat, clearSearchInput,
copyInlinePersonalakteMarkdown, copyInlineSoulMarkdown, createNewAgentChatSession,
createNewProfileDraft, deleteCurrentProfile, filterAvailableSkillsCatalog,
filterAvailableToolsCatalog, filterProfilesByCategory, focusProfileNameInput,
handleAgentTabFileSelected, handleAvatarDragLeave, handleAvatarDragOver, handleAvatarDrop,
handleAvatarFileSelected, handleDiceClick, jumpToMasterChatWithCurrentAgent,
loadAgentTabChatMessages, loadInlineSoulMarkdown, onAgentTabModelChange,
onAgentTabProviderChange, onAgentTabReasoningChange, onMarketplaceSourceSelectChange,
onMarketplaceTemplateSelectChange, onProfileCallsignChanged, onProfileCategoryChange,
onProfileModelDropdownChange, onProfileNameInputChange, onProfilePersonNameInputChange,
onProfileProviderChange, onSkillMarketItemSelectChange, onSkillMarketSourceSelectChange,
openAvatarLibraryModal, openContextHelp, openGatewayManagerModal,
openLiabilityDisclaimerModal, openPriceCatalogForAgentTab, openPriceCatalogForProfileEditor,
openSkillDetailModalFromInspector, openSurePromptsModal, openToolConfigModalFromInspector,
refreshPaperclipAndProfiles, removeToolFromProfile, renameCurrentAgentTabSession,
resetAvatarToDefault, saveCurrentProfile, saveInlinePersonalakteMarkdown,
saveInlineSoulMarkdown, saveOperatorNotes, sendAgentTabChatMessage, setProfileTabFilter,
switchAgentCadreTab, switchGlobalOrAgentSoulMode, switchMarketplaceTab,
testCadreAgentCursor, toggleActiveAgentGateway, toggleAgentTabDictation,
toggleAgentTabModeSwitch, toggleBotScreenAgentAuthorization, toggleCadreBotScreenA11y,
toggleCatalogCollapse, toggleClearBtn, toggleInlinePersonalakteView,
toggleProfileDeployment, toggleProfileFavorite, triggerAvatarFileInput`

Hinweis Schatten-Doppelung: `saveCurrentProfile` und `switchGlobalOrAgentSoulMode` existieren
**zusätzlich** als `LEGACY_ENDPOINTS`-URL-Mapping; der HANDLER gewinnt (Dispatch-Reihenfolge).
`openContextHelp` ist global (wird von Dashboard/CRM/ERP u. a. mitgenutzt) und gehört
**nicht** auf eine Streichliste.

### 1.4 Datenschichten (live)

**`AgentProfilesData.tsx`** (443 Zeilen, 0 `data-legacy-*`): Portal in `#hermes-profiles-list`.
Lädt `GET /api/agents/profiles` (+ `GET /api/v1/gateway/list` für Running-Status), filtert
`active|favorites|all` + Suche + Kategorie (letztere über DOM-Listener auf die Capture-Inputs
und CustomEvents `archon-profile-search`/`archon-profile-category` gespiegelt), füllt
Editorfelder per IDs (`#prof-edit-*`) und synchronisiert sie nach SubState-Remounts per
700-ms-Intervall erneut (nicht während der Namens-Eingabe). „Neuer Entwurf“ wird per
CustomEvent `archon:profile-new-draft` realisiert (Felder leeren, `custom_agent_<ts>`).

**`AgentProfilesSubData.tsx`** (858 Zeilen): Portal-Hosts in 6 Panels
(`prof-active-skills-tags`, `prof-available-skills-tags`, `prof-activity-log-terminal`,
`pa-inline-rendered-markdown`, `pa-scorecard-projects`, `pa-scorecard-milestones`).
Folgt der Auswahl über Polling von `#prof-edit-id` (600 ms). Lädt: SOUL, Personalakte,
Scorecard, Activity (Polling 6 s), Skill-Katalog + Inspektor, beide Marktplatz-Tabs
(300-ms-Debounce). Registriert eigene Tab-Pane-Umschaltung als zweiten,
parallelen Mechanismus neben `SubStateSwitch`.

**`AgentChatCore.tsx`** (73 Zeilen): verdeckt alle Kinder von `#agent-pane-chat` und rendert
`ChatCore` mit `profiles` aus `chatProfiles.ts`, aber `sessions={[]}`, `messages={[]}` und
**ohne `onSend`** — die Anzeige ist eine tote Hülle; der echte SSE-Versand im Legacy-Bus
(`sendAgentTabChatMessage`) hängt an der verdeckten Capture-Textarea.

### 1.5 Native Schicht `ui/src/views/profiles/` — was existiert, was fehlt

| Datei | Zeilen | Zustand / Wiederverwendbarkeit |
|---|---:|---|
| `AgentProfilesView.tsx` | 249 | Layout KPI + `ProfileGrid` + `ProfileEditorPanel`. Als 5a-Shell erweiterbar (Tab-Leiste fehlt). Kein „Neu“-Button (nur „Neu laden“). |
| `useAgentProfiles.ts` | 345 | **Weitgehend 1:1 übernehmbar.** Liste (`/api/hermes/profiles`), Modelle (`/api/models`), Save inkl. `pending_owner_approval`-Gate + `eval_gate_failed`, Status, Favorite (?is_fav=), Model, Avatar-Upload (JSON `{image}`), Delete mit Gate. Fehlt: Profil-Erstellung als Draft, Tool-Patch. |
| `shared.ts` | 355 | **Übernehmbar.** 8 Domänen, Filter/Sort/Counts, `profileAvatarUrl` (aber `?v=2026…rev4`-Policy ≠ Live, §4.3). Kein Tool-Katalog (Backend-SSOT `ALL_HERMES_TOOLS`, 28 Tools, hat keinen Endpunkt). |
| `ProfileGrid.tsx` / `ProfileCard.tsx` | 231 / 147 | **Übernehmbar.** Suche, Domänen-, Status-Pills, Favoriten-Filter. Status-Taxonomie `active/standby/inactive` ≠ Capture-`runtime_status`/Heartbeat — Mapping beim Rebuild beachten. |
| `ProfileEditorPanel.tsx` / `ProfileEditorFields.tsx` | 375 / 237 | **Übernehmbar mit Ergänzungen.** Draft per Profil-ID (Remount-sicher), Editor/Chat-Tabs bleiben gemountet (`hidden` statt Unmount — exakt der richtige Schutz, §4.2), Avatar-Upload per Datei (4-MB-Guard). Fehlt: Callsign-Feld, Dice/Reset/Library/DragDrop, SOUL-Pills. Tools/Skills nur als Read-only-Chips. |
| `ProfileAvatar.tsx` | 69 | **Übernehmbar.** 3-stufiger Fallback (Bild → Initialen → Icon), Fehler-Reset pro URL. |
| `ProfileChatTab.tsx` + `useProfileChat.ts` | 144 / 417 | **UI wiederverwendbar, Transport falsch für 5b.** Nutzt `POST /api/v1/agent/chat` (JSON, nicht streamend) statt gefordertem SSE `POST /api/chat/stream`. Details §3.5. Haftungs-Hinweis für regulierte Domänen (Kategorie-Matching) ist ein Muster, das man übernehmen sollte. |
| `ProfileDeleteDialog.tsx` | 125 | **Übernehmbar.** 2-stufig (Server antwortet erst `pending_owner_approval`), Schutz für `default/hermes_default/founder`. |
| `Feedback.tsx`, `Fields.tsx`, `errors.ts` | 313 / 118 / 174 | **Übernehmbar.** Gate-/Error-Banner, Fehlerarten (503 Session, 403 Gate, 413, 422 Schema). |
| `registry.tsx` (außerhalb des Ordners) | — | Registriert die native View unter `/profiles`, ist aber **nirgends importiert** (Schattenpfad). |

Fehlt in der nativen Schicht vollständig: SOUL-Tab, Personalakte-Tab, Scorecard,
Aktivitäts-Log, Fähigkeiten-Katalog/-Zuweisung, Tool-Zuweisung, Marktplatz, BotScreen/PbD,
Operations/Gateway, SSE-Chat (Sessions/Retry/Dictation/TTS), Avatar-Dice/-Reset/-Library,
„Neues Profil“-Flow.

### 1.6 Bekannte Live-Fehler (nicht portieren, sondern ersetzen)

1. **Personalakte speichern löscht die Akte:** Handler liest `#prof-personalakte-inline-editor`
   (existiert nicht; Capture/SubData nutzen `#pa-inline-raw-markdown`) und postet
   `{"markdown": ""}`. Backend `POST /api/v1/hr/personalakte/{id}` schreibt ungeprüft
   (kein Empty-Guard, `hr.py:98–125`).
2. **Operator-Notes speichern leert den Bestand:** Handler liest `#prof-operator-notes`
   (Capture/SubData: `#pa-operator-notes`) → `notes=""` wird gespeichert.
3. **Copy-Buttons wirkungslos:** `copyInlineSoulMarkdown` liest `#inline-soul-content`,
   `copyInlinePersonalakteMarkdown` liest `#inline-personalakte-content` — beide IDs
   existieren im Capture nicht.
4. **Dossier/Raw-Umschalter wirkungslos:** `toggleInlinePersonalakteView` sucht
   `[id*="personalakte"]…`, Capture-IDs heißen `pa-inline-dossier-view`/`pa-inline-raw-view`.
5. **Session umbenennen tot:** `renameCurrentAgentTabSession` ruft `HANDLERS.promptRenameSession`
   auf — der existiert nur als dynamischer Endpunkt → Rückgabe `false` → „nicht verdrahtet“.
6. **Copy-Bubble im Chat tot:** `copyAgentMessageText` wird als `data-legacy-click` gesetzt,
   hat aber keinen HANDLER-Eintrag. (TTS `speakAgentMessage` existiert dagegen.)
7. **Avatar-Drop/Paste tot:** `handleAvatarDrop` zeigt nur einen Toast („bitte über
   Upload-Feld bestätigen“); Paste hat gar keinen Listener.
8. **Capture-Standwerte:** statische Zähler („17 Tools zugewiesen“, „0 aktive Tasks“) und das
   hartcodierte Modell-`<select>` (11 Optionen) im Capture sind Ausgedruckte des
   Ausgeloggt-Zustands und dürfen nicht übernommen werden.

---

## 2. Backend-Vertragsaudit (alle Angaben aus dem Code)

Alle Router sind registriert (Hermes-Profile als Late-Router `archon/routers/__init__.py:265–281`,
Operations über `archon/routers/operations/__init__.py` mit Prefix `/api/operations` aus
`backend/operations_api.py:317`, Marketplace/HR/Prompts/Agent-Chat/Chat in `STANDARD_ROUTERS`).

### 2.1 Übersicht / Kader-Liste / Editor

| Endpunkt | Schema (Request → Response) | Anmerkung |
|---|---|---|
| `GET /api/hermes/profiles` | → `AgentProfile[]` (ungewrappt, inkl. Prompt-Texten, ~1 MB) | Native Schicht + SubData. |
| `GET /api/hermes/profiles/lean` | → `AgentProfile[]` ohne Prompt-Körper (19 Kopffelder) | Für Pulldowns/Dice-Reset-Lookup (Legacy). |
| `GET /api/agents/profiles` | → wie oben + `runtime_status`, `avatar_url`-Alias | Live-Liste (`AgentProfilesData`) + Legacy-Handler. |
| `POST /api/hermes/profiles` | Passthrough-Body (`extra="allow"`) → Service-Ergebnis; `422 profiles_schema_validation_failed`, `403` bei Gate; Felder `require_eval_gate/min_eval_score/gold_dataset` werden serverseitig verworfen | Save läuft über `profiles_service.save_profile`. Antwort-`status` kann `pending_owner_approval` oder `eval_gate_failed` sein — **kein** Erfolg. Legacy-`saveCurrentProfile` lädt vorher den Bestand (`GET /api/agents/profiles`), damit Skills/Tools/Prompt nicht geleert werden — dieses Muster muss der Rebuild behalten. |
| `POST /api/hermes/profiles/{id}/status` | `{status: active\|standby\|inactive}` → `{status:"success",profile_id,new_status}`; unbekannt → `active`; 404 JSON | `toggleProfileDeployment` (Legacy) toggelt hierher. |
| `POST /api/hermes/profiles/{id}/favorite` | Query `?is_fav=true\|false` (optional; ohne Wert toggelt der Server) → `{status:"success",is_favorite,path}`; 404 wenn nicht schreibbar | Nativ korrekt mit Query; Legacy-`toggleCurrentFavorite` ohne Query. |
| `POST /api/hermes/profiles/{id}/model` | `{provider,model,reasoning_level?}` → `{status:"ok",provider,model,result}` (**`ok`, nicht `success`**) | Legacy sendet bei jeder Select-Änderung sofort (`postProfileModelSelection`); native Schicht speichert erst mit dem Editor-Save. Verhaltensdifferenz bewusst entscheiden (§4.5). |
| `POST /api/hermes/profiles/{id}/avatar` | `{image: "data:image/…"}`, max. 20 Mio. Zeichen → `{status:"success",avatar_url,revision}`; sonst 400 | **Kein Multipart.** Schreibt Datei + `profile.yaml` + avatars.db atomar. |
| `DELETE /api/hermes/profiles/{id}` | `?gate_approved_id=` → erst `pending_owner_approval` (403/`GateNotApproved`), geschützte IDs 400 | Native Schicht bildet das 2-stufig ab. |
| `POST /api/hermes/profiles/{id}/soul-mode` | `{soul_mode: compact\|pro\|full\|standard}` → `{status,profile_id,soul_mode}` | Pro-Profil-Variante. Wird vom Capture **nicht** genutzt (Capture nutzt den globalen Endpunkt, §2.3). |
| `POST /api/hermes/profiles/{id}/hire-paperclip` / `fire-paperclip` | → Statuswechsel active/inactive | Von der Capture-Oberfläche nicht aufgerufen. |
| `GET /api/models` (auch `/api/v1/models`) | → `string[]` (max. 50 konfigurierte IDs) | Native Schicht. Capture-Select ist dagegen hartcodiert. |
| `GET /api/llm-providers/prices?refresh=0\|1` | → Preis-Objekt; Fehler → 502 | **Nur GET.** `refreshAgentTabPrices` im Bus ist als **POST** gemappt → 405, tot. Nativ als GET aufrufen. |
| `POST /api/v1/profiles/liability-ack` | `{agent_id,confirmation_phrase,disclaimer_sha256?}` → `{status,approval_id,agent_id,actor,confirmed_at}`; 404/422 | Router in `archon/core/profiles.py:1498`, in `main.py` eingebunden. Bestätigungs-Dialog ist P5d-Territorium; der Button im Kader dispatcht nur das Dialog-Event. |
| `GET /api/v1/gateway/list` (+ `/start`, `/stop`, `/config`, `/autostart`, `/stop-all`) | Prefix-Router `/api/v1/gateway`; list → `{profiles:[{id,status,autostart,last_used}],idle_timeout_minutes}`; start/stop `{profile_id}` (Admin), `default` nicht stoppbar (400), Docker-Fehler 502 | Gehört fachlich zu 5c; der Toggle-Button sitzt aber in der Capture-Übersicht. |

### 2.2 Personalakte

| Endpunkt | Schema | Anmerkung |
|---|---|---|
| `GET /api/v1/hr/personalakte/{agent_id}` | → immer 200: `{status:"success"\|"not_found",agent_id,markdown,file_path}` (bei fehlender Akte Platzhalter-Markdown) | „Nicht gefunden“ ist **kein** HTTP-Fehler — SubData zeigt ihn trotzdem korrekt an. |
| `POST /api/v1/hr/personalakte/{agent_id}` | `{markdown}` (Admin) → `{status,agent_id,file_paths[]}` | Schreibt in bis zu 3 Spiegelverzeichnisse. **Kein Leer-Guard** (siehe Bug §1.6.1 — Rebuild muss vor dem Posten auf nicht-leer prüfen). |
| `POST /api/v1/hr/personalakte/{agent_id}/log_activity` | `{task_title,task_id?,status?,summary,artifacts?}` → `{status,agent_id,logged_at,file_path}` | Von der Capture-Oberfläche nicht aufgerufen. |

### 2.3 SOUL

| Endpunkt | Schema | Anmerkung |
|---|---|---|
| `GET /api/v1/hermes/soul/{agent_id}` | → immer 200: `{status,agent_id,markdown,file_path,mode,chars,full_chars,pro_chars,compact_chars}`; fehlend → `markdown:""`, `mode:"compact"` | Modus wird aus Datei-Inhalt/-Längen erkannt. |
| `POST /api/v1/hermes/soul/{agent_id}` | `{markdown}` (Admin) → `{status:"success",file_path,pin_refreshed:true,soul_sha256}` | **Fail-closed-Paket:** Eingangs-Markdown muss Marker + exakte Negative-Scope-Zeile des Zielprofils enthalten (sonst 422 `negative_scope_required`); danach SOUL.md + Spiegel + Prompt-SSOT (`prompt`/`system_prompt`) + Pflicht-Pin-Refresh; bei Fehler **Rollback** und 500 `SOUL_PIN_REFRESH_FAILED`. Die UI darf 422/500 niemals als „gespeichert“ anzeigen. |
| `GET /api/v1/hermes/soul-mode` | → Modus-Status (global) | Von der Capture nicht gelesen (Pills sind statisch verdrahtet). |
| `POST /api/v1/hermes/soul-mode` | `{mode,agent_id?,refresh_soul_pin,guardrail_review_note}` → Apply-Ergebnis (+ bei `agent_id`: `agent_markdown`, `agent_id`) | **403-Falle:** global oder HIGH_RISK-Agent ohne `refresh_soul_pin=true` → 403 `SOUL_PIN_REFRESH_REQUIRED`; Audit-Schreibfehler → 403 `AUDIT_WRITE_FAILED`. Legacy-Flow (§4.1) versucht erst ohne Pin, fragt bei exakt diesem 403 per `confirm()`, wiederholt mit Pin+Notiz. |

### 2.4 Fähigkeiten (Skills & Tools)

| Endpunkt | Schema | Anmerkung |
|---|---|---|
| `GET /api/hermes/skills` | → `[{id,name,category,description,tags,file_path}]` (ohne `content`); leerer Index → `[]` (fail-closed, kein Fake-Katalog) | 300-s-Cache + Disk-Cache. |
| `GET /api/hermes/skills/{skill_id}` | → `{id,name,category,description,tags,content,file_path,has_original_backup}` oder **404 `skill_not_wired`** | Nur deklarierte Skills ohne `SKILL.md` → ehrlicher 404-Text (SubData zeigt ihn bereits). |
| `POST /api/hermes/skills/{skill_id}` | `{name,category,tags,description,content}` (Admin) → `{status:"ok",id,file_path,has_original_backup}` | Wird vom Skill-Editor-Modal (P5d) genutzt, nicht direkt vom Kader-Tab. |
| `POST /api/hermes/skills/{skill_id}/reset` | (Admin) | Existiert; kein Capture-Button dazu. Optional im Editor-Modal (P5d). |
| Tool-Katalog | **kein Endpunkt** | SSOT ist `ALL_HERMES_TOOLS` (28 IDs) in `archon/core/profiles.py:879`; `computer_use` ist bekannt, aber als unavailable markiert. Rebuild: Konstante in `shared.ts` spiegeln (Liste unten in §4.1), als Test pinnen. |
| Tool-Zuweisung | erfolgt über `POST /api/hermes/profiles` mit geändertem `tools[]` | Neue Tool-ID löst serverseitig `pending_owner_approval` aus (Gate). Legacy: `patchProfileTools` lädt Bestand → Filter/Add → Voll-POST. Rebuild: gleiches Muster über `useAgentProfiles.save`. |
| Skill-Zuweisung | `POST /api/marketplace/skills/assign` (§2.7) **oder** `tools`/`skills` im Profil-Save | Capture-Fähigkeiten-Tab hat **keine** funktionierende Zuweisung (Katalog-Pills öffnen nur den Inspektor; der Platzhaltertext „Klicke auf (+)“ ist uneingelöst). 5a muss einen echten Assign-Button einführen — empfohlen wird der Marketplace-Assign-Endpunkt (inkl. Mirror + Pin-Refresh), nicht der Profil-Save, damit Verdrahtungs-Check und Pin-Konsistenz greifen. |

### 2.5 Chat — drei konkurrierende Transporte

| Pfad | Vertrag | Zustand |
|---|---|---|
| **(a) `POST /api/chat/stream`** (`archon/routers/chat.py:1198`) | Request `{agent_id,message,session_id?,mode:"direct"\|"mission",model?,provider?,reasoning_level?,task_type?,token_budget?(1–2 Mio.),cost_limit_eur?(0,01–10)}` → `text/event-stream`, `data: <JSON>\n\n`. Events: `delta{delta}`, `chunk{content}` (Blockiert/Kalender/Quarantäne), `blocked{reason}`, `error{error}`, `done{session_id,tokens}`; Mission zusätzlich Task-Erzeugung mit Token-Budget (409/503-Pfade). Quarantäne (`GET/POST /api/chat/quarantine`) und Dual-LLM-Sanitizer sind echte Sperren (fail-closed). | **Zieltransport für 5b.** Legacy-Handler (`sendAgentTabChatMessage`) parst nur `delta/mission_created/error` und ignoriert `chunk/blocked` — Blockiert-Texte würden verschluckt (Rebuild-Fix). |
| (b) `POST /api/v1/agent/chat` (`archon/routers/agent_chat.py:220`) | Request `{agent_id,message,attachment_name?,attachment_content?(serverseitig bei 6000 gekürzt),history?:[{role:user\|assistant,content}]}` → `{status:"success",agent_id,agent_name,reply,model,duration,timestamp,trace_id?,session_id?,correlation_id?,effective_prompt_info?,prompt_version_info?}`. Fehler: 404 `UNKNOWN_AGENT_PROFILE`, 403 `blocked`, 502 `DISPATCH_FAILED`/`EMPTY_RESPONSE` — Fehlertext wird nie als Antwort gerendert. | Transport der nativen `useProfileChat` (nicht streamend). Funktioniert, ist aber nicht der geforderte 5b-Transport. |
| (c) Live-`AgentChatCore` | `ChatCore` ohne `onSend`, `sessions=[]`, `messages=[]` | **Tot** (§1.4). |

Weitere Chat-Endpunkte (alle echt):

- `GET /api/chat/sessions?profile_id=` → `{sessions:[{…,started_at_formatted,last_activity_at_formatted,chat_type}]}`; Fehler → `{sessions:[]}` mit 200.
- `GET /api/chat/sessions/{session_id}/messages` → `{session_id,messages}`; Fehler → leere Liste mit 200.
- `POST /api/chat/sessions/{id}/rename` **und** `PATCH /api/chat/sessions/{id}` `{title}` (Admin) → `{status,session_id,title}`. (Beide Schreibweisen registriert.)
- `POST /api/chat/upload` (Multipart `file`, Admin, 25-MB-Cap) → `{status:"success",filename,original_name,path,size}`. Liefert **keinen** Text zurück — für SSE muss der Browser Text selbst inlinen (Legacy-Verhalten, §4.4).
- `POST /api/run` (Parallel-Run aller aktiven Agenten) — vom Kader-Chat nicht genutzt.

### 2.6 BotScreen & PbD — Urteil pro Handler

Registrierung: Sub-Router ohne Prefix, eingebunden in den Operations-Router
(`archon/routers/operations/__init__.py:54,56`) → effektive Pfade `/api/operations/bot-screen/…`
bzw. `/api/operations/bot-screen/pbd/…`. **Es gibt keine CUA-Runtime:** Status meldet immer
`active:false, simulated:true, available:false, reason:"computer_use_unavailable"`
(`operations_bot_screen.py:35–55`, SSOT `tool_availability("computer_use")`).

| Handler (Capture) | Bus-Mechanik | Backend | Urteil |
|---|---|---|---|
| `navigateCadreBotScreen()` | `LEGACY_ENDPOINTS` → `POST /api/operations/bot-screen/takeover/request`, Body aus `payloadFromDom` | Echt: `{reason (Pflicht),url?,agent_name?}` (Admin) → `{status:"takeover_active",state}` + Kanban-Event | **Funktional tot:** Bus-Schlüssel (`botscreen-url` statt `url`, kein `reason`) → 422. Konzeptuell falsch: „Navigieren“ ist hier ein Human-Takeover-Request, keine Navigation. Nativ ehrlich als „Übernahme anfordern“ beschriften. |
| `sendCadreBotScreenInstruction()` | Endpoint → `POST /api/operations/tasks`, `payloadFromDom` | Echt (`operations_org.py:239`): `{author="commander",message,agent_id,parent_project_id?,title?,priority?}` → `{status,task_id,agent_id,created_at}`; Erfolg **nur** an nicht-leerer `task_id`, Task entsteht im Status `review` (kein Auto-Start) | **Funktional tot:** Bus liefert weder `message` noch `agent_id` (`botscreen-prompt` ≠ `message`) → 422. Backend ist der einzig echte „Anweisung ausführen“-Pfad und gehört nach 5c (typed). |
| `toggleCadreBotScreenFullscreen()` | kein Eintrag; generischer Fullscreen-Regex | Keiner nötig | **Tot/unehrlich:** Ohne `-card`-Ahnin passiert nichts. Nativ: `element.requestFullscreen()` auf den Viewport-Container. |
| `refreshCadreBotScreen()` | Endpoint → **POST** `/bot-screen/status` | Backend ist **GET** `/api/operations/bot-screen/status` (kein Body) | **Tot (405).** Nativ GET. Antwort ist immer der „nicht verfügbar“-Snapshot; UI muss daraus „Status nicht verfügbar“ ableiten (`active !== true`). |
| `emergencyAbortBotScreen()` | Endpoint → `POST /bot-screen/abort` | Echt (Admin): setzt `aborted/agent_authorized=false`, schreibt `task_events`, → `{status:"aborted",state}` | **Der einzige der 10 Endpoint-Mappings, der über den Bus funktioniert** (kein Body-Modell nötig). Trotzdem nativ typed aufrufen, damit Fehler sichtbar werden. |
| `toggleBotScreenAgentAuthorization()` | HANDLER: nur DOM-Dataset + `localStorage` + CustomEvent | Kein Toggle-Endpunkt; `agent_authorized` setzen nur Abort (`false`) und Resume (`true`) | **Kosmetik:** Ändert den Backend-State nicht; `/interact` prüft den Backend-State. Nativ als rein lokales UI-Gate kennzeichnen oder streichen. |
| `toggleCadreBotScreenA11y()` | HANDLER: nur DOM/`localStorage` | `POST /bot-screen/a11y-prune` `{html,max_depth}` → A11y-Baum existiert, wird aber nie aufgerufen | **Verdrahtungslos.** Ohne CUA-Observation gibt es kein HTML zu prunen — 5c zeigt den Schalter höchstens als lokales Observation-Flag. |
| `testCadreAgentCursor()` | HANDLER: CSS-Transform auf `.agent-cursor` | Keiner | **Demo-Spielerei**, kein Produktverhalten. In 5c nicht wiederbauen (oder als reine CSS-Vorschau kennzeichnen). |
| `captureScreenForAgentChat()` | HANDLER: `getDisplayMedia`, stoppt Tracks sofort, Toast | Keiner (kein Upload) | **Tot.** Streichen; Screenshot-Feature wäre ein neuer Scope. |
| `toggleBotScreenPbDRecording()` | Endpoint → `POST /bot-screen/pbd/start`, `payloadFromDom` | Echt (`operations_pbd.py:49`, Recorder in `backend/computer_use_pbd.py:364`): `{title (Pflicht),target_url="",creator_agent="default"}` → `{status:"recording_started",session_id,title,target_url}`; Sitzung nur im Speicher (Singleton) | **Funktional tot:** Kein `title`-Feld im Bus-Payload (das Capture-`cadre-botscreen-title` ist ein Anzeige-`<div>`) → 422. |
| `addPbDCommentary()` | Endpoint → `POST /bot-screen/pbd/event`, `payloadFromDom` | Echt (`operations_pbd.py:62`): `{action_type (Pflicht),details={},commentary=""}` → `{status:"event_recorded",step,event}`; ohne Sitzung HTTP 200 mit `{status:"error"}` | **Funktional tot:** Bus-Schlüssel `step-commentary` ≠ `action_type`/`commentary` → 422. Zusätzlich: Der 200er-Fehler des Recorders muss nativ als Fehler behandelt werden. |

Echte, vom Capture aber **ungenutzte** BotScreen/PbD-Endpunkte (für 5c relevant):
`POST /bot-screen/takeover/resume`, `POST /bot-screen/interact` `{action,x?,y?,text?}` →
immer `{status:"simulated",simulation:true,available:false,…}` (409 nach Abort),
`GET /bot-screen/pbd/status` → `{is_recording,session}`,
`POST /bot-screen/pbd/stop-and-synthesize` `{skill_slug?}` (Admin) → maskierter Trace +
`SKILL.md` + Python-Skript, Antwort `{status:"synthesized",demo_only:true,simulated:true,
executable:false,runtime:"unavailable",skill_name,skill_path,script_path,trace_path,
steps_count,message}` — **niemals** als ausführbare Automatisierung darstellen,
`POST /bot-screen/trajectory` und `POST /bot-screen/a11y-prune` (reine Berechnungs-Utilities).

### 2.7 Prompt-Studio & Marktplatz — Urteil pro Handler

| Handler (Capture) | Bus-Mechanik | Backend | Urteil |
|---|---|---|---|
| `insertAgentTabPromptTemplate(text)` | kein Eintrag (9er-Liste) | Keiner nötig (nur Composer-Einfügung) | **Tot.** 2 Chips im Chat. Nativ trivial: Text in den Composer einsetzen. |
| `optimizeMasterChatPrompt('agent-tab')` | Endpoint → `POST /api/prompts/optimize`, `payloadFromDom` | Echt (`prompts.py:170`): `{prompt (Pflicht, nicht leer),agent_id?}` → `{status:"ok",optimized_prompt,original_prompt}`; bei Dispatcher-Fehler/Leerlauf **HTTP 200 mit Fallback-Vorlage**; leerer Prompt → 400. Arg `'agent-tab'` wird ignoriert. | **Funktional tot über den Bus:** Textarea-ID `agent-tab-chat-input` → Bus-Schlüssel `tab-chat-input` ≠ `prompt` → 422. Backend selbst ist echt, aber „nie Fehler“ — UI muss den Fallback-Text als solchen erkennbar machen bzw. akzeptieren. |
| `openSurePromptsModal('agent-tab')` | HANDLER dispatcht `archon:open-dialog` | Katalog lädt das Modal selbst (`GET /api/fabric/patterns` als `loadSurePromptsCatalog`) | Echt über P5d-Dialog. Button im Rebuild dispatcht dasselbe Event (oder ruft P5d-Komponente). Kein 5b-Backend-Scope. |
| `recruitSelectedMarketplaceTemplate()` | Endpoint → `POST /api/marketplace/recruit`, `payloadFromDom` | Echt (`marketplace.py:256`): `{source="fabric",template_id\|id,name?}` (Admin) → `{status,profile{id,…},skills_wired,skills_unresolved:[],pin_refreshed,soul_sha256}` mit Rollback bei Pin-Fehler | **Doppelt tot:** (1) Bus-Payload (`template-select`/`source-select`) erfüllt das Schema nicht → 422. (2) **Rekrutieren eines neuen Profils ist backendseitig praktisch unerfüllbar:** Der Negative-Scope-Guard verlangt ein bereits existierendes Zielprofil in der SSOT mit `negative_scope` sowie Marker+Scope-Zeile im Template-Prompt — für eine frische `template_id` schlägt er vor jedem Schreiben mit 422 `negative_scope_required` fehl. Nur Re-Recruit auf eine bestehende ID kann gelingen. → **Backend-Entscheidung vor 5c** (Guard für Neu-Profile lockern oder Recruit ehrlich als „nur Bestandsprofile“ ausweisen). |
| `assignSelectedMarketplaceSkillToProfile()` | Endpoint → `POST /api/marketplace/skills/assign`, `payloadFromDom` | Echt (`marketplace.py:160`): `{profile_id,skill_name\|skill_id}` (Admin) → `{status:"success",profile_id,assigned_skill}`. Fail-closed: unbekannter Skill/fehlende `SKILL.md` → 422 `skills_unresolved`; unbekanntes Profil → 422 `unknown_profile`; danach SSOT-Save + Mirror-Datei + Capability-Sync + Pin-Refresh (500 bei Pin-Fehler, **ohne Rollback** — Zuweisung kann dann schon persistiert sein) | **Funktional tot über den Bus** (Schlüssel `item-select`/`source-select` statt `profile_id`/`skill_name`). Backend ist brauchbar und der empfohlene Assign-Pfad für 5a/5c. |
| `onMarketplace*` / `onSkillMarket*` (Selects/Suche) | HANDLERS setzen nur `dataset` + dispatchen `archon:refresh-view` (von SubData ignoriert) | Lesen tun die GETs unten | Die eigentliche Datenarbeit macht ausschließlich `AgentProfilesSubData` mit eigenen Listenern. Im Rebuild: normaler React-State. |

Marktplatz-Lese-Endpunkte (alle echt, `503 not_configured` wenn `repo_sync`/
`skill_marketplace` nicht importierbar):

| Endpunkt | Parameter → Antwort |
|---|---|
| `GET /api/marketplace/sources` | → Quellen `[{id,name}]` |
| `GET /api/marketplace/templates` | `?source=fabric&search=&category=` → `[{id,name,…}]` |
| `GET /api/marketplace/template` | `?source=&id=` → Detail inkl. `system_prompt`; 404 wenn leer |
| `GET /api/marketplace/skills/sources` | → Quellen |
| `GET /api/marketplace/skills` | `?source=realestate&search=&category=` → `[{id,name,…}]` |
| `GET /api/marketplace/skill` | `?source=&id=` → Detail inkl. `code_preview`; 404 wenn leer |

### 2.8 Operations-Tab & Scorecard

| Endpunkt | Schema | Anmerkung |
|---|---|---|
| `GET /api/operations/agents/{agent_id}/scorecard` | → `{status:"success",scorecard:{success_rate,total_tasks,completed_tasks,total_tokens,avg_cost,avg_duration_minutes,feedback_rate,feedback_count,autonomy_rate,learnings_count,projects[],recent_tasks[],operator_notes}}` | Bus: `refreshAgentScorecard` (DYNAMIC, GET) — einer der wenigen funktionierenden Generic-Pfade; Anzeige macht SubData. |
| `POST /api/operations/agents/{agent_id}/operator-notes` | `{notes}` (max. 50.000) → `{status,message}` — **kein Admin-Check im Handler** (nur Viewer-Fence des Routers) | Capture-Button ist kaputt (§1.6.2). |
| `GET /api/v1/agent/{agent_id}/activity` | → `{status,agent_id,logs[],recent_turns[],sources{},total,live,placeholder,log_source,generated_at}`; unbekannte Agent-ID → Fehler (`_require_bekannte_agent_id`) | Ehrlichkeits-Felder nutzen: `placeholder:true`/`live:false` ist Standby-Fake des Backends und muss als solche sichtbar sein. |
| `GET /api/operations/kanban/tasks` | → Board-gruppierte Tasks (`?archived=true` = flache Archivliste) | Shape erst bei 5c-Implementierung empirisch pinnen; die Capture-„Zugewiesene Aufgaben“-Liste ist komplett statisch und nirgends gefüllt. |
| `POST /api/operations/kanban/tasks` | Task-Anlage (Modal, P5d) | Der `+ Aufgabe zuweisen`-Button dispatcht nur `openNewTaskModal` (P5d). |
| Gateway (siehe §2.1) | — | Start/Stop/Edit gehört nach 5c; Button in Übersicht ist ein 5c-Slot. |

---

## 3. Besonderheiten aus früheren Fixes — nicht verlieren

### 3.1 SOUL-Modus: 403-Pin-Refresh-Flow (exakt portieren)

1. Erster Versuch **ohne** `refresh_soul_pin` (`POST /api/v1/hermes/soul-mode`
   `{mode,agent_id: current|null,refresh_soul_pin:false,guardrail_review_note:""}`).
2. Nur bei `403` + `detail.code === "SOUL_PIN_REFRESH_REQUIRED"` → Owner-Bestätigung
   einholen (im Rebuild: nativer Bestätigungsdialog statt `window.confirm`).
3. Bei Bestätigung: Wiederholung mit `refresh_soul_pin:true` und
   `guardrail_review_note:"Owner-Bestätigung im Agentenkader (SOUL-Pill) nach Guardrail-Review"`.
4. Bei Erfolg: Status-Text „Synchronisiert“, alle drei Pill-Gruppen
   (`prof-overview-soul-btn-*`, `agent-chat-soul-btn-*`, `prof-soul-mode-btn-*`) synchron
   markieren, `agent_markdown` (falls geliefert) in den SOUL-Editor übernehmen,
   `archon:profiles-changed` feuern. Bei Ablehnung: Status „Abgebrochen (PIN-Refresh
   erforderlich)“, **kein** Teilzustand.
5. Argument-Semantik des Capture-Aufrufs `switchGlobalOrAgentSoulMode('compact', false)`:
   zweites Argument `false` = **pro Agent** (nicht global). Die Pill-Beschriftung im
   Rebuild muss das eindeutig machen.

### 3.2 SOUL speichern: Negative-Scope- und Pin-Pflicht

Der Save ist kein simples Textfeld: Backend erzwingt Marker + Scope-Zeile (422),
synchronisiert Prompt-SSOT und refreshed den EU-AI-Act-Pin mit Rollback (500).
UI-Konsequenz: Fehlertexte nach Code unterscheiden (`negative_scope_required` →
„Negativblock fehlt“; `SOUL_PIN_REFRESH_FAILED`/`PROFILE_NOT_FOUND` → hart anzeigen),
niemals grünes „Gespeichert“ bei Nicht-200.

### 3.3 Editor-Remount-Schutz

- Capture-Welt: Tab-Wechsel mountet die View komplett neu; `AgentProfilesData` füllt die
  Felder per `applyEditorFields` und überwacht per 700-ms-Intervall
  (`#prof-edit-id`/Titel-Abweichung), ausgenommen während der Namens-Eingabe.
  `AgentProfilesSubData` folgt der Auswahl per 600-ms-Polling auf `#prof-edit-id` und startet
  **bewusst ohne** `default`-Startwert (sonst lädt SOUL/Personalakte heimlich das
  `default`-Profil).
- Native Welt (bereits vorhanden, behalten): `ProfileEditorPanel` keyed den Draft auf die
  **Profil-ID** und lässt Editor/Chat gemountet (`hidden` statt Unmount), damit
  ungespeicherte Eingaben Tab-Wechsel überleben. Im Rebuild gilt dasselbe für alle neuen
  Tabs (SOUL/Personalakte/Skills/Input-Zustände pro Profil-ID halten).

### 3.4 Avatar: cache-stabile URLs, Dice, Reset

- Live-Verhalten (Data-Schicht + Legacy-Bus): `?v=…`-Anhänge werden **abgeworfen**
  (`stripCacheBust`, `cleanAvatarUrl`, `applyAvatarUrl`) → stabile URLs treffen den
  Browser-Cache. Die native Schicht (`shared.ts:175–183`) tut das Gegenteil
  (`?v=20260913_rev4` für Katalog-Avatars). **Entscheidung für 5a:** Live-Verhalten ist
  maßgeblich (strip), außer für die 174 Built-in-Avatars ggf. rev4 behalten — aber nur
  eine der beiden Politiken, getestet per Klick-Test 6 (§4.1). Wichtig ist die
  Cache-Stabilität über Reloads hinweg (kein Flackern/Neuvalidieren pro Render).
- Auflösung (beide Schichten): echte lokale Datei (`avatar`/`avatar_url`, nie
  `dicebear.com`, nie `data:` als URL-Quelle) → sonst deterministisch gehashter
  Built-in-Avatar `avatar_001`–`avatar_174` aus der Profil-ID → Default
  `hermes_default_avatar.png` für Systemprofile.
- Dice (Legacy): Pool aus `/static/avatars/avatars_metadata.json` (174 Einträge),
  Fallback generierte 300er-Liste — Rebuild vereinheitlicht auf Metadaten-Pool (174).
  Dice/Reset schreiben nur Hidden-Feld + Preview (persistieren erst mit Profil-Save)
  — diese Semantik (`applyAvatarUrl`) beibehalten, nicht sofort hochladen.
- Reset (Legacy): sucht in `GET /api/hermes/profiles/lean` die eigene `avatar`/`avatar_url`
  ohne `dicebear`-Anteil, sonst Built-in-Default.
- Hochladen: Datei→DataURL→`POST …/{id}/avatar {image}` (native Schicht, 4-MB-Guard;
  Backend erlaubt 20 Mio. Zeichen). Drag&Drop und Paste müssen im Rebuild **tatsächlich**
  hochladen (Legacy-Drop ist tot, §1.6.7).
- Avatar-Bibliothek: Dialog (P5d/`DialogHost`), Auswahl schreibt heute nur in DOM-Felder.
  Rebuild braucht einen Callback (Vorschlag: Event `archon:avatar-picked {url}` aus dem
  Dialog, von `ProfileEditorPanel` entgegengenommen) — P5d-Koordination.

### 3.5 Chat (Legacy-SSE-Verhalten, das in 5b als React-State nachgebaut wird)

- Transport: `POST /api/chat/stream` mit `{agent_id,message,session_id,mode,provider,model,
  reasoning_level}`; Provider/Modell/Reasoning-Fallback-Kette: Chat-Pane-Selects →
  Editor-Selects (`#prof-edit-*`) → Defaults `openrouter` / `auto/best-coding` / `medium`.
- Session-ID: wenn das Select leer ist, wird `mc_<timestamp14>_<agentId>` erzeugt und als
  Option oben eingesetzt; „Neue Sitzung“ leert nur Anzeige + Input (Session entsteht erst
  mit der ersten Nachricht).
- Modus-Schalter Direct/Mission (`#agent-tab-mode-flat-switch`, `dataset.mode`,
  persistiert in `localStorage archon:agent-tab-mode`) — Halbzustand des Legacy-Handlers:
  Der Modus steht im Body, Mission erzeugt serverseitig einen Task im Freigabe-Status.
- Streaming-Render: `delta`-Chunks werden an `fullText` angehängt und als **Text**
  gerendert (Legacy: kein Markdown — Rebuild: MarkdownView, aber **kein**
  `dangerouslySetInnerHTML`). Unbekannte SSE-Events ignorieren; `[DONE]` beendet.
  Fix gegenüber Legacy: `chunk`/`blocked`/`done`-Payloads auswerten (Blockiert-Grund
  anzeigen statt verschlucken).
- Fehlerpfad: `error`-Event oder Fetch-Fehler → Fehlertext in der Assistant-Bubble +
  „Nachricht erneut versenden“-Button. Erfolgs-Bubble bekommt Aktionsleiste
  Kopieren (`copyAgentMessageText` — Legacy tot, nativ echt implementieren) und
  Vorlesen (`speakAgentMessage` via `speechSynthesis`, `cancel()` vor jedem Speak).
- Retry aus der User-Bubble („Erneut senden“, `dataset.msg`) und Retry „Letzte Nachricht“:
  Legacy erzeugt **jedes Mal eine neue User-Bubble**. Rebuild-Verhalten besser machen,
  aber die Abläufe erhalten: Retry ersetzt den Assistant-Platzhalter zum selben User-Turn;
  ArrowUp im leeren Composer ruft die letzte gesendete Nachricht zurück
  (`window.lastSentUserChatMessage` → React-State).
- User-Bubble-Edit: **existiert im Legacy nicht** (nur Resend). 5b führt Edit als
  „Text in Composer laden + neu senden“ ein (kein Backend-Edit-Endpunkt; Historie ist
  read-only). Als neues Feature kennzeichnen, nicht als Portierung.
- Enter sendet, Shift+Enter = Zeile; Auto-Resize bis 180 px bzw. `maxHeight 25vh` (Capture).
  Das `data-legacy-keydown`-Attribut ist im Bus tot — Enter/Shift/ArrowUp müssen nativ
  verdrahtet werden.
- Diktat: Browser-`SpeechRecognition`/`webkitSpeechRecognition`, `lang:"de-DE"`,
  `interimResults:false`, finales Transkript wird angehängt; Button toggelt Aufnahme,
  beim Senden wird ein laufendes Diktat gestoppt. Kein Server-STT in diesem Pfad.
- Anhänge: Datei-Input (`accept=.txt,.md,.pdf,.csv,.json,.png,.jpg,.jpeg,.py,.js,.html,.ts`),
  Text-/JSON-Dateien ≤ 512 KB werden als Text (max. 8.000 Zeichen) **in die Nachricht
  inliniert**, alle Dateien zusätzlich als `[Anhang: <name>]`-Marker. Das ist nötig, weil
  `/api/chat/stream` keine Attachment-Felder kennt (nur `/api/v1/agent/chat` hätte welche).
  Paste von Dateien in den Composer via `handleAgentTabFileSelected`-Logik (Legacy-Attribut
  tot → nativ als `onPaste` implementieren).
- Sitzungsliste: Select wird live **nie** befüllt (weder SubData noch Data schreiben
  Optionen hinein) — 5b befüllt aus `GET /api/chat/sessions?profile_id=…` und lädt
  Nachrichten über `…/messages`. Umbenennen über `POST …/rename {title}` (Legacy-Pfad tot, §1.6.5).
- Master-Chat-Sprung (`jumpToMasterChatWithCurrentAgent`): Navigation nach
  `/app/operations` + Event `archon:master-chat-profile` — erhalten (MasterChatCore hört darauf).

### 3.6 Profil-Save: Bestand laden, Gate ernst nehmen

- Vor jedem Tools/Skills-Update den Vollbestand laden (Legacy-Muster in
  `saveCurrentProfile` und `patchProfileTools`), sonst leert `POST /profiles` Felder,
  die der Editor nicht kennt.
- Antworten differenzieren: Erfolg / `pending_owner_approval` (Gate-Banner, kein Fehler) /
  `eval_gate_failed` (Fehler, Profil wurde **nicht** aktiviert) / 422 / 403. Die native
  Schicht kann das bereits (`useAgentProfiles`); Legacy zeigt nur Toasts.
- Modell/Provider/Reasoning: Legacy speichert **sofort** bei jeder Select-Änderung
  (`postProfileModelSelection`, `applyProfileModelSelection`-Dynamic-Endpoint mit
  `payloadFromDom` — letzterer ist schemafragil: Select-IDs ergeben Schlüssel wie
  `edit-model` statt `model`, also ebenfalls 422-verdächtig; der HANDLER-Pfad ist der
  funktionierende). Native Schicht speichert erst auf „Speichern“. **5a-Entscheidung:**
  Sofort-Save für Provider/Modell/Reasoning beibehalten (Selects rufen `setModel`
  aus dem Hook) *oder* Draft-Save dokumentiert als Verhaltensänderung — nicht beides
  halb, kein Doppel-Stopfen.

### 3.7 Signale, die ehrlich bleiben müssen

- BotScreen: `active:false/simulated:true/available:false` ist die Wahrheit. Keine
  Fake-Displays, keine erfundene Session (`operations_bot_screen.py:31–34` dokumentiert
  genau diese Sünden der Vergangenheit). Jede Aktion, die nur simuliert, sagt „simuliert“.
- PbD stop-and-synthesize: `executable:false, demo_only:true` — Aufzeichnung als
  Demo-Skill darstellen, nie „Automatisierung läuft“.
- Activity: `placeholder:true`/`live:false` nicht als Live-Log etikettieren.
- Prompt-Optimize: Fallback-Vorlage (200) von echtem Optimizer-Ergebnis unterscheiden
  oder als „Fallback“ kennzeichnen.
- Marketplace-Assign: 500 nach bereits erfolgtem Save ist möglich (kein Rollback) —
  UI muss den Zustand neu laden statt „fehlgeschlagen“ zu behaupten.
- Skills ohne `SKILL.md`: 404-Text anzeigen statt Ersatz-Spezifikation zu erfinden.

---

## 4. Umsetzungsplan 5a / 5b / 5c

### 4.0 Querschnitt (vor allen Paketen, P5d-Koordination)

1. **View-Umschaltung:** Minimal-invasive Variante ohne `App.tsx`-Edit:
   `ui/src/views/generated/index.ts:11` auf `import("@/views/profiles/AgentProfilesView")`
   zeigen lassen. Zusätzlich müssen die drei DataLayer-Mounts in `App.tsx:57–59`
   entfernt/deaktiviert werden (P5d besitzt `App.tsx`) — sonst pollen Data/SubData
   8 s (AgentChatCore 30 s) erfolglos auf nicht existente DOM-IDs. Reihenfolge:
   Umschaltung erst, wenn 5a komplett ist; P5d-Commit und 5a-Integrationscommit
   nacheinander, nicht parallel.
2. **`legacyActions.ts`-Streichungen** erst nach paketweiser Fertigstellung und
   Repo-grep pro Name (`ui/src` ohne die zu löschenden AgentProfiles-Captures).
   Globale Namen (`openContextHelp`, generische `open*`/Fullscreen-Regexe) nie streichen.
   Dialog-Öffner (`openAvatarLibraryModal`, `openLiabilityDisclaimerModal`,
   `openPriceCatalogFor*`, `openSkillDetailModalFromInspector`,
   `openToolConfigModalFromInspector`, `openGatewayManagerModal`,
   `openSurePromptsModal`) dispatchen Events an `DialogHost` (P5d) — native Buttons
   dispatchen dieselben Events direkt; die HANDLER-Einträge werden erst entfernt,
   wenn kein anderer Caller mehr existiert (P5d entscheidet mit).
3. **i18n:** Neue UI-Texte mit den vorhandenen `view.agent_profiles.*`-Keys bzw. neuen
   Keys im selben Muster (`useI18n().t(key, fallback)`), keine Hartcodierung im JSX.

### 4.1 Paket 5a — Kader-Liste/Filter/Suche + Übersicht, Personalakte, SOUL, Fähigkeiten

**Ziel:** Der Kader ist nativ benutzbar: Profil auswählen, anlegen, bearbeiten, speichern,
löschen; Avatar (Upload/Dice/Reset/Library/DragDrop/Paste); SOUL lesen/schreiben/mode-pills
inkl. 403-Pin-Flow; Personalakte lesen/schreiben, Scorecard + Operator-Notes (mit Bugfixes);
Fähigkeiten: Skills-Katalog/Inspektor/Zuweisung, Tools zuweisen/entziehen (Gate);
Aktivitäts-Log in der Übersicht. Chat-Tab zeigt bis 5b die vorhandene
`ProfileChatTab` auf Basis `/api/v1/agent/chat`; BotScreen/Marktplatz/Operations sind
sichtbare, ehrlich als „folgt in 5c“ deaktivierte Tabs.

**Ziel-Dateien (`ui/src/views/profiles/`):**

- `AgentProfilesView.tsx` (Shell: Kopf mit KPIs, Tab-Leiste
  `overview|personalakte|soul|skills|chat|botscreen|marketplace|operations`, „Neu“-Button,
 selectedId aus dem Hook; rendert die neuen Tab-Komponenten, hält alle Tabs gemountet/versteckt)
- Bestehend wiederverwenden: `ProfileGrid.tsx`, `ProfileCard.tsx`, `ProfileAvatar.tsx`,
  `Fields.tsx`, `Feedback.tsx`, `errors.ts`, `ProfileDeleteDialog.tsx`
- `shared.ts`: Avatar-URL-Policy vereinheitlichen (§3.4), `TOOL_CATALOG` =
  `ALL_HERMES_TOOLS` (web_search, browser, terminal, filesystem, execute_code,
  vision_analyze, video_analyze, image_generate, video_generate, bfl_flux3, x_search,
  text_to_speech, speech_to_text, skills, task_planning, memory, context_engine,
  session_search, clarify, delegate_task, cronjob, home_assistant, spotify, discord,
  discord_admin, yuanbao, computer_use (als unavailable markiert), a2a), Callsign ins Draft-Schema
- `useAgentProfiles.ts`: + `createDraft()` (ID `custom_agent_<ts>` wie im Capture-Nativpfad,
  leerer Draft, Fokus aufs Namensfeld nach Mount), + Skill-Assign-Aktion
  (`POST /api/marketplace/skills/assign {profile_id,skill_name}` mit 422/500-Differenzierung),
  Tool-Patch über bestehendes `save()` mit Voll-Payload (Gate kommt aus dem Hook)
- `ProfileEditorPanel.tsx` / `ProfileEditorFields.tsx`: + Callsign-Feld, SOUL-Pills
  (Übersicht), Avatar-Aktionsleiste (Datei/Dice/Reset/Library, DragOver/Drop/Paste echt),
  Tools/Skills nicht mehr nur Read-only-Chips (echte +/−-Buttons im Fähigkeiten-Tab)
- **Neu:** `useSoul.ts` (GET/POST Soul, Mode-Switch mit 403-Flow nach §3.1),
  `ProfileSoulTab.tsx` (Editor, Pfad/Zeichen-Badges, Modus-Pills, Copy via Disclosure-Text)
- **Neu:** `usePersonalakte.ts` (GET/POST mit Leer-Guard, Scorecard GET, Operator-Notes POST),
  `ProfilePersonalakteTab.tsx` (Dossier = MarkdownView gerendert, Raw = Textarea,
  KPI-Leiste, Projekte/Recent-Tasks, Notes-Textarea `pa-operator-notes`-Semantik lokal)
- **Neu:** `useAgentActivity.ts` (GET Activity, 6-s-Polling, `placeholder`-Ehrlichkeit),
  `ProfileActivityPanel.tsx` (in Übersicht)
- **Neu:** `useSkillsCatalog.ts` (GET Liste + GET Einzel, 404-Fall), `ProfileSkillsTab.tsx`
  (zugewiesen/katalog/inspektor mit Assign-Button, Tools-Sektion mit Katalog-Suche)

**Zu löschende Dateien (Integrationsschritt von 5a):**

- `ui/src/views/generated/AgentProfilesView.tsx`
- `ui/src/views/generated/substates/AgentProfiles{Bersicht,Chat,FHigkeiten,Marktplatz,Operations,Personalakte,Screen,Soul}SubView.tsx` (8)
- Einträge in `generated/substates/index.ts` (Lazy-Imports 6–13, Map 73–81) und
  `generated/index.ts:11` (Umschaltung statt Löschung der Datei)
- `ui/src/views/AgentProfilesData.tsx`, `ui/src/views/AgentProfilesSubData.tsx`
  (Logik vorher in obige Hooks/Komponenten portiert; `AgentChatCore.tsx` folgt in 5b)
- Nicht löschen: `ui/src/views/classic/agent-profiles.html` (Archiv-Referenz, kein Live-Import).

**HANDLERS in `legacyActions.ts` nach 5a streichbar** (nach Repo-grep, P5d-koordiniert):
`switchAgentCadreTab, toggleCatalogCollapse, setProfileTabFilter, filterProfilesByCategory,
clearSearchInput, toggleClearBtn, focusProfileNameInput, createNewProfileDraft,
saveCurrentProfile (/HANDLER), deleteCurrentProfile, toggleProfileFavorite,
toggleProfileDeployment, onProfilePersonNameInputChange, onProfileNameInputChange,
onProfileCallsignChanged, onProfileCategoryChange, onProfileModelDropdownChange,
onProfileProviderChange, applyProfileModelSelection (DYNAMIC), refreshAgentScorecard (DYNAMIC),
triggerAvatarFileInput, handleAvatarFileSelected, handleAvatarDragOver, handleAvatarDragLeave,
handleAvatarDrop, handleDiceClick, resetAvatarToDefault, loadInlineSoulMarkdown,
saveInlineSoulMarkdown, switchGlobalOrAgentSoulMode (HANDLER; ENDPOINTS-Doppelung mitstreichen),
copyInlineSoulMarkdown, saveInlinePersonalakteMarkdown, copyInlinePersonalakteMarkdown,
toggleInlinePersonalakteView, saveOperatorNotes, addToolToProfileById, removeToolFromProfile,
filterAvailableSkillsCatalog, filterAvailableToolsCatalog, refreshAgentTabPrices (ENDPOINTS;
Methode ist falsch, nativ GET)`
Dialog-Öffner (§4.0.2) und `openContextHelp` in 5a **nicht** streichen.

**Klick-Tests `/app` (5a):**

1. `/app/agent-profiles` öffnen: native Liste erscheint (kein Capture), Zähler plausibel,
   kein Portal-Polling-Fehler im Konsolen-Log.
2. Suche „<Personenname>“ → Treffer; ✕ leert und zeigt alle. Kategorie-Dropdown + Status-Pills
   (Alle/Aktiv/Standby/Inaktiv) + Favoriten-Stern (Toggle überlebt Reload) kombinieren.
3. Karte anklicken → Editor zeigt gewähltes Profil (nicht „Neuer Spezialist“); Tab-Wechsel
   Übersicht→SOUL→zurück: ungespeicherte Eingabe bleibt (Remount-Test).
4. „Neu“ → leerer Draft mit `custom_agent_…`-ID, Fokus im Namensfeld; Name/Person/Modell
   ausfüllen → Speichern → Profil in Liste; Reload behält es.
5. Name ändern → Speichern mit Gate (neues Tool zuweisen) → Gate-Banner statt Fehler;
   Löschen auf geschütztem Profil (`default`) ist blockiert, auf eigenem Profil
   2-stufig („pending_owner_approval“ sichtbar).
6. Avatar: Datei-Upload (PNG ≤4 MB) wird gespeichert und überlebt Reload; Dice ändert die
   Vorschau ohne Upload; Reset stellt Built-in her; Drag&Drop einer Bilddatei lädt **wirklich**
   hoch; Paste eines Bildes ebenso. Gleiche URL über Reloads (Netzwerk-Tab: kein `?v=`-Flackern
   bei gecachten Avatars).
7. Provider/Modell/Reasoning im Editor ändern → (bei Sofort-Save-Variante) Toast „Modell
   gespeichert“ + Reload zeigt neuen Wert; Custom-Modell-Freitext bleibt möglich.
8. SOUL-Tab: Text lädt für das gewählte Profil (nicht `default`); Zeichen-Badge stimmt;
   Speichern mit entferntem Negative-Scope-Block → 422-Hinweis, Datei unverändert;
   korrekter Save → Erfolg + `pin_refreshed`.
9. SOUL-Pills Übersicht: auf `pro` klicken → ggf. Bestätigungsdialog (403-Pfad) → nach
   Bestätigung Modus gewechselt, alle Pill-Gruppen synchron, Reload zeigt neuen Modus.
   Ablehnung im Dialog → Modus unverändert, Status „Abgebrochen“.
10. Personalakte: Dossier/Raw-Umschaltung wechselt sichtbar; Raw-Text ändern → Speichern
    → Reload zeigt Text; Feld leeren → Blockade/Warnung statt Leer-Save.
11. Personalakte-KPIs/Projekte/Recent-Tasks laden; Operator-Notizen schreiben → Speichern →
    Reload zeigt Notizen (nicht geleert).
12. Fähigkeiten: Katalog lädt (`/api/hermes/skills`), Suche filtert; Skill ohne `SKILL.md`
    anklicken → ehrlicher 404-Hinweis im Inspektor. Assign-Button auf vorhandenem Skill →
    Profil zeigt ihn als zugewiesen; unbekannter Skill → 422-Hinweis.
13. Tools: `+` bei einem Katalog-Tool → Gate-Banner (Owner-Freigabe nötig); `−` bei
    zugewiesenem Tool → entfernt, Reload bestätigt.
14. Übersicht-Aktivität: Log-Zeilen kommen an oder Platzhalter ist als Standby erkennbar
    (nicht „Live“).
15. Preis-Button (falls in Übersicht sichtbar): GET mit `refresh=1` im Netzwerktab, kein 405.
16. Chat-Tab (Interim): Nachricht an `POST /api/v1/agent/chat` antwortet; Auftrag-Button
    in SOUL/Chat-Kopf dispatcht Preis-/Hilfe-Dialoge (P5d) ohne Toast-Fehler.

### 4.2 Paket 5b — Nativer Agenten-Chat (SSE)

**Ziel:** Ein React-Chat im Kader-Chat-Tab auf `POST /api/chat/stream` mit Markdown,
Sessions, Retry/Edit, Diktat, TTS, Inline-Anhängen und Prompt-Chips; die tote
`AgentChatCore`-Hülle ist ersetzt.

**Ziel-Dateien:**

- `ProfileChatTab.tsx` (Shell: Session-Select + Neu/Umbenennen, Modus-Schalter
  Direct/Mission, Provider/Modell/Reasoning-Selects, SOUL-Pills aus 5a-Hook wiederverwenden,
  Header-Aktionen: Master-Chat-Sprung, Preis-Dialog-Event)
- `useProfileChat.ts` **neu transportiert** (gleiche Controller-Schnittstelle, innen SSE):
  Session-Verwaltung (`GET /sessions?profile_id=`, `GET /sessions/{id}/messages`,
  `POST …/rename {title}`), Streaming-Parser (`delta/chunk/blocked/error/mission_created/done`,
  `[DONE]`, Abbruch per `AbortController`), `lastUserText`-Recall, fehlerhafte Turns bleiben
  als Fehler sichtbar (nie als Antwort)
- `components/chat/ChatComposer.tsx` erweitern oder Wrapper in `ProfileChatTab`:
  Diktat-Button (SpeechRecognition de-DE), Anhang-Button + Paste-Handler
  (Text≤512 KB/8.000 Zeichen inline + `[Anhang: …]`-Marker, Accept-Liste wie Capture),
  Auto-Resize (max 180/25vh), Enter/Shift+Enter/ArrowUp pro §3.5
- `components/chat/ChatMessageBubble.tsx` (vorhanden: Markdown via `MarkdownView`, Retry,
  Copy): + Edit-Aktion (Text→Composer), + Vorlesen (TTS, `cancel` vor Speak)
- Prompt-Chips (`insertAgentTabPromptTemplate`-Ersatz): zwei Capture-Vorlagen als Buttons,
  die Text in den Composer einsetzen; Optimize-Button:
  `POST /api/prompts/optimize {prompt: <Composer-Text>}` → `optimized_prompt` ersetzt den
  Composer (Fallback-Antwort kennzeichnen); SurePrompts-Button dispatcht das P5d-Event

**Zu löschende Dateien:**

- `ui/src/views/AgentChatCore.tsx` (+ Mount in `App.tsx:59`, P5d-koordiniert)
- Nicht mehr verwendet danach: `useProfileChat`-Alttransport (`/api/v1/agent/chat`) —
  Datei wird umgeschrieben, nicht gelöscht; ggf. Alt-Hook-Signatur als deprecated markieren.

**HANDLERS/Endpoints nach 5b streichbar:**
`sendAgentTabChatMessage, loadAgentTabChatMessages, createNewAgentChatSession,
renameCurrentAgentTabSession, retryLastUserChatMessage, retryUserChatMessage,
speakAgentMessage, toggleAgentTabDictation, toggleAgentTabModeSwitch,
autoResizeAgentTabInput, handleAgentTabFileSelected, onAgentTabModelChange,
onAgentTabProviderChange, onAgentTabReasoningChange, jumpToMasterChatWithCurrentAgent,
captureScreenForAgentChat (Feature ersatzlos streichen), optimizeMasterChatPrompt (ENDPOINTS)`
Nicht vorhanden (nichts zu streichen): `insertAgentTabPromptTemplate`,
`handleAgentTabInputPaste`, `copyAgentMessageText` (nie verdrahtet).
`openPriceCatalogForAgentTab`/`openSurePromptsModal`: Dialog-Events, Kandidaten nach Grep (P5d).

**Klick-Tests `/app` (5b):**

1. Chat-Tab: Session-Select lädt Sessions des Profils (oder „Neue Sitzung“); Auswahl lädt
   Nachrichten als Markdown (Überschriften/Listen/Code gerendert, kein HTML-Einbetten).
2. Nachricht senden: Assistant-Text streamt tokenweise (`delta`), danach Copy/Vorlesen da;
   Status wechselt Bereit→Antwort…→Bereit; Send-Button währenddessen deaktiviert.
3. Enter sendet, Shift+Enter bricht um, Composer wächst bis 180 px; ArrowUp im leeren
   Composer holt die letzte Nachricht zurück.
4. Fehlerfall (Quarantäne/Er offline): Fehlertext in der Bubble + Retry-Button; Retry
   sendet denselben Text **ohne** zweite User-Bubble und ersetzt die Antwort.
5. User-Bubble „Bearbeiten“ → Text steht im Composer → Senden erzeugt neuen Turn.
6. Diktat: Mikrofon-Button startet (de-DE), finales Transkript landet im Composer;
   erneuter Klick/♢Senden stoppt.
7. Anhang per Button und per Paste: TXT wird in der Nachricht sichtbar inliniert,
   PDF/PNG erscheint als `[Anhang: name]`-Marker; Senden funktioniert mit beiden.
8. Modus Mission: Umschalter bleibt nach Reload (localStorage); Senden erzeugt Task
   (Freigabe-Button im Chat führt in die Operations-Freigabe, P5d-Route).
9. Session umbenennen (native Eingabe statt `prompt()`) → Reload zeigt Titel.
10. Neue Sitzung → leerer Verlauf, erste Nachricht erzeugt Session im Select.
11. Prompt-Chips setzen Text in den Composer; Optimize ersetzt den Text durch den
    5-Felder-Prompt (Netzwerk: `POST /api/prompts/optimize` mit `{prompt}`; erreichbarer
    Fallback wird als solcher angezeigt).
12. Vorlesen spricht die Antwort (Chrome), Copy landet in der Zwischenablage;
    „In Master-Konsole öffnen“ landet in Operations mit gesetztem Profil.
13. Blockiert-Fall (Prompt-Injection-Text): `blocked`-/`chunk`-Event wird als
    Sperr-Hinweis angezeigt, kein leerer Antwort-Bubble.

### 4.3 Paket 5c — BotScreen, PbD, Marktplatz, Agent-Operations

**Ziel:** Die vier verbleibenden Tabs sind nativ und ehrlich: BotScreen zeigt den echten
(Un-)Verfügbarkeitsstatus, Takeover/Resume/Abort/Interaktion typed; PbD nimmt auf und
synthetisiert Demo-Skills ohne Ausführungs-Versprechen; Marktplatz liest alle Quellen und
rekutiert/weist typed zu (mit ausgewiesener Recruit-Grenze); Operations zeigt Scorecard,
Gateway-Lifecycle und Task-Übergabe an P5d.

**Ziel-Dateien:**

- **Neu:** `useBotScreen.ts` (Status-GET, Takeover `POST …/takeover/request {reason,url,agent_name}`,
  Resume `POST …/takeover/resume`, Abort `POST …/abort`, Interact `POST …/interact {action,x,y,text}`
  mit Simulated-Anzeige, 409 nach Abort sichtbar), `ProfileBotScreenTab.tsx`
  (Statuskarte aus Snapshot: active/available/reason/agent/url/takeover; Adressfeld +
  „Übernahme anfordern“; Instruktionsfeld + Senden → `POST /api/operations/tasks
  {message,agent_id:<selected>,title?}` mit Erfolg nur bei `task_id`; Fullscreen per
  `requestFullscreen`; Autorisierungs-Schalter als lokales Gate mit Hinweis;
  A11y-Schalter als lokales Observation-Flag mit Hinweis „keine CUA-Observation“;
  Applications-/Matchmaking-Kästen des Captures **nicht** übernehmen)
- **Neu:** `usePbD.ts` + `ProfilePbDPanel.tsx` (in BotScreen-Tab: Titel/URL →
  `POST …/pbd/start {title,target_url,creator_agent}`; Kommentar + Aktionstyp →
  `POST …/pbd/event {action_type:"voice_instruction",details:{},commentary}` bzw. synthetische
  UI-Events; Status-Poll `GET …/pbd/status`; Stopp → `POST …/pbd/stop-and-synthesize {skill_slug?}`
  mit Anzeige `skill_path/script_path/trace_path` + `executable:false`-Hinweis;
  Recorder-200-Fehler `{status:"error"}` als Fehler zeigen)
- **Neu:** `useMarketplace.ts` (GET sources/templates/template + skills/sources/skills/skill,
  503-Handling, 300-ms-Debounce-Suche), `ProfileMarketplaceTab.tsx`
  (Talent/Skill-Umschalter lokal; Recruit `POST /api/marketplace/recruit {source,template_id,name?}`
  mit 422-Text `negative_scope_required` als ehrliche Grenze; Assign über den 5a-Hook)
- **Neu:** `useGateway.ts` (list/start/stop/autostart/config/stop-all, `default`-Sonderregeln),
  `ProfileOperationsTab.tsx` (Statuskarten aus Profil + Scorecard, Recent Tasks aus Scorecard,
  „Keine aktiven Aufgaben“ nur bei echter Leerlage; zugewiesene Tasks erst nach empirical
  Shape-Pin von `GET /api/operations/kanban/tasks`; Gateway-Panel mit Start/Stop/Autostart +
  Idle-Timeout; „Aufgabe zuweisen“ dispatcht `archon:open-dialog {name:"openNewTaskModal",
  args:[selectedId]}` an P5d)

**Zu löschende Dateien:** keine weiteren Capture-/Data-Dateien (in 5a/5b bereits entfernt).
Allenfalls `useProfileChat`-Altpfad-Reste aus 5b.

**HANDLERS/Endpoints nach 5c streichbar:**
`navigateCadreBotScreen, sendCadreBotScreenInstruction, refreshCadreBotScreen,
emergencyAbortBotScreen, toggleBotScreenPbDRecording, addPbDCommentary (alle ENDPOINTS),
toggleBotScreenAgentAuthorization, toggleCadreBotScreenA11y, testCadreAgentCursor,
switchMarketplaceTab, onMarketplaceSourceSelectChange, onMarketplaceTemplateSelectChange,
onSkillMarketItemSelectChange, onSkillMarketSourceSelectChange,
recruitSelectedMarketplaceTemplate, assignSelectedMarketplaceSkillToProfile (ENDPOINTS),
toggleActiveAgentGateway, openGatewayManagerModal (Dialog-Kandidat, Grep+P5d)`
Ungenutzte Aliase (`refreshBotScreen`, `handleBotScreenClick`,
`handleCanvasDemonstrationClick`, `resumeBotTakeover`) nur nach Repo-grep streichen.
Nach 5c sind `currentProfileId`, `applyAvatarUrl`, `cleanAvatarUrl`/`window.withAvatarRevision`
in `legacyActions.ts` entbehrlich, sobald kein anderer Caller mehr existiert (Grep-Pflicht;
`toggleCadreBotScreenFullscreen`-Generic-Regex bleibt für andere Views bestehen).

**Klick-Tests `/app` (5c):**

1. BotScreen-Tab: Statuskarte zeigt „Status nicht verfügbar“ (`active:false`,
   `reason: computer_use_unavailable`), kein Fake-Desktop. Refresh-Button macht GET
   (Netzwerk-Tab: kein 405).
2. „Übernahme anfordern“ mit Grund + URL → Antwort `takeover_active`, Hinweis im Tab;
   „Agent fortsetzen“ (Resume) → Status zurück, kein Toast-Fehler.
3. Interaktion (Klick auf die simulierte Fläche) → Antwort `simulated` wird als
   Simulation etikettiert; nach Notfall-Abbruch → 409-Hinweis, bis Resume.
4. Notfall-Abbruch → Zustand „abgebrochen“ sichtbar, BotScreen-Sperre aktiv; zweiter
   Klick ist idempotent.
5. Anweisung senden: Text + Senden → Antwort enthält `task_id`, Link/Status zeigt
   `review`; leerer Text → Validierung ohne Request; Netzfehler → Fehlerkarte, kein
   Fake-Erfolg.
6. Fullscreen-Button → Viewport im Browser-Vollbild; Esc/Exit-Button zurück.
7. Autorisierung aus → Interact wird lokal blockiert (Hinweis); ohne Backend-Toggle
   kein falsches „server-seitig gesperrt“-Versprechen.
8. PbD: Start mit Titel → „Aufnahme läuft“ + Session-ID; Kommentar absenden → Schrittzähler
   steigt; Ereignis ohne Start (Reload-Trick) → Fehlertext statt Erfolg. Stop →
   Ergebnis mit Skill-/Skript-/Trace-Pfad und Demo-Hinweis; „Ausführen“-Button existiert
   nicht.
9. Marktplatz Talent: Quelle wechseln lädt Vorlagen; Suche (300 ms) filtert; Detail zeigt
   `system_prompt`. Recruit auf **neue** Vorlage → 422 `negative_scope_required` wird als
   Grenze erklärt (bis Backend-Fix). Recruit/Assign auf Bestandsprofil mit verdrahtetem
   Skill → Erfolg + Profil-Refresh zeigt Änderung; unbekannter Skill → 422 `skills_unresolved`.
10. Marktplatz Skill: Quellen/Items/Detail wie in 5a-Inspektor; „Diesem Agenten zuweisen“
    mit gewähltem Profil → Erfolg; ohne Auswahl → Blockade.
11. Operations: Statuskarten aus aktuellem Profil; Gateway-Liste lädt, Start/Stop eines
    Nicht-Default-Profils mit Ergebnis/Fehler (502-Text sichtbar); `default`-Stop ist
    deaktiviert/erklärt. Autostart-Toggle + Idle-Timeout speichern (Config-GET bestätigt).
12. „Aufgabe zuweisen“ öffnet das P5d-Modal vorbelegt mit dem gewählten Agenten;
    Modal-Abbruch lässt den Kader unverändert.

### 4.4 Schnitt- und Integrationsreihenfolge

1. **5a zuerst**, inkl. des einen View-Switches (§4.0.1) als Integrationscommit zusammen
   mit P5d (`App.tsx`-Mounts). Bis dahin bleiben Capture/Data-Dateien im Repo.
2. **5b danach** (Chat-Tab im nativen Shell wird vom Interim-Transport auf SSE umgestellt;
   `AgentChatCore` wird gelöscht). Berührt keine 5a-Dateien außer `ProfileChatTab`/
   `useProfileChat`.
3. **5c zuletzt** (BotScreen/Marktplatz/Operations-Tabs waren bis dahin deaktivierte
   Platzhalter im nativen Shell). Eigene Hooks, keine Änderungen an 5a-Datenhooks außer
   dem Assign-Hook beim Marktplatz.
4. `legacyActions.ts`-Streichungen paketscharf **nach** dem jeweiligen Paket mergen
   (Grep-Beleg pro Name); Dialog-Öffner erst nach P5d-Finalisierung.
5. Vor 5c-Start: Backend-Entscheidung zum Recruit-Guard (§2.7) einholen; falls kein
   Fix, bleibt der 422-Hinweis das spezifizierte Verhalten.

### 4.5 Offene Entscheidungen (vor/nicht in den Paketen)

| # | Entscheidung | Empfehlung |
|---|---|---|
| D1 | Avatar-`?v=`-Politik (§3.4) | Strippen wie live (cache-stabil); rev4 nur, falls ein Cache-Bust für Built-ins nachweislich nötig ist. Mit Klick-Test 6 (§4.1) festnageln. |
| D2 | Modell/Provider/Reasoning: Sofort-Save (Legacy) vs Draft-Save (nativ) (§3.6) | Sofort-Save via `setModel` beibehalten — entspricht dem sichtbaren Legacy-Verhalten und verhindert „vergessen zu speichern“. |
| D3 | Skill-Assign: Marketplace-Endpunkt vs Profil-Save | Marketplace-Endpunkt (Verdrahtungs-Check + Mirror + Pin). |
| D4 | Recruit für Neu-Profile (§2.7) | Backend-Ticket: Guard muss für Neu-Anlagen einen Scope ableiten oder einen Preview-/Bestätigungsflow bekommen. Bis dahin ehrlicher 422. |
| D5 | Zugewiesene Tasks im Operations-Tab: Kanban-Shape pinnen oder Scorecard-Recent-Tasks | Erst Shape empirisch prüfen; notfalls nur Scorecard-Tasks (keine erfundene Liste). |
| D6 | A11y-Toggle ohne CUA-Observation | Als lokales Flag mit Hinweistext, keine Aktions-Behauptung. |


---

## 5. Verifikationshinweise für die Umsetzung

- Keine Live-Backend-Annahmen aus diesem Dokument ableiten, ohne den jeweiligen Router
  erneut zu lesen — P5d und Paketänderungen können Verträge/Ids verschieben. Insbesondere
  vor dem View-Switch die DataLayer-Mounts und Dialog-Event-Namen gegen den dann aktuellen
  `App.tsx`/`DialogHost.tsx`-Stand prüfen.
- Jede Streichung aus `legacyActions.ts` mit Repo-grep (`<name>(` in `ui/src`, ohne die
  gelöschten AgentProfiles-Captures) belegen; das Dokument listet Kandidaten, keine Freigaben.
- Fehlerfälle sind Teil der Abnahme: 401/403/404/409/422/500/502-Texte müssen unterscheidbar
  bleiben (SOUL-Pin, Skill-404, Marketplace-422, Gateway-502, Chat-Blocked).
