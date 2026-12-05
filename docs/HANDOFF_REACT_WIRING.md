# Übergabe: React-UI-Verdrahtung (ARCHON-OS)

**Stand:** 04.12.2026, abends · **Autor:** Hermes-Agent (DeepSeek) · **Zielgruppe:** ein stärkeres Modell (z. B. Gemini 2.5/3 Pro) mit Repo-Zugriff
**Repository:** `C:\.Antigravity-projekte\AgenticOS-2026`
**Laufende Instanz:** Docker-Container `ARCHON-OS`, `http://localhost:8501`
**Nichts davon ist committet.**

---

## 1. Worum es geht

Es gibt zwei Oberflächen im selben Dienst:

| Route | Was | Status |
|---|---|---|
| `/` | klassische UI aus `static/index.html` + `static/js/*.js` | produktiv, unangetastet |
| `/app` | React-Nachbau in `ui/src` (`vite`-Build nach `ui/dist`, ausgeliefert vom Backend) | Baustelle |

Ziel des Auftrags: `/app` soll **pixelgenau** zur klassischen UI sein **und** dieselben echten Daten zeigen. Pixelparität ist weitgehend erreicht (12 von 17 Ansichten 98,8–99,8 % ohne Sidebar). Das **Datenproblem** ist der offene Teil.

---

## 2. Der zentrale Befund (das ist der „tiefere Bug")

**Der Umbau hat Markup erzeugt, keine Anwendungen.** Alle 17 generierten Ansichten in `ui/src/views/generated/*View.tsx` sind 1:1-Kopien des DOM aus `static/index.html` — inklusive der damals gerenderten Werte. Beweis:

```bash
grep -c "fetch(" ui/src/views/generated/*View.tsx
# → 0 bei allen 17 (nur DashboardView hat 1)
grep -c "useState" ui/src/views/generated/OperationsView.tsx   # → 0
```

Das heißt: **Jede Ansicht ist statisch.** Sie zeigt, was beim Erfassen im DOM stand — inklusive „Demo"-Werten, „Lade …"-Texten und Fehlerbannern, die damals zufällig sichtbar waren. Daten müssen deshalb pro Ansicht in **separaten Komponenten** nachgerüstet werden, die per `createPortal` in die vorhandenen, leeren Container rendern.

**Zweiter, tiefer liegender Punkt:** `SubStateSwitch` (`ui/src/views/SubStateSwitch.tsx`) tauscht beim Tab-Klick die *ganze* Ansicht gegen einen erfassten Unter-Ansicht-Snapshot (`ui/src/views/generated/substates/*.tsx`, 88 Dateien). Diese Substates sind wieder reine Markup-Kopien ohne Daten. Jeder Tab-Wechsel kann also eine frisch gefüllte Ansicht durch eine leere Kopie ersetzen. Das ist die strukturelle Ursache dafür, dass „Tabs nicht funktionieren".

---

## 3. Architektur der React-App

```
ui/src/App.tsx                  Routen → navItem.id ("operations", "addresses", …)
                                rendert: <SubStateSwitch viewId base={<FrozenView/>} />
                                         + Datenkomponenten als Geschwister
ui/src/nav/navigation.ts        17 Einträge: id, path, label, Pillar
ui/src/shell/Sidebar.tsx        Sidebar + Footer + Einstellungen (SystemSettingsModalView)
ui/src/views/SubStateSwitch.tsx Tab→Substate-Auflösung (matchSubState, Suffix-Score)
ui/src/views/generated/         17 Ansichten (Markup-Kopien, KEINE Daten)
ui/src/views/generated/substates/ 88 Unter-Ansichten (Markup-Kopien)
ui/src/views/*Data.tsx          DIE Datenebene (siehe Liste unten)
ui/src/lib/legacyActions.ts     Klickbus: löst data-legacy-click="fn(args)" auf
ui/src/styles/runtime-parity.css Pixel-Feinschliff (Padding, Fontgröße, Footer)
```

### Datenkomponenten (Stand jetzt)

