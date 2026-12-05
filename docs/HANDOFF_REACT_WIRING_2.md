# Übergabe 2: React-UI-Verdrahtung (ARCHON-OS) — Fundament steht, Restarbeiten

**Stand:** 05.12.2026, früh · **Autor:** Hermes-Agent (GLM) · **Zielgruppe:** Nachfolge-Agent mit Repo-Zugriff
**Repository:** `C:\.Antigravity-projekte\AgenticOS-2026`
**Laufende Instanz:** Docker-Container `ARCHON-OS`, `http://localhost:8501`
**Commits:** KEINE — alles liegt uncommittet im Working Tree (Auftrag des Nutzers; committet nur er selbst).

---

## 1. Was seit dem ersten Handoff passiert ist (kurz)

Das erste Handoff (`docs/HANDOFF_REACT_WIRING.md`) diagnostizierte: alle 17 generierten
Views sind statische Markup-Kopien, `SubStateSwitch` tauscht beim Tab-Klick die ganze
View gegen 88 statische Substate-Snapshots, Tabs „funktionieren nicht".

**Das Fundament ist jetzt gebaut und live verifiziert.** Der Nutzer entschied per
Clarify: *Mechanismus bleibt, Snapshots werden mit Daten gefüllt* (kein Umbau auf
reine Panel-Umschaltung). Umgesetzt über eine **DOM-Epoche**:

```
ui/src/lib/domEpoch.ts     MutationObserver zählt, wie oft die View-Wurzel
                           (#root main [id^="view-"]) ausgetauscht wurde
ui/src/App.tsx             useDomEpoch() in AppShell; ALLE 19 Datenkomponenten
                           in EINER <DataLayer key={domEpoch} viewId={key}>:
                           jeder Wurzel-Tausch → frischer Mount → Komponenten
                           docken an die Container des NEUEN Baums an.
                           DialogHost bewusst AUSSERHALB (Dialoge überleben).
ui/src/views/SubStateSwitch.tsx  DATA_VIEWS-Guards ENTFERNT (Mechanismus überall
                           aktiv), Substate-Element memoisiert
```

**Beweise (nicht Behauptungen):** Nach jedem Tab-Klick re-fetchen die Komponenten
(`performance`-Einträge belegen `/api/v1/watchdog/free-tier`, `/api/operations/kanban/tasks`,
`/api/v1/library/books`, `/api/ceo-inbox/messages` …) und füllen den Substate-Baum
(`data-archon-host`-Hosts entstehen im NEUEN Baum, gefüllt). Verifiziert in
Watchdog (alle 5 Tabs, Capture-Tell „--:--" verschwunden), Operations→KANBAN/Projekte,
Research→Quellen, Library→Erfasser, Agent-Profile-Editor (alle 6 Substates),
Items-Filter, Guardian, Inbox-Basis, Log-Stream, Finance (ehrliche Leerezustände).

## 2. Zusätzlich erledigt (alle gegen Live-API-Ground-Truth verifiziert, null Page-Errors)

| Posten | Lösung | Beweis |
|---|---|---|
| Boardroom (5.3) | 3 Ursachen gefixt: DataLists-Duell-Schreiber entfernt (räumte Portal-Kinder weg → removeChild-Errors); Summary ist `<textarea>` → Fremd-Schreibzugriff `.value` statt Portal (ungültiges HTML!); Badge „00" → `.textContent`-Ersatz; `#boardroom-framework-select` mit 56 echten Optionen | Badge „0", 56 Optionen, „55 Frameworks in 7 Kategorien" in Textarea sichtbar |
| Operations→Organisation | Live-Streifen (CEO, 72 Agenten, 7 Teams) als erstes Kind von `#ops-view-org` — NICHT in die Grid/Flow-Container (modusabhängig sichtbar/versteckt) | „CEO — Chief Executive Officer · 72 Agenten" |
| Operations→Workflows | `/api/v2/workflows/templates` (54) in `#ops-workflow-templates-mount`; Capture-Fehlerkarte verdeckt | „Wiederkehrende Content-Pipeline …" |
| Operations→Usecases | `/api/usecases/query?limit=60` (120 total) in leeres `#uc-grid`, Badge `#uc-count` | „60 / 120 Einträge" + erste Karten |
| CRM (5.2) | Badges „5 von 5" (Capture) → **„0 von 0"** (API leer), Capture-Zeilen verdeckt, ehrlicher Leerzustand | „0 von 0 Adressen", „Keine Kontakte erfasst." |
| Plugins | NEU `ui/src/views/PluginsData.tsx`: `/api/v1/plugins` (nicht `/api/plugins` → 502!), Badge „--" → „3 aktiv"; DataLists-Registry-Eintrag repariert (`arrayKey: "plugins"`) | „Cost & Token Guard 1.1.0 …", „3 aktiv" |
| Approval-Policies | DataLists auf **Mehrfach-Einträge pro View** umgebaut (vorher `find()` → nur erster); Queue-tbody füllt jetzt; Badge-Portale („00"/„0 Ausstehend 0 Ausstehend") → Fremd-Schreibzugriff | „Keine Anträge in der Warteschlange", queueCount „0" |
| Agenten-Kader (05.12., Nutzer-Liste 1a–c, `verify_kader2.mjs`) | a) Filter Aktiv/Favoriten/Alle: Legacy-Bus löst `setProfileTabFilter` nicht auf → direkter document-Capture-Listener auf `#tab-filter-*` in AgentProfilesData (Klassen wie im Classic); b) Avatar springt mit: `#prof-edit-avatar-preview` + `#prof-edit-avatar` bei Auswahl setzen (Fallback-Regeln wie `getProfileAvatarUrl`); c) Rufname (`person_name`) fett OBEN, Rolle (`name`) klein darunter — wie `renderHermesProfilesList`; Zähler `#count-all/-active/-favorites` live (72/32/9); Status-LED liest `status` statt Capture-fremdes `runtime_status` | 72/32/9 Zeilen pro Filter, Avatarwechsel bewiesen, 0 Page-Errors |
| Showroom | KEIN Bug — Kategorien filtern intern (Window-Capture-Abfangung, kein Substate-Tausch nötig); „Alle"-Tab (Label heißt „Explorer") setzt korrekt zurück | Baum „Daily Briefings … 710 B" live |

## 2b. Chat-Modul-Vereinheitlichung (05.12., Nutzer-Entscheidung: Screenshot-1-Design)

- **`ui/src/views/ChatCore.tsx` (NEU, 400 Zeilen):** wiederverwendbares Chat-UI nach
  Nutzer-Screenshot — Kopf (40px-Avatar, Profil-Pulldown, NEU: Sessions-Pulldown mit
  „＋ Neue Session", ?-Hilfe, SOUL-Pills Standard/Pro/Full-SOUL, Quarantäne-Badge,
  Direkt/Mission-Switch), Chat-Blasen (User rechts accent, Agent links card),
  Leerzustand-Card, KONTEXT-Zone über der Eingabeleiste (Meter 6px, % , Tokens,
  „Kontext komprimieren" → onCompactContext — Logik aus MasterChatData übernommen,
  /api/chat/context-status + POST /api/chat/compact-session), Eingabeleiste
  (4 Icon-Buttons + Textarea + Senden), Fußzeile (Provider/Modell/Kosten/REASONING/
  Online). Rein präsentatisch; rein präsentatisch; Reihenfolge Enter sendet.
- **`ui/src/views/MasterChatCore.tsx` (NEU):** Wrapper für Operations→Master-Chat.
  Verdeckt die FROZEN Hülle (`#view-master-chat` inkl. rechten Sessions-Balken —
  der entfällt zugunsten des Pulldowns), portiert ChatCore in `#ops-view-chat`.
  Lädt Profile EINMALIG mit Modul-Cache (`/api/hermes/profiles` = ~1 MB, bis 25 s
  Antwort — NIEMALS in einen Poll-Tick!), Sessions 20-s-Tick, Kontext mit
  freundlichen Fehlertexten („Keine aktive Sitzung"). **onSend noch NICHT
  angebunden** (Chat-Engine-Endpunkt offen) — Verlauf/Senden = nächster Schritt.
- Verifiziert: Profil-Pulldown 72 Optionen („Default"), Sessions-Pulldown,
  Kontext-Zone, 0 Page-Errors; tsc+Build grün (`index-nequ0YW6.js`).
- **AUSSTEHEND:** gleiche Integration für Agenten-Chat (Kader-Chat-Tab),
  Support-Chat, Workflow-Chat; Senden/Verlauf-Endpunkt klären.

## 3. DIE REGELN (bitte nie wieder brechen)

1. **Ein Container, ein Eigner.** Bevor du irgendwo hineinschreibst: `grep -rn
   "container-id" ui/src --include=*.tsx`. Zwei Schreiber in einen Container =
   Portal-Kinder werden weggeräumt (removeChild-Errors, „00"-Badges). Betroffene
   Fälle waren: `boardroom-history-list` (DataLists vs. BoardroomData),
   `research-history-list` (DataLists vs. ResearchData).
2. **Badges, Textareas, Selects sind KEINE Portal-Ziele.** Portal hängt an
   („0"+"0" = „00"); Textareas zeigen Element-Portale nie an. Immer Fremd-
   Schreibzugriff: `el.textContent = …` / `el.value = …` / Optionen per
   `document.createElement("option")`. Sichere Zieltypen für Portale: normale
   div/tbody/grid-Container.
3. **`clearPlaceholder()` und Capture-Verdecken müssen eigene Portal-Kinder
   schonen.** Eigenes Portal markieren (`data-xyz-live`), Verdeckungsschleife
   nur unmarkierte Kinder verstecken lassen — sonst verdeckst du dein eigenes
   Portal, das ja schon mit dem Ladetext gerendert hat (passiert bei
   ops-workflow-templates-mount).
4. **Lazy-Mount-Polling**: Container erst nach Suspense-Auflösung da →
   250-ms-Poll, 8 s Timeouts. Nie Promise.all über ALLE Endpunkte eines Views
   (Handoff-1-Fallstrick 4) — zwei getrennte Wellen (siehe OperationsData).
5. **Nach JEDEM Build hart neu laden** (vite-Hash ändert sich; `curl -s
   http://localhost:8501/app | grep -o 'index-*.js'` zum Abgleich).

## 4. Verifikations-Workflow (Messungen, keine Augenprüfung)

```
cd ui && npx tsc -p tsconfig.json --noEmit && npm run build   # vor JEDEM Test
node scripts/parity/verify_new_items.mjs      # 7 Tests, alle PASS (Stand jetzt)
node scripts/parity/verify_live_tabs2.mjs batchA|batchB   # Marker vs. API-Ground-Truth
node scripts/parity/probe_decisive.mjs        # Refetch + Host-Beweis nach Tab-Klick
node scripts/parity/probe_showroom3.mjs       # Showroom-Kategorien
node scripts/parity/verify_policies2.mjs       # Policies-Queue + Badges
```
Login: `scripts/parity/session.json` (storageState, gültig — bei 401 erst Cookie
erneuern). **Achtung Messartefakte:** `innerText` versteckter Elemente ist leer —
bei „leer"-Verdacht `innerHTML` prüfen; Tab-Buttons per Text suchen kann danebengehen
(„Alle" heißt im Showroom „Explorer") — lieber per ID klicken.

## 5. Restarbeiten (offen, nach Priorität)

0. **CRM bleibt BEWUSST unfertig** (Nutzer-Entscheidung 05.12.2026): Es muss noch eine
   DB angebunden werden; das klassische CRM wurde durch ein anderes System abgelöst.
   CrmData zeigt inzwischen für ALLE Subtabs (Kunden/Lieferanten/Nachrichten/Kalender)
   ehrliche Leerezustände aus der echten API (plus echte Nachrichten-Pillen statt
   Capture-Fake „2229") — nicht weiter ausbauen, bis die DB-Entscheidung fällt.
1. ~~**Policies-Basisliste prüfen**~~ — GELÖST (05.12., Probe `probe_policies_basis.mjs`):
   `#approvals-policies-list` existiert im Basis-View gar nicht (nur im E-Mail-Substate,
   dort live bewiesen). Kein Bug.
1a. **CSS-Live-Studio** — GELÖST (05.12., Nutzer-Befund „nur die Hülle"): Der React-
   Nachbau deckte nur den Kern. `Sidebar.tsx` lädt jetzt on-demand die Original-Skripte
   (lucide → component_design_studio.js → css_live_studio.js) und öffnet über
   `window.toggleCssStudio()`; `archonStudioAutoInit()` wird manuell nachgeholt
   (DOMContentLoaded feuert bei Nachladen nicht). Alt+S-Doppel-Toggle abgefangen
   (Classic regelt selbst). React-Dialog bleibt als Fallback (Theme-Dropdown-Bug
   gefixt: API liefert Strings, keine Objekte). Verifiziert: `verify_css_studio.mjs`
   — 940×840 px, voller Inhalt, 0 Page-Errors.
1b. **Kanban-Refetch je Tab-Klick** — als harmlos akzeptiert (Dokumentation reicht).
1c. **Operations→Kalender & n8n** — GELÖST (05.12., `verify_ops_kal_n8n.mjs`/`probe_kal2.mjs`):
   OperationsData lädt `operations_calendar.js` on-demand (fetch+eval, siehe
   `ui/src/lib/classicScripts.ts`) und mountet über `renderEmbeddedOperationsCalendar()`
   in `#ops-view-calendar`; das FROZEN `data-cal-mounted="1"` im Capture-JSX wird
   entfernt (eigener Marker `data-cal-real`). n8n: Iframe-Src `/n8n-proxy/` wie im
   Original gesetzt, Loader-Overlay bei iframe load versteckt. Verifiziert: Toolbar
   „30.11. – 6.12.2026 (KW 49)" live, Iframe geladen, 0 Page-Errors.
   ⚠︎ LEHRE: Im React-Build feuern dynamisch injizierte `<script src>`-Elemente weder
   onload noch onerror (kein Request sichtbar, Element lebt im DOM, fetch() derselben
   URL geht) — Classic-Module deshalb IMMER über fetch+eval laden. Frozen-Attribute
   im Capture (z. B. data-cal-mounted) niemals als „schon erledigt"-Signal lesen.
1d. **Operations→Organisation (Org-Chart-Kacheln + Live-Streifen)** — GELÖST
   (05.12., `verify_org_chart.mjs` + Screenshots): Der Capture liefert nur das leere
   Punkteraster — die Kacheln rendert `operations_kanban.js` (`loadOrgHierarchyData`
   → `renderOpsOrgFlowchart`, exportiert). OperationsData lädt das Modul fetch+eval
   und ruft NUR `loadOrgHierarchyData()` (NIEMALS `loadOperationsData()` — das
   würde zusätzlich Kanban rendern → Duell). Marker `data-ops-org-loaded` pro Host.
   Verifiziert: 71 Kacheln (337 KB DOM), CEO/Leads/Spezialisten mit Avataren.
   ⚠︎ DAZU GELERNT: (a) `ops-org-live-strip` fehlte in der find()-ID-Liste → der
   sichtbare Streifen war FROZEN CAPTURE (der Substate-Capture enthielt den Streifen
   samt „werden geladen …"); (b) das 8-s-Find-/Load-Fenster muss ≥30 s sein, weil
   Org-Container erst nach Tab-Klick + Lazy-Chunk existieren; (c) Frozen-Kinder per
   Marker verdecken (`data-archon-ops-org-live`), Same Pattern wie Workflows-Mount.
3. **Master-Chat-Kontext**: `/api/chat/context-status` → `auth_unavailable`
   (Backend-Limitierung) — nur ehrliche Anzeige, keine Frontend-Lösung möglich.
4. **FinanceMahnwesen-Dynamic-Import** war einmal transient fehlgeschlagen
   (`Failed to fetch dynamically imported module …Mahnwesen…js`) — beobachten,
   vermutlich Race beim Build-Wechsel während laufender Seite.
5. **Pixelparität** der neuen Live-Inhalte (Org-Streifen, Usecase-Karten,
   Plugin-Karten, Boardroom-Liste) gegen die klassische UI prüfen — Funktionalität
   ist da, Feinschliff siehe `scripts/parity/`-Diff-Werkzeuge.
6. Breitentest: `verify_live_tabs2.mjs batchB` zuletzt vor dem Policies-Umbau —
   Guardian/Showroom/Profiles/Items/Policies/Boardroom nach aktuellem Build einmal
   wiederholen.

## 6. Dateien, die diese Session geändert/angelegt hat (alle uncommittet)

```
GEÄNDERT   ui/src/App.tsx                       DataLayer + key={domEpoch}
NEU        ui/src/lib/domEpoch.ts               Epoche-Beobachter
GEÄNDERT   ui/src/views/SubStateSwitch.tsx      Guards raus, Sub memoisiert
GEÄNDERT   ui/src/views/DataLists.tsx           Duelle raus, Mehrfach-Einträge, plugins arrayKey
GEÄNDERT   ui/src/views/BoardroomData.tsx       Textarea/Badge/Select-Fremdzugriff
GEÄNDERT   ui/src/views/OperationsData.tsx     Org + Workflows + Usecases
GEÄNDERT   ui/src/views/CrmData.tsx             ehrliche Badges, Capture-Zeilen weg
NEU        ui/src/views/PluginsData.tsx         Plugins-View live
GEÄNDERT   ui/src/views/ApprovalPoliciesData.tsx  Badge-Fremdzugriff
GEÄNDERT   10 Basis-Views + 6 Substates        Datenkomponenten-Mounts herausgelöst
NEU        scripts/parity/{probe_substate_core,verify_live_tabs2,probe_decisive,
           verify_new_items,probe_boardroom1-3,probe_verlauf,probe_tiefe,
           probe_wf_fetch,probe_showroom2,probe_showroom3,verify_policies2}.mjs
```

**Fremde uncommittete Änderungen** (site/, config/, docs/… — NICHT von dieser
Session) unberührt lassen; anfassen nur `ui/` + `scripts/parity/`.