| Datei | Ansicht | Quelle | verifiziert |
|---|---|---|---|
| `DashboardView.tsx` (inline) | dashboard | `/api/system/health`, `/api/guardian/stats`, `/api/hermes/profiles`, `/api/operations/approvals/requests`, `/api/operations/kanban/tasks`, `/api/operations/audit-log` | ja, live |
| `DataLists.tsx` | items (Artikel) | `/api/erp/items` | ja, 4 Artikel |
| `AuditLogTable.tsx` | log-stream/audit | `/api/operations/governance/audit-log` | ja, 100 Zeilen |
| `AgentProfilesData.tsx` | agent-profiles Liste + Editor | `/api/hermes/profiles` | ja, 72 Profile |
| `AgentProfilesSubData.tsx` | Fähigkeiten/SOUL/Personalakte/Marktplatz/Aktivität | `/api/hermes/skills`, `/api/v1/hermes/soul/{id}`, `/api/v1/hr/personalakte/{id}`, `/api/marketplace/…`, `/api/v1/agent/{id}/activity` | ja (Log braucht ~9 s) |
| `KanbanBoard.tsx` | operations → Kanban | `/api/operations/kanban/tasks` + `bulk` | ja, move/assign/tag am Backend belegt |
| `ApprovalPoliciesData.tsx` | approval-policies | `/api/operations/approvals/policies` | ja, 9 Regeln |
| `WatchdogData.tsx` | watchdog | `/api/v1/watchdog/{config,free-tier,alarms}` | ja, 30 Funde |
| `LogStreamData.tsx` | log-stream | `/api/v1/events/stream` (SSE), `/api/v1/container/all-logs` | ja, 235 Zeilen |
| `InboxData.tsx` | inbox | `/api/views/inbox/items` + `/api/ceo-inbox/messages` | ja, 50 Meldungen |
| `ShowroomData.tsx` | showroom | `/api/views/showroom/{tree,apps,file-content}` | ja (Baum braucht 3 s!) |
| `ResearchData.tsx` | research | `/api/v1/research/{providers,sources,history}` | ja |
| `LibraryData.tsx` | library | `/api/v1/library/books`, `/api/views/library/vault/tree` | ja |
| `FinanceData.tsx` | finance | `/api/operations/{receipts,esign/contracts,dunning/invoices}` | ja (DB leer) |
| `GuardianData.tsx` | guardian | `/api/guardian/{stats,config}`, `/api/concurrency/status` | ja |
| `CrmData.tsx` | addresses | `/api/crm/{contacts,report}` | teilweise (siehe 5.2) |
| `BoardroomData.tsx` | ai-mastermind | `/api/boardroom/{frameworks,history}` | **nein**, rendert nicht (siehe 5.3) |
| `MasterChatData.tsx` | operations → Master Chat | `/api/chat/{sessions,context-status,compact-session}` | unklar |
| `OperationsData.tsx` | operations → Projekte | `/api/operations/projects/overview`, `/api/v2/workflows/events` | gerade gebaut, ungeprüft |

---

## 4. Die sieben Fallstricke (bitte zuerst lesen, sie haben Stunden gekostet)

1. **`!important` in React-Inline-Styles wird komplett verworfen.** `style={{fontSize:"28px !important"}}` → Eigenschaft fehlt im DOM. 885 Stellen mussten entfernt werden.
2. **React besitzt seine Container.** Ein Portal in ein Element, dessen Kinder React rendert, wird beim nächsten Render weggeräumt. Lösung: eigener Geschwister-Host (`ui/src/views/clearPlaceholder.ts` → `ensureHost`) oder Portal in ein *leeres* Capture-Panel.
3. **Container existieren erst nach dem Lazy-Mount.** Ein `document.getElementById` im `useEffect` mit `[]` findet nichts. Immer pollen (250 ms, max 8 s) — sonst bleibt die Ansicht dauerhaft auf Capture-Werten.
4. **Timeouts nicht zu knapp.** `/api/views/showroom/tree` braucht 3,0 s, `/api/guardian/config` 4–17 s, `/api/v1/library/books` bis 10 s. 2,5-s-AbortController haben den Showroom komplett lahmgelegt. Aktuell: 7–20 s je Endpunkt, **nie** `Promise.all` über einen langsamen Endpunkt.
5. **`SubStateSwitch` kann Daten zerstören.** Die Brücke für `set…SubTab('x')` tauscht die ganze Ansicht. Für Ansichten mit Datenkomponente ist sie jetzt per `DATA_VIEWS`-Set deaktiviert — wer eine neue Datenkomponente baut, muss die viewId dort eintragen (`SubStateSwitch.tsx` **und** `legacyActions.ts`).
6. **Der Klickbus quittiert alles mit einem Toast.** `legacyActions.ts` meldete für jeden unbekannten Handler „Noch nicht verdrahtet: fn" — auch für Tabs, die längst funktionierten. Jetzt für Tab-Klicks in `DATA_VIEWS` stumm; nicht wieder einbauen.
7. **React-kontrollierte Inputs/Selects in Tests nicht per `el.value` setzen.** Nötig: `Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el, v)` plus `input` **und** `change`. Sonst meldet der Test „Keine Auswahl", obwohl die UI stimmt.

---

## 5. Offene Bugs mit Beweisen

### 5.1 Operations — fast alle Untertabs leer
Tabs: Operations (Projekte), Master Chat, Kanban, Organisation, Workflows, n8n-Automation, Kalender, Usecases.
- **Kanban funktioniert** (verifiziert: `move` todo 1/done 2 → todo 0/done 3, POST 200; `assign` → `assignee:default`; `tag` → `tags:["pruefung"]`).
- **Projekte:** `/api/projects` → **502 `proxy_unreachable`**. Alternative `GET /api/operations/projects/overview` → **200**, 6 Projekte. `OperationsData.tsx` nutzt die Alternative, ist aber ungeprüft.
- **Organisation:** `GET /api/operations/org-chart` → 200, `GET /api/operations/org-hierarchy` → 200. Nicht angebunden.
- **Workflows:** `GET /api/v2/workflows/events?limit=20` → 200. Nicht angebunden (Usecases ebenso).
- **Usecases-Tab:** Container-IDs unbekannt, nie geprüft.

### 5.2 CRM / Addresses
`CrmData.tsx` füllt `#crm-kontakte-table-body` (Tabelle) und `#crm-bericht-container` (KPIs). Beide Container liegen aber in **anderen Untertabs**; der Standard-Tab zeigt „Adressstamm" mit Capture-Text („5 von 5 Adressen"). KPI-Container hatte 0 px Höhe → unsichtbar. **Zu prüfen:** welche sichtbaren Container der Standard-Tab hat.

### 5.3 AI-Boardroom — rendert überhaupt nicht
Endpunkt ist schnell und liefert Daten (`/api/boardroom/frameworks` → 200, 47 KB, 47 ms). Trotzdem:
```
#boardroom-history-list innerHTML = '<div class="text-center py-6 …">Noch keine Debatten</div>'
body.innerHTML enthält weder "Sitzungen werden geladen" noch "Verfügbare Frameworks"
```
⇒ Die Komponente läuft nicht oder ihr Portal landet in einem nicht gerenderten Baum. Zuletzt zusätzlich in `AiMastermindView.tsx` eingehängt (Import + `<BoardroomData viewId="ai-mastermind" />`), **ungeprüft**.

### 5.4 Plugins
`GET /api/plugins` → **502 `proxy_unreachable`** (Backend-Proxy down). Frontend kann nichts füllen. Alternative? `/api/v1/plugins` → 200, 3 Plugins — noch nicht angebunden.

### 5.5 Weitere bekannte Backend-Lücken
- `/api/system/health` antwortet **nicht** (Timeout > 8 s) → „Stabilität", Daemon-Zeile, Watchdog-Zeile im Dashboard fallen auf „unbekannt" zurück.
- `/api/chat/context-status?session_id=…` → `{"error":"auth_unavailable"}` → Kontextanzeige im Master Chat kann nicht gefüllt werden, bis das LLM-Auth steht. `/api/chat/sessions` → `{sessions: []}`.

---

## 6. Wie man prüft (bitte messen, nicht glauben)

**Login-Session:** `scripts/parity/session.json` (Playwright `storageState`, Cookie `archon_session`, gültig bis 03.01.2027).

```bash
# 1. Typen + Build (Pflicht, vor jedem Test)
cd ui && npx tsc -p tsconfig.json --noEmit && npm run build

# 2. Endpunkt direkt prüfen (Cookie aus session.json)
CK=$(python3 -c "import json;d=json.load(open('scripts/parity/session.json'));c=d['cookies'][0];print(c['name']+'='+c['value'])")
curl -s -m 8 -H "Cookie: $CK" http://localhost:8501/api/operations/projects/overview | head -c 300

# 3. Ansicht im Browser prüfen (Muster: beliebiges probe_*.mjs)
node scripts/parity/verify_all.mjs      # alle 17 Ansichten, Textmenge + Demo-Wörter
node scripts/parity/audit_tabs.mjs      # alle Tabs: ändert der Klick den Inhalt?
node scripts/parity/shot_one.mjs /operations scripts/parity/_ops.png   # Screenshot
```

**Wichtig:** Nach jedem Build hart neu laden (Strg+F5) oder `?v=${Date.now()}` an die Route hängen — sonst misst man das alte Bundle. Ausgelieferter Hash lässt sich prüfen: `curl -s http://localhost:8501/app | grep -o 'index-[A-Za-z0-9_-]*\.js'`.

**Browser-Automatisierung:** Playwright ist im Repo verfügbar (`node scripts/parity/*.mjs`, `chromium.launch()`), Kein laufender Vite-Dev-Server nötig — `/app` liefert das gebaute Bundle.

---

## 7. Empfohlene Reihenfolge für die nächste Sitzung

1. **Grundlage klären (30 Min):** In `App.tsx` prüfen, wann `SubStateSwitch` eine Substate rendert und wann die Basis. Werkzeug: `document.querySelectorAll('[id^="view-"]')` und ein `MutationObserver`, der protokolliert, welcher Baum gerade hängt. **Das ist der vermutete Kern des „tiefen Bugs":** Datenkomponente hängt am Basis-Baum, sichtbar ist aber die Substate.
2. **Operations:** `OperationsData.tsx` erweitern — Projekte (`/api/operations/projects/overview`), Organisation (`/api/operations/org-chart`), Workflows (`/api/v2/workflows/events`), Usecases (Endpunkt unbekannt → im klassischen JS `static/js/operations_*.js` suchen). Danach jeden der 8 Tabs einzeln im Browser prüfen.
3. **Boardroom:** Ursache aus 5.3 finden (Komponente läuft nicht) — dann Frameworks im sichtbaren Container rendern.
4. **CRM:** sichtbare Container des Standard-Tabs ermitteln, KPIs dorthin.
5. **Master Chat:** Kontext/Kosten gegen `/api/chat/context-status` + `/api/guardian/stats`; Komprimierung via `POST /api/chat/compact-session`.
6. **Plugins:** `/api/v1/plugins` statt `/api/plugins`.

---

## 8. Regeln für dieses Projekt (Auftraggeber-Vorgaben)

- **Kein Embedding** eigener Views (kein `iframe`, kein `dangerouslySetInnerHTML`) — Ausnahme nur für echte Fremdsysteme (AnythingLLM/RAG auf Port 3001).
- **Pixelparität messen, nicht schätzen:** `scripts/parity/shots.mjs` + `diff.py` (Screenshot-Diff 1600×1000 mit Offset-Suche). Aktuell: 12 von 17 Ansichten 98,8–99,8 % ohne Sidebar; datengetriebene Views können die 99,5-%-Schwelle gegen ein statisches Capture naturgemäß nicht halten.
- **`/` bleibt klassisch**, bis `/app` abgenommen ist.
- **Pflichtenheft der Ehrlichkeit:** Statuscode im UI zeigen statt Demo-Werte erfinden. „Weiß nicht" ist erlaubt, „sieht gut aus" nicht.
- **Kein `git commit`/`push` ohne ausdrückliche Anweisung.**
- Sprache: Deutsch.

---

## 9. Dateien, die in den letzten Sitzungen entstanden (Änderungsstand)

```
ui/src/views/{DataLists,AuditLogTable,KanbanBoard,AgentProfilesData,AgentProfilesSubData,
              ApprovalPoliciesData,WatchdogData,LogStreamData,InboxData,ShowroomData,
              ResearchData,LibraryData,FinanceData,GuardianData,CrmData,BoardroomData,
              MasterChatData,OperationsData,CssLiveStudio,SubStateSwitch,clearPlaceholder}.tsx
ui/src/lib/legacyActions.ts        Klickbus (HANDLERS, DATA_VIEWS, Tab-Toasts stumm)
ui/src/App.tsx                     Mounts aller Datenkomponenten
ui/src/shell/Sidebar.tsx           Sidebar/Footer/Settings-Trigger, Palette → CSS-Live-Studio
ui/src/styles/runtime-parity.css   Pixel-Feinschliff
scripts/parity/*.mjs,*.py          Mess- und Prüfwerkzeuge
```

**Verifiziert funktionierend (letzter Stand):** Dashboard (live), Artikel, Audit-Log, Profilliste (72), Kanban (move/assign/tag), Freigabe-Regeln (9), Watchdog (30 Funde), Log-Stream (235 Zeilen), Inbox (50), Showroom-Baum, Research-Quellen, Library-Erfasser, Finance/Guardian (Leerzustände), Settings-Untermenüs (Kernel/E-Mail/System/…), CSS-Live-Studio (Alt+S, Speichern nach `/api/themes/archon-live`).

**Definitiv offen:** Operations (Projekte/Organisation/Workflows/Usecases), Boardroom, CRM-Standardtab, Master-Chat-Kontext, Plugins (Backend), `/api/system/health` (Backend-Timeout).
