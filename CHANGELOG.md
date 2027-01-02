# Changelog

## [v0.7.5.1] — 2027-01-02

- **MCP abschaltbar:** Unter Einstellungen, „Modelle & Zugänge“, „Zugang für andere Programme“ schaltet ein Admin die MCP-Schnittstelle ab und wieder ein. `ARCHON_MCP_DISABLED=1` schaltet fest ab.
- **API-Keys mit Ablaufdatum:** Neue Schlüssel gelten in der Oberfläche standardmäßig 90 Tage. Bestehende Schlüssel laufen nicht ab.
- **MCP-Aufträge mit Ergebnis:** Agenten, deren Programm die Tasks-Erweiterung kennt, bekommen für Aufgaben, Workflow-Läufe und lange Antworten eine Auftragsnummer und holen damit Stand und Ergebnis ab. Textdateien aus dem Projektordner einer Aufgabe sind über zwei neue Lesewerkzeuge abrufbar. Mit `archon__run_program` lassen sich Claude Code, OpenCode und Codex beauftragen, gestartet wird nach der Freigabe.
- **Workflow-Zeitpläne:** „Nur wenn nichts läuft“ startet nicht mehr, solange ein Lauf auf eine Freigabe wartet. Gescheiterte geplante Starts werden gemeldet. Die Läufeliste lädt schneller.
- **Workflow-Freigaben:** Selbst angelegte Bausteine halten vor dem Start für eine Freigabe an. „Human Interaction“ heißt jetzt „Freigaben“. „Weitermachen“ an einem Zwischenstand setzt den Lauf fort.

## [v0.7.4.6] — 2027-01-02

- **Passwortmanager-Felder bereinigt:** Browser-Passwortmanager schlagen Zugangsdaten nur noch auf der Anmeldeseite vor; das Suchfeld in den Einstellungen bleibt leer.
- **Plugin-Bereichsfilter vervollständigt:** Der Bereichsfilter im Plugin-Katalog kennt nun auch `data`, `development`, `operations` und `governance`.
- **Docker-Server-Stack & Update gehärtet:** Server-Compose startet ohne `uvicorn --reload`, der Updater bevorzugt den laufenden Container vor gestoppten Instanzen, und der `KeyError levelprefix` im Zugriffsprotokoll ist behoben.
- **Kanban & Audit-Kette stabilisiert:** Kanban sortiert nur noch Zeilennummern statt kompletter Aufgabentexte, blockierte Aufgaben erhalten den Eskalationsvermerk nur einmal, und das Prüfprotokoll prüft nach Schlüsselrotation auch kurze Ketten korrekt.
- **Release-Automation:** Der Android-APK-Workflow hängt die signierte `archon-mobil.apk` und `.sha256` zuverlässig an jedes neue GitHub-Release an; neuer Windows-Desktop-Installer (`Archon-OS-v0.7.4.6-x64-setup.exe`).

## [v0.7.4.5] — 2027-01-01

- **Updates für die schlanken Bausteine:** Jeder zeigt seine Version, beim Öffnen fragt Archon die neueste ab. Aktualisiert wird am Baustein oder über „Updates“ für alle, immer nur auf Klick. Eine neue Version startet erst zur Probe, geht etwas schief, bleibt die alte. Der Weg zurück steht beim Baustein.
- **Clipen, llama.cpp, qsv, RTK und Sculta** baut dafür der Host-Updater im Docker-Image neu, freigegeben mit dem Passkey. Nach dem Einspielen muss `scripts/start_host_updater.ps1` einmal neu gestartet werden.
- **Strenger Datenschutz:** Archon fragt dann keine Versionen ab und lädt nichts.
- **Behoben:** Der Host-Updater brach lange Docker-Baue nach 10 Minuten ab. Große Bausteine wie Presidio passten beim Laden nicht in den kleinen Zwischenspeicher des Containers.
- **Neuer Baustein Antigravity (ausgeschaltet):** gibt Aufträge an die Antigravity CLI auf deinem Rechner, über den Host-Updater, jeweils mit Freigabe. Braucht `ARCHON_HOST_ANTIGRAVITY=1`.
- **8 weitere schlanke Bausteine (ausgeschaltet):** yt-dlp, OCRmyPDF, qpdf, sqlite-vec, restic, Pandoc, gitleaks und Presidio. OCRmyPDF braucht ein Image mit `ARCHON_WITH_SLIM_TOOLS=1`. sqlite-vec und restic schreiben nur in ihre eigene Suchdatenbank und Sicherung, restic kann nichts löschen.
- **19 schlanke ARCX-Bausteine (ausgeschaltet):** DuckDB, ripgrep, ast-grep, Typst, Trafilatura, MarkItDown, Lightpanda, Obscura, agent-browser, D2, libvips, OfficeCLI, whisper.cpp, Piper, llama.cpp, Sculta, Clipen, qsv und RTK. Zusammen mit dem Blood Browser sind es 20. Geladene Programme werden mit festen Prüfsummen installiert.
- **Größeres Image auf Wunsch:** Clipen, llama.cpp, qsv, RTK und Sculta stecken nur im Image, wenn es mit `ARCHON_WITH_SLIM_TOOLS=1` gebaut wird.
- **CEO und Default** dürfen diese Bausteine bei Bedarf selbst einschalten.
- **Update unter Linux:** `scripts/update_archon.sh` brach beim Start ab und hätte sonst nur neu gestartet. Jetzt baut es Oberfläche und Image neu, sichert vorher, behält die Datenträger bei und meldet erst Erfolg, wenn die neue Oberfläche ausgeliefert wird. `--check` prüft nur.
- **Behoben:** Das Kanban-Board fiel bei sehr großen Aufgaben zeitweise mit „database or disk is full“ aus. Sortiert werden jetzt nur die Zeilennummern, nicht die ganzen Texte.
- **Behoben:** Blockierte Aufgaben bekamen alle 30 Sekunden denselben Vermerk angehängt und wuchsen dadurch auf mehrere Megabyte. Er steht jetzt nur noch einmal da.
- **Behoben:** Mit einer Schlüsselrotation (`ARCHON_AUDIT_HMAC_EPOCH_FROM` größer als 0) meldete Archon fälschlich, der Schlüssel für das Prüfprotokoll fehle. Kurze Protokolle wie das für E-Mails, DSGVO und API-Schlüssel nahmen dabei keine neuen Einträge an.
- **Eigene Änderungen beim Update:** Passen lokale Änderungen nicht zum neuen Stand, bleiben sie im Git-Stash statt verworfen zu werden.
- **Master Chat zeigt den echten Absender:** Über jeder Antwort stehen Name und Bild des Agenten, der sie geschrieben hat, nicht mehr die des gerade gewählten. Wer oben einen Agenten wählt, landet in dessen letztem Gespräch oder in einem leeren Chat. Nach einem Seitenwechsel ist derselbe Chat mit demselben Agenten wieder offen.
- **Oberfläche neu aufgeräumt:** ruhigere Seiten in allen Bereichen, gleiche Bausteine, weniger Fachsprache. Funktionen bleiben erhalten; manche sind an einen neuen Ort gezogen.
- **Einstellungen:** eine eigene Seite mit neun Bereichen und Suche statt des Fensters.
- **Fenster und Handy:** Agenten-Gateway, Modellpreise, Prompt Studio und Einrichtung neu aufgebaut; am Handy lässt sich direkt auf der Startseite freigeben.
- **Behoben:** fehlende deutsche Texte in der Einrichtung, falscher Fortschrittsbalken am Handy, Versionsnummer in der Verfahrensdokumentation, gelegentlicher Fehler im KI-Verzeichnis.
- **Claude Code, OpenCode und Codex aus dem Chat beauftragen:** Der Agent legt den Auftrag an, gestartet wird erst nach deiner Freigabe unter „Für dich“. Kostengrenze und Arbeitskopie gelten wie im Workflow-Planer.
- **Änderungen übernehmen:** Unter Workflows › Läufe lassen sich die Änderungen dieser Programme ansehen und mit einem Klick in den echten Ordner übernehmen. Vorher legt Archon eine Sicherung an. Hat sich eine der Dateien seit dem Lauf geändert, wird nichts überschrieben.
- **Freigabe wie das Aufgabenfenster:** Aufträge an Claude Code, OpenCode und Codex zeigen vor dem Start Programm, Ordner und den ganzen Auftrag. Kostenlimit, Zeitlimit, Modell und Auftrag lassen sich bei Aufträgen aus dem Chat noch ändern.
- **Behoben, Aufträge an Programme:** Dateien, die Archon nicht lesen darf, brechen den Start nicht mehr ab, sondern stehen im Ergebnis. Ein fehlender Zielordner wird nach der Freigabe angelegt. Große Ordner brauchen nur noch halb so viel Zwischenspeicher. Schlägt ein Lauf fehl, steht die Karte nicht mehr unter „Fertig“, sondern zeigt den Grund.
- **Behoben, Human Interaction:** Ergebnisse, die ein Agent an einen anderen übergibt, erscheinen nicht mehr als Frage an dich. Echte Rückfragen zeigen ihren Text, und die Uhrzeiten entsprechen der Ortszeit.
- **Autonomie & Freigaben** zeigt bei Aufgaben den Auftrag lesbar statt nur in den Rohdaten.
- **Behoben, Chat:** Nach „Nichts gestartet“ hat der Agent jetzt die Anweisung, auf Wunsch denselben Auftrag zu wiederholen statt einen anderen zu delegieren.
- **Behoben, Workflows:** Neue Läufe erscheinen unter „Läufe“ ohne Neuladen.

## [v0.7.4.4] — 2026-12-30

- **API-Schema-Härtung (PassthroughBody 31 → 0):** Alle 31 verbliebenen `PassthroughBody`-Router-Handler wurden auf typisierte Pydantic-Schemas mit Längen- und Typgrenzen umgestellt (inkl. `passkey_proof_token`, `actor_proof` und `content_hash` in `decisions.py`) und mit 51 neuen Happy-Path- und 422-Negativtests abgesichert.
- **Typsicherheit & Codequalität (MyPy 0 Fehler):** Alle 23 gelisteten sowie 21 vorbestehenden MyPy-Fehler im 760-Dateien-Scope wurden sauber behoben (`allowlists.mypy_errors` auf `{}` abgesenkt), doppelte Importe/Definitionen (`F811`/`E702`) bereinigt und `type: ignore`-Marker von 347 auf 339 reduziert.
- **Router-Testabdeckung:** 92 neue isolierte RBAC- und Endpunkt-Tests für die 4 bisher ungetesteten Router `operations_dag_spec`, `operations_emails`, `operations_pbd` und `watchdog_radars`.
- **Task-Detail-Drawer (Legacy-Parität):** Archiv-Banner mit Vollkopie nach To-Do, Entscheidungs-Panel mit Bericht-Reader, Obsidian-Projektbrücke (Dateiliste & Hauptdokument), 4-Augen-Qualitäts-Gate inkl. gehärtetem Passkey-Override, Human-Feedback-Status, Chat-Ergebnis-Fallback, Governance-Felder und „Zurück zum Parent-Task“-Navigation inkl. Backend-Lookup für Subtask-Beziehungen (`operations_kanban_meta.py`).

## [v0.7.4.3] — 2026-12-29

- **Grunddesign fest eingebaut:** Der Studio-Look steckt direkt in den Bausteinen und Seiten der Oberfläche statt in einer Überlagerung. `tests/test_grunddesign_fest.py` schlägt an, wenn er verändert wird.
- **UI-Pakete 1–4 aus v0.7.4.2 zurückgenommen:** Sie hatten das Grunddesign geleert und Menü, Reiter und Dashboard umgebaut. Der Studio-Look vom 28.12. gilt wieder. Seitenleiste mit Untertiteln, Reiter-Kacheln, Seitenkopf und Dashboard sind wie in `v0.7.4.1`, die Schnellsuche (`Strg+K`) entfällt.
- **Anzeigefehler behoben:** Der Watchdog passt auch auf schmalere Bildschirme und lässt sich links wieder einklappen, Hinweisfelder und Überschriften werden nicht mehr abgeschnitten, und die Knöpfe „Neue Aufgabe“, „VoiceOver-Studio“, „Zurücksetzen“ und die Dashboard-Einstellungen sind wieder sichtbar.
- **Token-Aktivität:** Feste Stufen von 10 Minuten bis Jahre statt eines Reglers, dazu Balken mit Skala, Kennzahlen und genauen Werten. Die gewählte Stufe springt nicht mehr von selbst zurück.
- **Kleine Anzeigefehler:** Seitentitel heißen wie im Menü und werden nicht mehr abgeschnitten. Überschriften, Knöpfe und Formularfelder überlappen sich auf schmaleren Bildschirmen nicht mehr, das Research Lab nutzt die volle Breite, und lange Dateinamen in der Zentralbibliothek werden gekürzt.
- **Datensicherung:** Nach jeder Tagessicherung läuft der Wiederherstellungstest von selbst; weitere Betriebsdateien sind in der Sicherung, die Zugangsdatei kommt nur verschlüsselt auf das NAS.
- **Neuer Baustein Blood Browser (ausgeschaltet):** liest öffentliche Webseiten auf dem eigenen Rechner und liefert Text, Links, Bildschirmfoto oder PDF.
- **Avatare bleiben, wie sie gewählt wurden:** Der Profil-Abgleich überschreibt sie nicht mehr mit dem Projektstand. Verstellte, unpassende und doppelt vergebene Bilder sind korrigiert.
- **Dialog „Neue Aufgabe“:** neu gestaltet; Budget, Freigabe, „Wartet auf“, „Wiederholen“, Denkaufwand und Anhänge wirken jetzt beim Ausführen.
- **Sicherungstest:** prüft auch die laufenden Kopien ohne falschen Alarm und nennt Ungeprüftes offen.
- **Plugin-Studio speichert wieder:** Einschalten, Speichern, Schlüssel speichern und Testlauf scheiterten mit „Input should be a valid dictionary“. Derselbe Fehler ist in Scrum, Marktradar und den Workflow-Ergebnissen behoben.
- **Schlüssel im Plugin-Studio lassen sich speichern:** Archon legt sie in einer eigenen geschützten Datei ab. Vorher scheiterte das mit der irreführenden Meldung „Auth unavailable“. Fehler einer Seite werden nicht mehr als Anmeldefehler gemeldet. Die Tagessicherung nimmt die Datei verschlüsselt mit.
- **Neue Studio-Regeln fest eingebaut:** fette Titel in Agenten-Kader und Showroom, Rahmen um die Projektkarten, SYNC im AI-Boardroom auf Höhe der Reiter, gleichmäßige Abstände in den Systemeinstellungen.
- **Organigramm:** Beziehungen lassen sich ziehen und Vorgesetzte bearbeiten; Kreisbeziehungen werden abgelehnt.
- **Korrekturen:** Bearbeiteter Mahntext wird übernommen, Bausteine der Berichtsvorlagen lassen sich umsortieren, wirkungslose Schaltflächen sind angeschlossen, „Neue Aufgabe“ und die Systemübersicht rufen die richtigen API-Adressen auf.

## [v0.7.4.2] — 2026-12-29

Frühe Version vor `1.0`. Überblick über die 32 neuen Commits seit `v0.7.4.1`:

- **Mobile PWA (`/app/mobil`):** Eigene mobile Oberfläche mit den Bereichen *Jetzt*, *Freigabe*, *Video-Abnahme*, *Läuft* und *Senden* (8-MB-Chunked-Upload bis 300 MB, Share Target, Materialschutz und Diktat), **Jarvis**-Sprachassistent über OpenRouter (STT/LLM/TTS mit 0,50-€-Tagesbudget), **Web Push** via `pywebpush`/VAPID mit sparsamen Payloads und Geräteliste sowie abgeglichener Freigabe-Anzeige zwischen *Jetzt* und Jarvis.
- **Native Android-APK (`android-app/`):** Unsignierte **Debug-APK** für den eigenen, selbst gehosteten Betrieb (`app-debug.apk`, kein Store-Build), inkl. Hintergrundabruf wartender Freigaben, WindowInsets-Fix für Android 15–17 und optionalem, standardmäßig ausgeschaltetem `NotificationListenerService` (Variante B, Opt-in). Anleitung: [ANDROID_APK_GUIDE.md](docs/system/ANDROID_APK_GUIDE.md).
- **Multi-Origin-Passkeys, Schutzstufen & Tailscale-Zugang:** `ARCHON_PASSKEY_ORIGINS` für parallelen Betrieb auf `http://localhost:8501` und privater HTTPS-Adresse (z. B. Tailscale Serve ohne Funnel), SHA-256-Content-Hash-Bindung an den angezeigten Freigabe-Inhalt, **4 wirksame Passkey-Schutzstufen** (`off` / `guard` / `strict` / `paranoid`, Standard `guard`), Reparatur von Passkey-Testen/-Ausschalten/-Anlegen, Preiszuschlag-Regel mit vier Vorlagen für kleine Betriebe, **1-€-Standard-Kostengrenze** je Lauf für Workflow-Vorlagen ohne eigene Grenze sowie Tailscale-Karte in Setup-Wizard und Einstellungen. Anleitung: [MOBILE_ZUGANG_GUIDE.md](docs/system/MOBILE_ZUGANG_GUIDE.md) und [PASSKEY_HITL_GUIDE.md](docs/system/PASSKEY_HITL_GUIDE.md).
- **15 neue ARCX-Bausteine (55 lokal / 52 in ARCHON-NEXUS):** `fish-audio`, `browser-use`, `hyperframes`, `docling`, `x-search`, `website-search`, `short-video`, `unlimited-ocr`, `ace-step`, `elevenlabs`, `fal`, `figma`, `google-media`, `pexels` und `runway` (plus Anpassungen für VoiceStudio/Mitschrift mit Sprechern und Tests ohne `ffmpeg`).
- **UI-Überarbeitung (Pakete 1–4, in `v0.7.4.3` zurückgenommen):** Bereinigte CSS-Studio-Regeln im zentralen Grunddesign, vereinheitlichte Typografie/Radien/flache Flächen/Fenster/Fokusrahmen, ruhige 1-Zeilen-Navigation (*Arbeit*, *Wissen*, *Wirtschaft*, *System*, inkl. *Übersicht*, *Chat*, *Workflows*), Unterstrich-Reiter, neue Dashboard-Hierarchie, ruhige EmptyStates und globale `Strg+K`-Schnellsuche.
- **Weitere Korrekturen:** Morgen-Briefing meldet nur gemessene Werte oder „nicht bekannt“; Einstellungsseite sperrt sich nicht mehr über die Anfrage-Bremse aus; Rollenbilder wiederhergestellt (Revert); gemeinsame Datenbank-Wartezeit in `voice_gateway`; Prüfwert-Abgleich in „Für dich“; Importzyklus zwischen `web_push` und `notification_hub` aufgelöst; `llms.txt`, `Cargo.lock` und `agent_profiles.json` (73 Profile) synchronisiert.
- **Ehrlicher Status:** Der Windows-Installer und die Android-Debug-APK sind derzeit **unsigniert** (SmartScreen- bzw. Sideload-Hinweis beachten). Der ERP-Bereich (`erp_alpha`) ist ab Werk aus, und alle Zero-Egress-Flags stehen in der getrackten `settings.json` ab Werk auf `false`.

## [v0.7.4.1] — 2026-12-28

- **Native Windows-Desktop-App (Einzelplatz ohne Docker, `Archon-OS-v0.7.4.1-x64-setup.exe`):** Tauri-2-Fenster mit eingebettetem Python 3.13, eigenem isolierten Datenordner (`ARCHON_SOLO_MODE=1`), festem Port, Übernahme des Studio-Aussehens und Archon-Logo im Start-Screen. Direkt als Download am [GitHub-Release v0.7.4.1](https://github.com/michaelbeatman/ARCHON-OS/releases/tag/v0.7.4.1).
- **Einrichtungsassistent (M127) für Desktop-Begleitdienste:** Bei frischem Einzelplatz-Datenordner öffnet der Setup-Wizard automatisch. In Schritt 2 erkennt er lokal installierte/laufende Dienste (**Ollama** MIT, **Hermes Agent** Apache-2.0, optional **OmniRoute** MIT) und bietet 1-Klick-Nachladen über offizielle Paketmanager (`winget`/`uv`/`npm`) inkl. Lizenz-Nachweis in `THIRD_PARTY_LICENSES.md`.
- **Einzelplatz-Zeitplaner statt n8n (`backend/workflow_scheduler.py`):** Vier feste System-Zeitpläne laufen im Einzelplatz direkt ohne n8n (Morgen-Briefing Mo–Fr 07:30, DB-Sicherung So 23:00, stündlicher RSS-/Inbox-Scan, tägliche Themenvorschläge 08:00).
- **Multi-Plattform-Build-Workflow (`.github/workflows/desktop-build.yml`):** Manueller `workflow_dispatch`-Lauf für Windows, Linux und macOS (Apple Silicon), gepinnte Action-Hashes, reine Artefakt-Erzeugung ohne automatische Veröffentlichung.
- **Studio-Look als Grunddesign:** Das abgestimmte Design (`config/grunddesign.css`) kommt direkt als Grunddesign mit.
- **Alle 40 ARCX-Bausteine geprüft, Attrappen repariert oder abgeschaltet:** Jeder Baustein zeigt jetzt im Plugin-Studio, wie weit er geprüft ist und was er braucht.
  - KinoCut schneidet wirklich Videos (bisher entstanden nur Textskripte). n8n, Graphify, Scrapling, MQTT, A2A und die Zentralbibliothek laufen, FFmpeg beherrscht Tempo und Schriftzug, die Sprachausgabe liefert echtes WAV.
  - **Bausteine für Programme auf dem eigenen Rechner:** ComfyUI, YuE2-Musik, Spracherkennung und Meeting-Mitschrift (Whisper), OmniVoice und Texterkennung (LiteParse) sprechen jetzt die echten Schnittstellen dieser Programme an. ComfyUI nimmt auch eigene Abläufe („Export (API)“). Die Programme müssen laufen, die Adresse steht in den Einstellungen des Bausteins.
  - TimesFM, Paper Orchestra und Remotion haben keine funktionierende Gegenstelle und lassen sich nicht mehr einschalten. Der Grund steht am Baustein.
  - Behoben: Fehlgeschlagene Schritte von FFmpeg, KinoCut, Sprachausgabe, Suno, Bild und Kalender galten im Workflow als erledigt, und Folgeschritte konnten ihre Dateien nicht öffnen. Fehlt ein Programm oder Schlüssel, ist der Schritt jetzt fehlgeschlagen.
  - Behoben: Die Datei-Sperre blockierte Bild, KinoCut, Sprachausgabe, Kalender mit Datei und n8n im Workflow ohne Grund.
  - Ein Test meldet künftig Bausteine, hinter denen kein Code steckt oder deren Einstellungen nichts bewirken.
  - **Beim Update beachten:** Zwei n8n-Abläufe hatten einen ungültigen Antwortmodus. `n8n_zugang_einrichten.py` ersetzt den Empfänger dabei gleich mit. Suno, MQTT und A2A brauchen jetzt immer eine Freigabe.
  - **n8n-Abläufe dürfen die Variablen des n8n-Containers lesen** (`N8N_BLOCK_ENV_ACCESS_IN_NODE=false`), sonst können die Empfänger Archons Unterschrift nicht prüfen. Deshalb nur eigene Abläufe einspielen.
- **Eigener Zugang für n8n:** Morgen-Briefing, Wochensicherung und stündliche Suche wurden mit `403` abgelehnt. Der neue Schlüssel öffnet nur die Aufrufe der mitgelieferten Workflows. Nach dem Update einmal `python scripts/n8n_zugang_einrichten.py` ausführen.
- **Budget je Projekt:** Tages- und Monatslimit je Projekt. Alle bezahlten Aufrufe werden gebucht und stoppen am Limit.
- **DATEV & E-Rechnung und LinkedIn-Beitrag arbeiten jetzt wirklich:** Der erste erstellt DATEV-Buchungsstapel (SKR03), ZUGFeRD und XRechnung als Datei aus der eigenen Buchhaltung. Der zweite veröffentlicht Textbeiträge im eigenen LinkedIn-Profil, immer erst nach Freigabe.
  - **Beim Update beachten:** LinkedIn braucht jetzt ein Zugriffstoken beim Baustein. Anhänge lehnt er mit einer klaren Meldung ab.
- **Probelauf sagt die Wahrheit:** Bausteine mit fester Web-Adresse melden im Probelauf jetzt, dass nichts gesendet und das Ziel nicht geprüft wurde.
- **Neue Bausteine für Shopify, weclapp und JTL-Wawi:** Sie lesen Kunden, Aufträge, Artikel und Bestände und legen Entwürfe, Angebote oder Kunden an, je nach Programm. Schreiben nur mit Freigabe. Ab Werk ausgeschaltet und bisher nur mit nachgestellten Antworten geprüft.
- **Lexware Office, sevDesk und Odoo arbeiten jetzt wirklich:** Die Bausteine meldeten bisher „ok“, ohne etwas zu senden. Sie lesen Kontakte, Belege und Bestände und legen Entwürfe an. Lesen läuft frei, Schreiben nur mit Freigabe. Odoo ist mit einem echten Odoo 19 geprüft, Lexware Office und sevDesk mit nachgestellten Antworten.
  - **Beim Update beachten:** Die Adresse von Odoo steht jetzt bei den Zugangsdaten (`ODOO_URL`), nicht mehr im Manifest.
- **Codex als Baustein im Workflow-Planer:** läuft mit deinem ChatGPT-Abo oder OpenAI-Schlüssel, sonst wie Claude Code. Ab Werk nicht im Image, einschalten mit `ARCHON_WITH_CODEX=1` ([Einrichtung](plugins/arcx/codex/README.md)).
- **Higgsfield als Baustein, ab Werk aus:** erzeugt Videos mit Kling 4.5, fragt vorher den Preis ab und hält die Kostengrenze ein ([Einrichtung](plugins/arcx/higgsfield/README.md)).
  - Behoben: ARCX-Bausteine zeigten im Workflow statt ihrer Fehlermeldung nur `EMPTY_TOOL_RESULT`, Folgeschritte konnten ihre Dateipfade nicht lesen, und ohne eigene Zeitangabe brach jeder Baustein nach 180 Sekunden ab.
- **Zwei neue ARCX-Bausteine ohne Kosten, ab Werk aus:** der [Feed-Leser](plugins/arcx/feed-reader/README.md) für Reddit, YouTube-Kanäle und RSS und der [API-Finder](plugins/arcx/api-finder/README.md) als Schritt vor einer Browser-Automation.
- **Claude Code als Baustein im Workflow-Planer:** läuft mit deiner eigenen Anmeldung, sonst wie OpenCode. Ab Werk nicht im Image, einschalten mit `ARCHON_WITH_CLAUDE_CODE=1` ([Einrichtung](plugins/arcx/claude-code/README.md)).
- **OpenCode als Baustein im Workflow-Planer:** bearbeitet die Kopie eines Ordners und liefert einen Patch. Archon hält vor dem Start zur Freigabe an, reserviert das Budget und beendet das Programm an der Kostengrenze ([Technik](docs/system/ARCX_EXTENSION_STANDARD_SPEC.md)).
  - **Beim Update beachten:** Alle `cli`-Bausteine sehen Archons Umgebungsvariablen nicht mehr. Braucht ein Baustein einen Schlüssel, muss er im Manifest unter `credentials` stehen. Bausteine mit `require_hitl` halten im Workflow jetzt immer zur Freigabe an.
  - Behoben: Der Workflow-Planer verlor beim Speichern die Eingaben, das Modell und die Wiederholungen eines Bausteins. Gesperrte Bausteine galten als erledigt.

## [v0.7.4] — 2026-12-28 (MCP-Steuerung, YouTube-Radar, neue Optik & Härtung)

- **MCP-Server ausgebaut:** spricht MCP `2026-07-28` und ältere Fassungen, 17 neue Werkzeuge zum Steuern (Aufgaben, Agenten, Läufe, Themen). Freigaben laufen über die vorhandene Engine ([Anleitung](docs/system/ARCHON_MCP_SERVER_GUIDE.md)).
  - **Beim Update beachten:** `scripts/archon_mcp_server.py --stdio` und `--call` brauchen jetzt `ARCHON_MCP_API_KEY` und ein laufendes Archon. Vorher liefen sie ohne Rechteprüfung. `/mcp` nimmt nur noch lokale Hostnamen an, weitere über `ARCHON_MCP_ALLOWED_HOSTS`.
  - Über MCP angelegte Aufgaben landen jetzt im Board. Vorher schrieb der Server in eine andere Datenbank.
- **YouTube-Radar mit echter API:** Trends in 14 Themen, bei wenigen Treffern sucht es mit deutschen Suchwörtern nach. Alle Radar-Seiten lassen sich sortieren, YouTube lässt sich abschalten. Dafür braucht es einen eigenen YouTube-API-Schlüssel.
- **Oberfläche:**
  - Ruhigere Gestaltung in Grautönen mit Linien-Icons, die dunkle Ansicht ist durchgehend lesbar. Der Agentenkader hat eine gemeinsame Leiste unten.
  - Jede Ansicht öffnet sich auch in einem neuen Tab oder Fenster. Der gewählte Reiter in Operations und Autonomie bleibt nach dem Neuladen offen.
  - Das CSS-Live-Studio blendet nur noch das gewählte Element aus und verändert sich nicht mehr selbst. Token-Diagramme zeigen auch Wochen, Monate und Jahre.
- **Sicherheit:**
  - **Beim Update beachten:** Rechte-Freigaben, Paket-Installationen und Systemanträge brauchen jetzt immer einen Passkey. Die API-Beschreibung unter `/docs` gibt es nur noch mit Anmeldung.
  - Die Hardware-Freigabe prüft die Signatur wirklich. Hermes-Chat und Bibliothekssuche beachten den strengen Datenschutz.
  - Serverbetrieb mit HTTPS und Passkeys auf der eigenen Domain, `/metrics` ist von außen geschlossen.
- **Profile und Betrieb:**
  - Der CEO und Stufe 1 aktivieren und deaktivieren Profile selbst. Daten inaktiver Profile sind gesperrt.
  - Der Bereich „Wirtschaft & ERP“ ruht ab Werk, ein Schalter blendet ihn wieder ein.
  - Lokale Sicherung einmal täglich, Lebenszeichen und Alarme lassen sich einstellen.
  - Veröffentlichen aus Archon heraus nur mit Vorschau und bewusster Auswahl.
- **Repository:** `config/org_hierarchy.json`, `config/permission_gates.json` und `config/usecase_catalog_state.json` liegen nur noch als `.example.json` im Repo. Archon legt fehlende Dateien beim Start daraus an.
  - **Beim Update beachten:** Wer von v0.7.3 oder älter aktualisiert, kopiert vorher diese drei Dateien sowie `config/ceo_inbox.json`, `config/kanban_meta.json` und `config/projects_meta.json` und legt sie danach zurück. Das Update entfernt sie sonst aus dem Ordner.
- **Behobene Fehler:**
  - Der Systemstatus zählt das Hermes-Dashboard nur mit, wenn es eingerichtet ist. `/readyz` meldet ein fehlendes lokales Modell nur noch mit eingeschaltetem Datenschutz-Modus als Fehler.
  - Abgelaufene Datensicherungen lassen keine Reste mehr liegen, und Aufräumschritte beim Beenden laufen wieder.

## [v0.7.3] — 2026-12-22 (Human Interaction, Kurzvideo-Vorlage, Websuche mit Quellen & Tagesbudget für alle Agenten)

- **Human Interaction (Operations → erster Tab, Kachel auf dem Dashboard):**
  - Sammelt jede Aufgabe, die gerade auf den Menschen wartet, mit genau einem Eintrag je Aufgabe und klarer Tätigkeit (entscheiden, freigeben, aufnehmen, Clips, abnehmen). Die Dashboard-Kachel zeigt die Anzahl und bis zu drei Aufgaben mit direktem Einstieg (`backend/for_you.py`, `GET /api/needs-me/for-you`).
  - Workflow-Haltepunkte sind lesbar: Skript, Quellen und Ergebnisse der Vorstufen stehen direkt an der Freigabe, Tabellen werden als Tabellen dargestellt.
- **Workflow-Vorlage „Kurzvideo-Pilot (9:16)“ mit vier Haltepunkten:**
  - Plan freigeben, Recherche, Skript mit drei Einstiegen, Stimme und Clips je Szene, Titel/Beschreibung/Hashtags, Endabnahme. Die Sprechtexte werden je Szene im Browser aufgenommen, die Clips (`mp4`, `mov`, `webm`, bis 300 MB) je Szene abgelegt.
  - **Noch nicht enthalten:** automatischer Videoschnitt und Upload zu YouTube.
- **Recherche in Workflows:**
  - Neue Suchwege: Websuche über OpenRouter, DuckDuckGo (`ddgs`), Wikipedia mit schrittweise gekürzten Suchbegriffen und YouTube-Titel als Anregung für Einstiege (nie als Tatsachenquelle). Ausfälle erscheinen als lesbare Warnung; ohne Treffer endet der Schritt mit `no_evidence`, statt etwas zu erfinden.
- **Tagesbudget für alle Agenten:**
  - Der Betrag im Token Guard gilt jetzt gemeinsam für Chat, Workflows und Websuche und wird am eigenen Buchungsbeleg gemessen (`backend/daily_budget.py`). Kostenstopps nennen den Grund in Klartext.
  - **Beim Update beachten:** `docker-compose.yml` setzt den Notschalter `ARCHON_BUDGET_OVERRIDE` nicht mehr dauerhaft auf `true`. Das Tagesbudget greift damit wirklich; ohne eigene Einstellung liegt es bei 2,00 USD pro Tag.
- **Behobene Fehler:**
  - Profil-Aktivierungen und Modellwechsel bleiben im Read-Only-Container erhalten; Aufträge an inaktive Profile melden `INACTIVE_TARGET`.
  - Workflow-Schritte erhalten ihr Budget beim Start, Token werden nicht mehr doppelt gezählt, und wartende Workflow-Karten werden nicht mehr vom Supervisor verändert.

## [v0.7.2.2] — 2026-12-21 (Hybrid Library RAG, CEO Cadre Governance HITL, Global 1-Click Approval Overlay & UI Polish)

- **Zentralbibliothek Hybrid-RAG (FTS5 BM25 + OpenRouter Vektor-Reranking):**
  - Live-Anbindung der Obsidian-Zentralbibliothek (`02_Wissensbibliothek`) in alle Profil-Chats (`plugins/arcx/ceo-cadre-governance/library_rag.py`) mit zweistufigem **SQLite FTS5 BM25 + OpenRouter `openai/text-embedding-3-small` Kosinus-Reranking** inkl. exakter Quellen-/Pfadangaben.
  - Schnelles Batch-Vektorisierungsskript `scripts/index_library_vectors.py` (parallele Batches, wiederaufsetzbar) sowie Docker-Host- und `online: true`-Fix in `backend/rag_bridge.py` und `ARCHON_OBSIDIAN_DIR`-Mount-Parität in `docker-compose.yml`.
- **HITL-geschützte CEO Cadre & Model Governance (`ceo-cadre-governance`):**
  - Neue ARCX-v1.1-Extension `plugins/arcx/ceo-cadre-governance/`: Der CEO-Agent (`executive_decision_architect`) kann Profil-Aktivierungen und Modell-Zuweisungen über `cadre_proposal`-Blöcke zur 1-Klick-Freigabe (`cadre_model_change`) vorschlagen — atomare Übernahme & GoBD-Audit erst nach menschlicher Freigabe; automatischer Personalakten-Fallback im Chat.
- **Vereinheitlichte Freigaben & Globales 1-Klick-Freigabe-Overlay:**
  - `approval_unifier.py` + `operations_approvals.py`: Permission-Gates (`gate-*`) und Decision-Tasks (`cadre_model_change`, `mission_freigabe`, `workflow_hitl_gate`) erscheinen jetzt direkt in `/api/operations/approvals/requests` und unter *Autonomie & Freigaben*.
  - `GlobalApprovalOverlay.tsx`: Schwebendes Freigabe-Overlay oben rechts über **allen** Ansichten mit direktem **✓ Freigeben**, **✗ Ablehnen** und **Alle öffnen** (kein Telegram-Zwang).
- **UI- & CSS-Live-Studio-Feinschliff:**
  - `MarkdownView.tsx`, `ChatMessageBubble.tsx` & `CssLiveStudio.tsx`: Lesbarer 13,5-px-Chat-Default, saubere `font-size`/`color`-Vererbung in Markdown-Absätzen, semantische `.os-chat-bubble-user` / `.os-chat-bubble-assistant`-Klassen und `os-*`-Selektor-Priorisierung im CSS-Live-Studio.
  - `ProfileSkillsTab.tsx` & `AgentProfilesView.tsx`: Kein Überlaufen der Skill-Liste über den Tools-Bereich mehr, vergrößerter Tools-Bereich und schwebende Status-/Gate-Toasts unten rechts ohne Layout-Verschiebung.

## [v0.7.2.1] — 2026-12-21 (First-Run Onboarding, Direct-Chat & Read-Only Container Stability Hotfix)

- **Setup-Wizard — EU AI Act Art. 4 Bediener-Registrierung in Schritt 1:**
  - `SetupWizardDialog.tsx` erfasst beim Erststart direkt den verantwortlichen Bediener inkl. Art.-4-Kompetenzbestätigung und legt den Eintrag über `POST /api/v1/governance/ai-act/literacy-register` an. Damit sind `HIGH_RISK`-Agenten (z. B. CEO, Finanzen, Recht, HR) ab dem ersten Chat legal und ohne versteckte Blocker nutzbar.
- **Direct-Chat & Stream-Fehlertransparenz:**
  - `backend/agent_router.py`: Übergibt bei Direkt-Chats ohne Kanban-Ticket wieder die echte `task_id` (`""` → `None`) an `budget_bank.reserve`, statt eine synthetische ID (`agent-router:<id>`) mit `TASK_BUDGET_NOT_REGISTERED` zu blockieren.
  - `useProfileChat.ts` & `useMasterChat.ts`: Echte Provider-/Compliance-Fehlermeldungen aus dem SSE-Stream werden nicht mehr vom Fallback *„Der Stream endete ohne Antwort und ohne done-Frame.“* überschrieben.
  - `local_security_guard.py` & `backend/dual_llm_sanitizer.py`: Deaktiviert Reasoning-Tokens (`reasoning.enabled=false`), erhöht `max_tokens` auf `1024`, ergänzt eine frische `scan_id`-Nonce gegen veraltete OmniRoute-502-Cache-Treffer und schreibt Quarantäne-Dateien nach `data/quarantine/` (schreibbar im Read-Only-Container).
- **Read-Only Docker-Container & Provider-Fixes:**
  - Zero-Egress-Toggle speichert jetzt sauber in `/app/data/privacy_routing.json` und zeigt aktiven Strict-Modus klar in der Footer-LED; OpenRouter-Zentral-Key, Live-Preiskatalog (`484+` Modelle), Verbindungstest (`openrouter`/`openai`/`groq`/`nvidia`/`omniroute`), Profil-Avatar-Speicherung und SOUL-Modus-Wechsel (`Standard`/`Pro`/`Full`) vollständig im gehärteten `read_only: true`-Container verifiziert.
  - Persistentes 3-Spuren-VoiceOver-Studio (`backend/voiceover_studio.py`, `VoiceOverStudioModal.tsx`), globale Entwurfs-Persistenz-Option und CSS-Live-Studio LVHA-Button-Zustände.

## [v0.7.2] — 2026-12-21 (`ARCX v1.1`, `ARCHON-NEXUS` Fair-Use Registry, Opt-In UI-Surfaces, Watchdog 2.0 & SSOT Hardening)

- **`ARCX v1.1` (Archon Extension Standard) & `ARCHON-NEXUS` Fair-Use Registry:**
  - Offizielle Umbenennung auf **`ARCX v1.1`** (`arcx.json`, 100 % abwärtskompatibel zu `aex.json` und `/api/aex/*`) mit 9 produktiven Zero-Bloat-Adaptern (`cli`, `http`, `mcp`, `python_module`, `wasm`, `core_hook`, `a2a`, `mqtt`, `ros2`) und 31 validierten Starter-Extensions inkl. 4 DACH-/KMU-ERP-Konnektoren (`erp-odoo`, `erp-lexoffice`, `erp-sevdesk`, `erp-datev-zugferd`).
  - Eigenständiges, kostenloses Fair-Use-Registry-Paket **`ARCHON-NEXUS`** (`archon-nexus/registry.json`, `CONTRIBUTING.md`, MIT-Lizenz, `.github/workflows/validate-registry.yml`) mit 27 öffentlichen Extensions, kanonischen SHA-256-Prüfsummen (fail-closed Tamper-Erkennung), `community_adapter: true` / `official_vendor: false`-Kennzeichnung und 1-Klick-Katalog-Tab im UI (*Plugins → ARCHON-NEXUS / Neu*, Offline-Default für Zero-Egress + optionaler GitHub Live-Sync).
- **Opt-In `ui_surface` (Modulares Archon-Menü & Gesandboxte Ansichten):**
  - Neues `expose_as`-Ziel `ui_surface` + Endpoint `GET /api/arcx/surfaces`: Große Erweiterungen können optional eigene Menüpunkte (`slot: "sidebar"`) oder Operations-Tabs (`slot: "operations_tab"`) bereitstellen.
  - Strenges Opt-In bei der Installation (Checkbox im ARCHON-NEXUS-Katalog) sowie jederzeit steuerbar im Plugin-Studio (`Menüpunkt & Ansicht` mit Live-Update ohne Reload).
  - Externe Ansichten laufen isoliert in `ExtensionSurfaceView.tsx` (`iframe_sandbox`, Zero-Egress-Guard bei `network: "none"`). `n8n-webhook` steuert den Operations-Tab **n8n-Automation** dynamisch, `core-obsidian-vault` bindet die **Zentralbibliothek** als Core-Surface ein, und `comfyui` liefert die erste Opt-In-Sandbox-Surface.
- **Watchdog 2.0 — YouTube-Trend-Radar & M143 Read-Only Market Radar:**
  - Integrierter YouTube-Trend-Radar (`backend/youtube_radar.py`, `YouTubeRadarTab.tsx`) und M143 Read-Only Market Radar (`backend/market_radar.py`, `MarketRadarTab.tsx`: Yahoo Finance & CoinGecko, SMA-20/50, RSI-14, 1-Klick-Übergabe ans AI-Boardroom).
- **UI- & CI-Stabilität:**
  - `PluginsView.tsx`: Vollhöhen-3-Spalten-Layout (`lg:grid-rows-[minmax(0,1fr)]`) und Browser-Autofill-Schutz gegen fälschliches „admin“-Eintragen im Suchfilter nach F5; einheitliche 40-px Header- & Sync-Icons.
  - **Dauerhafter Profil-SSOT-Fix:** `save_all_agent_profiles()` in `archon/core/profiles.py` projiziert `roles.json` ab sofort atomar mit, und `.git/hooks/pre-commit` synchronisiert `roles.json` automatisch bei Änderungen an `agent_profiles.json`; veraltete `CRM/docker-compose.yml`-Referenz aus `.github/workflows/ci.yml` bereinigt.

## [v0.7.1] — 2026-12-20 (ARCX v1.1 Extension Standard, SCRUM Engine, VC Boardroom, `wasmtime` Sandbox & Multi-Channel Adapters)

- **M123 — Archon Extension Standard (ARCX v1.1), 9 Adapter, ERP-Pack & 3-Spalten-Studio:**
  - Deklaratives Plugin-/Konnektivitäts-System (`backend/arcx_loader.py`, `backend/arcx_runtime.py`, `archon/routers/arcx.py`) mit **9 realen Adaptern** ohne Fremd-Bloat: `cli`, `http` (REST/JSON-RPC/GraphQL/OpenAPI/Webhook), `mcp`, `python_module`, `wasm` (M115 `wasmtime`), `core_hook` (In-Process-Bridge für `cost-guard`, `security-audit-hook`, `system-metrics` — extern fail-closed geblockt), `a2a` (M120), `mqtt` (Stdlib MQTT 3.1.1) und `ros2` (`rosbridge_suite` JSON-over-WebSocket).
  - Einheitliches `safety`-Profil (`read_only` / `write_reversible` / `write_irreversible` / `physical_actuation` mit HITL-, FIDO2-Passkey- und Simulate-First-Zwang) sowie sicherer `.env`-Credentials-Tresor (`POST /api/aex/{id}/credentials`, 0600, nie Klartext in API/JSON) und Dry-Run-Test (`POST /api/aex/{id}/test`).
  - **30 kategorisierte Starter-Extensions** inkl. `README.md`: 3 Core-Hooks, **4 ERP-Konnektoren** (`erp-odoo`, `erp-lexoffice`, `erp-sevdesk`, `erp-datev-zugferd`), 8 Audit-Extensions (`okria-ocr`, `scrapling-fetch`, `timesfm-forecast`, `meeting-transcribe`, `graphify-index`, `yue2-music`, `remotion-render`, `paper-orchestra`), 3 Zukunfts-/USP-Bridges (`ros2-robot-bridge`, `mqtt-iot-bridge`, `a2a-peer-agent`) sowie die 12 Bestands-ARCX inkl. lokalem Media-Stack (M147).
  - Kompletter Neubau von `PluginsView.tsx` als **3-Spalten-Extension-Studio** (Links: Themen-Filter & Liste | Mitte: Aktivieren, API-Keys, Einstellungen, Übergabeparameter, Adapter & Dry-Run | Rechts: Themen-Banner mit Logo, GitHub-Quelle & gerenderte `README.md` inkl. Live-GitHub-README-Abruf). Dokumentation vollständig in `docs/system/ARCX_EXTENSION_STANDARD_SPEC.md`, `README.md` und `README.de.md` aktualisiert.
- **M121 — Workflow Studio Upgrades:**
  - 3-Tab-Stations-Konfigurationsmodal (`WorkflowStationConfigModal.tsx`: Prompt & Agent, dynamisches ARCX-/Plugin-Param-Schema, Ausführung & HITL), neuer Palette-Tab `ARCX & Tools`, persistente Matrix-Entwürfe über Tab-Wechsel (`sessionStorage`) sowie 1-Klick-**Mermaid**-Export (`flowchart LR`).
- **M125 — SCRUM-Mechanik neben dem Kanban:**
  - WAL-SQLite-Engine (`backend/scrum_service.py`, `archon/routers/scrum.py`) und neuer **Scrum**-Tab (`ui/src/views/operations/ScrumPanel.tsx`) direkt neben `Board | Gantt | Graph` für Sprint-Ziele, Kapazität, Backlog-Zuweisung mit Story-Points, Definition-of-Done-Checklisten und Retrospektiven.
- **M148 — AI-Boardroom VC- & Investor-Simulation:**
  - Eigener 6. Boardroom-Tab **VC-Simulation** (`ui/src/views/boardroom/VcSimulationTab.tsx`) mit 11-Faktoren-/55-Punkte-Ideen-Scorecard, automatischer Top-3-Red-Flag-Erkennung, 10-Slide-Sequoia-Struktur-Checkliste und 1-Klick-Start als kritische Investor-Debatte.
- **M115 — Echte `wasmtime`-Tool-Sandbox:**
  - `backend/wasm_sandbox.py` + `code_mode_sandbox.py::execute_wasm` mit Fuel- und Linear-Memory-Limits (`StoreLimits`), deaktivierten WASI-Dateisystem-/Netzwerk-Preopens, Capability-Broker-ABI (`archon.call_capability`, `archon.log_utf8`) und fail-closed `require_wasm`.
- **M120 Phase 2 — A2A-Task-Ingress & ARCX-Discovery:**
  - Aktive ARCX-Erweiterungen werden automatisch in `/.well-known/agent-card.json` publiziert (`urn:archon-os:aex:<id>`); neuer A2A-Task-Ingress (`backend/a2a_task_ingress.py`, `POST/GET /api/a2a/tasks`, `POST /api/a2a/tasks/{id}/decision`) mit fail-closed Opt-in (`ARCHON_A2A_INGRESS_ENABLED=1`) und automatischem HITL-Gate.
- **M133 — Multi-Kanal-Adapter-Architektur (Phase 1):**
  - Normalisierte Adapter-Schicht (`backend/channel_adapters.py`, `archon/routers/channels.py`) für **Slack, Discord, Matrix, Signal-Bridge & generische Webhooks** mit SSRF-Host-Schutz, optionalem HITL-Gate und WAL-Audit-Log.
- **UI-Parität, 25-Baustein-Design-System, M96 & M145 Legacy-Abbau:**
  - Alle 25 `.os-*`-Bausteine in `BausteinStyleEditor.tsx` mit Live-Komponenten-Vorschau verdrahtet; M96 Drag-and-Drop Telegram-/Desktop-Popup-/App-Report-Designer (`ReportTemplateDesigner.tsx`); Legacy-Optik-Parität für Kanban (5-Spalten-Farben, zentriertes Detail-Modal), Master-Chat, Org-Flowchart und Usecase-Workflow-Dialog mit Uwe.
  - 19 ungenutzte `ui/src/views/classic/*.html`-Templates (`-11.472` Zeilen Alt-HTML) entfernt; CSS-Bundle auf `164 kB` reduziert.

## [v0.7.0] — 2026-12-16 (Hermes-Style Model Picker, Unified UI & 13-Language Manual)

- **Hermes-Style Provider- & Modellauswahl:**
  - Neuer Backend-Endpunkt `GET /api/v1/models/catalog?provider=<id>` (`archon/routers/llm_providers.py`) sowie `?provider=`-Unterstützung in `/api/models`: gleichberechtigte Provider (`omniroute`, `ollama` als `DSGVO`-lokale Provider neben `openrouter`, `google`, `anthropic`, `openai`, `deepseek`, `groq`, `opencode`, `nous`) mit Key-/Configured-Status, Preisen, Context-Window und Capabilities.
  - Wiederverwendbare `<ProviderModelPicker>`-Komponente (`ui/src/components/ui/ProviderModelPicker.tsx`) mit Live-Suche, Filter-Chips (`Alle`, `Kostenlos`, `Reasoning`, `128k+`), Preisanzeige und Freitext-Übernahme in **Agentenkader**, **Master-Chat / Agenten-Chat**, **Research Lab** und **Boardroom** (MoA Referenzmodelle, Aggregator & Slot-Overrides).
- **Agentenkader & UI-Konsistenz:**
  - Profil-SSOT (`archon/core/profiles_ssot.py`, `archon/services/profiles_service.py`, `archon/core/profiles.py`, `archon/routers/hermes_profiles.py`) auf `MEMORY_DIR/agent_profiles.json` korrigiert, damit Status-Wechsel (`Work` / `Aktiv` / `Zzz`) und Profil-Bearbeitungen im Read-Only-Container auch nach `F5` persistent bleiben; veraltete Favoriten-Sterne entfernt.
  - Globales `NewTaskDialog` (`ui/src/shell/NewTaskDialog.tsx` + `DialogHost.tsx`), einheitliche 32×32 Kader-Tab-Icons und gemeinsame `<SyncHeaderButton>`-Komponente (`sync_icon.png` + `SYNC`) über alle `PageHeader`-Views.
  - Agentenkader Log-Stream-Grid mit `lg:grid-rows-[minmax(0,1fr)]` und `overflow-hidden` gegen äußeres Scrollen abgesichert.
- **Dokumentation (13 Sprachen):**
  - System-Handbuch vollständig in 13 Sprachen (`DE`, `EN`, `ES`, `FR`, `IT`, `JA`, `KO`, `NL`, `PL`, `PT`, `RU`, `TR`, `ZH`) als `.docx` & `.pdf` in `docs/system/` inklusive Verlinkung in `README.md` und `README.de.md`.

## [v0.6.9.4] — 2026-12-15 (React Baustein-Design-System, Optik-Parität, CSS-Live-Studio & Peak-Performance)

- **UI-Umbau & Baustein-Design-System (`ui/`):**
  - Zentrale semantische `--ds-*`-Design-Tokens (`ui/src/styles/tokens.css`, automatisch Hell/Dunkel-kompatibel) und 25 konsolidierte Bausteine (`ui/src/components/ui/`, inkl. Live-Katalog in den Design-Einstellungen).
  - Alle 17 Hauptviews auf einzeiligen `PageHeader` (80px), `PageShell` und klassische Optik-Parität umgestellt (Schwarz/Rot-DNA, illustrierte Kader-Icons, ruhiger Agentenkader-Katalog, sichtbares Master-Chat-Layout, natives Login-Modal `LoginDialog.tsx`, verdrahtete Sidebar-Buttons für Lokal/DSGVO).
  - Nativer 5-Schritte-Setup-Wizard (`SetupWizardDialog.tsx`, DE/EN) inkl. Dead-Man-Switch-Konfiguration und freies CSS-Live-Studio (`CssLiveStudio.tsx` mit Drag/Resize, Element-Picker, Transform-Gizmo, 8px-Raster und `px`/`%`/`auto`-Einheiten).
  - Passkey-geschützter Host-Updater (`scripts/host_updater_daemon.py`, `backend/host_updater_client.py`) für UI-gestützte Updates inkl. Docker-Rebuild bei isoliertem `read_only`-Container.
- **Performance-Fixes (Peak-Performance & niedrige Idle-CPU):**
  - **Audit-Anker (`backend/event_ledger.py`):** Prozessweit geteilter inkrementeller `FileAnchorStore`-Index (`_ANCHOR_CACHE`) beseitigt das wiederholte Einlesen von 49 MB / 274.062 Zeilen (~10s 100%-CPU-/GIL-Blockade pro Audit-Event).
  - **Agentenkader (`archon/core/profiles.py`):** Wiederverwendung des vorgewärmten Skill-Index (`force=False`) sowie Pfad- und Filter-Cache (`/api/hermes/profiles` von **10.953 ms** auf **28,9 ms** warm beschleunigt).
  - **System-Health (`archon/routers/system.py`):** Parallele Service-Probes (`0,8 s` Timeout) und 15s-Cache (`/api/system/health` von **4.933 ms** auf **0,4 ms** gecacht).
  - **CEO-Inbox & Polling (`backend/ceo_inbox.py`, `background_loops.py`, `DashboardView.tsx`, `Sidebar.tsx`):** `stat`-Cache, kompaktes JSON, 500er-Limit (statt 4,79 MB / 5.000 Einträge), 60s-Drosselung für Alerts/Backpressure und `document.hidden`-bewusstes UI-Polling.
- **Betrieb & Stabilität:** `DeadManSwitch` im lokalen Betrieb standardmäßig deaktiviert (`ARCHON_DEAD_MAN_SWITCH_ENABLED`), `MetricsCollector`-Fallback auf `agentic_memory.db`, Hermes-Core-Versionserkennung via Image-ID-State-File (`/app/data/hermes_installed_version.json`) und `cap_add`-Wiederherstellung für den `hermes`-Container.

## [v0.6.9] — 2026-12-07 (M66 Hardware Agent Authenticator, Core Governance Hardening & React UI Core Completion)

- **M66 Phase 1 — Hardware Agent Authenticator (FIDO2 / WebAuthn USB & NFC):** `backend/agent_authenticator.py`, `/api/auth/agent-authenticator/{policy,challenge,verify}` (Admin-geschützt via `require_admin_or_503`), React `AgentAuthenticatorPanel` in Settings, 4 Schutzstufen (`off`/`guard`/`strict`/`paranoid`), `hardware_key_only` (`cross-platform` für YubiKey/Nitrokey/SoloKeys/Token2), Dynamic Linking (SHA-256 Action-Hash + Replay-/Expiry-/Origin-Schutz) und [ADR-006](docs/adr/ADR-006-hardware-agent-authenticator-fido2.md). Phase 2 (OpenBao Transit KMS + Secret-freie Worker-Container) auf der Roadmap dokumentiert.
- **M115–M119 & M122 (Governance & Isolation):** Per-Agent/Workflow-Egress-Durchsetzung zur Laufzeit (`backend/egress_spec_enforcer.py`), signiertes Tool-/Plugin-/Skill-Lockfile (`archon-tools.lock`, `backend/tool_lockfile.py`, fail-closed zur Laufzeit in `backend/tool_runtime.py`), typisierte DAG-`decide`-Knoten (`backend/dag_decide_node.py`), `on_behalf_of`-Delegationsketten & fail-closed OpenBao KMS in `backend/tool_warrants.py`, sowie `wasmtime`-Erkennung in `backend/sandbox_runtime.py`.
- **M135–M138 (Performance, Hygiene, Hot-Path & ADRs):** Frontend-Lazy-Loader (`static/js/archon_lazy_loader.js`, `-567 KB` initial), 11-Sprachen-Backend-Parität (`it`/`nl`), Hot-Path-Wiring von 11 Kernmodulen (`tool_runtime.py`, `corrective_rag.py`, `post_task_pipeline.py`), War-Room-Tab (Classic & React), reproduzierbare Benchmarks (`scripts/run_m138_governance_benchmarks.py`) und ADRs 001–006.
- **React UI (`ui/`) & Live-Runtime-Fixes:** 22 Core-Routen (inkl. Mission Control, n8n-Automation, Playbooks, EU AI Act), roter `ALPHA`-Badge & `/api/v1/modules`-Filter in `Sidebar.tsx`, 0 unverdrahtete Core-/Add-on-Handler in `legacyActions.ts` (inkl. `input`/`change`/`submit`/`dragover`/`drop` und `r.ok`-Prüfung), Kanban-Sidecar `0664`-Fix (behebt 503 im Container) sowie Rate-Limiter-Freigabe für reine `GET`-Leseabfragen auf `/api/chat/*` & `/api/v2/workflows/dag/runs` (behebt 429 bei Tab-Wechseln).
- **4 P0-Audit-Blocker geschlossen:** RBAC/Actor-Bindung auf M66 `/challenge` & `/verify`, Runtime-Lockfile-Prüfung in `tool_runtime.py`, Fail-Closed Read-Only-Allowlist im Dry-Run-Gate und Fail-Closed OpenBao KMS ohne stillen lokalen Key-Fallback (`tests/test_p0_system_audit_blockers.py`).

## [Unreleased] — 2026-12-01/02 (React Next-UI, Hardening, M119–M121 & M124 Phase 1)

- **React Strangler-Fig Next-UI (`ui/`, ausgeliefert unter `/app/`):** 18 produktive, per `React.lazy()` code-gesplittete Views (Vite 6, React 19, TypeScript strict, Tailwind CSS v4, Design-Tokens, 11-Sprachen-i18n): `/app/logs` (modular unter `ui/src/views/logs/`), `/app/watchdog`, `/app/usecases`, `/app/approvals`, `/app/guardian`, `/app/credentials`, `/app/research` (inkl. gemeinsamem `MarkdownView`), `/app/inbox`, `/app/showroom`, `/app/library`, `/app/profiles` (inkl. eingebettetem Direkt-Chat-Tab), `/app/operations` (Kanban + Gantt/Graph), `/app/calendar`, `/app/org`, `/app/chat` (inkl. gemeinsamem `ui/src/components/chat/`-Kit), `/app/boardroom`, `/app/settings` (6 Unter-Tabs inkl. Passkey-WebAuthn, Zero-Egress & 2-Phasen-DB-Restore) und `/app/workflows` (inkl. M121 DAG-Spec-Prüfer & Mermaid-Export). Hygiene: `0 × dangerouslySetInnerHTML`, `0 × inline style={{}}`.
- **Playwright-Smoke-Suite (`ui/scripts/smoke-routes.mjs`, `npm run smoke`):** Headless-Chromium-Prüfung über alle 18 `/app/*`-Routen (0 `pageerror`, 0 `console.error`, Theme-Toggle & Sidebar-Scroll).
- **M124 Phase 1 (CRM-Abgrenzung & Legacy-Rückbau):** Stillgelegtes Next.js/PocketBase-Legacy-Frontend (`frontend/`, Port 3005, 72 Dateien / `-29.821` Zeilen) entfernt; `.github/workflows/ci.yml` und Frontend-Vertragstests auf `ui/` umgestellt; interner Router `archon/routers/crm.py` im OpenAPI als `deprecated=True` markiert (Kontakt-SSOT über `scripts/archon_crm_mcp.py`; `CRM/`-Privatrepo-Auslagerung folgt in Phase 2).
- **M119, M120 & M121 Phase 1 (additive Backend-Bausteine):**
  - **M119:** Statischer Egress-Extraktor (`backend/egress_spec_extractor.py`) + Dry-Run-Vorschau `POST /api/security/egress-spec-preview` ohne Audit-Fehlalarme und ohne Credential-Leaks.
  - **M120:** Rein lesende, allowlist-projizierte A2A-Discovery-Karte (`backend/a2a_agent_card.py`, `GET /.well-known/agent-card.json`, `Cache-Control: no-store`, fail-closed hinter `auth_gate.py` mit explizitem Opt-in `ARCHON_A2A_CARD_PUBLIC=1`).
  - **M121:** Kanonisches DAG-JSON-Schema (Draft 2020-12), strikte Validierung mit RFC-6901-JSON-Pointern und deterministischer Mermaid-Export (`backend/dag_spec_*.py`, `archon/routers/operations_dag_spec.py` unter `/api/operations/workflows/dag/{schema,validate,mermaid}`).
- **Backend-Hardening, SSOT & Telemetrie:** Input-Bounds (`PassthroughBody` max. 2 MB / Tiefe 16 / 10k Knoten), Single-Writer-SSOT für `agent_profiles.json` (`archon/core/profiles_ssot.py`, schließt TOCTOU-Races), WP-7 API-Surface-Telemetrie (`backend/api_surface_telemetry.py`, `/api/system/api-surface-audit`, `/api/v2/content-machine/*` deprecated), Bibliotheks-Pfad-Fix in `archon/routers/brain.py` (`02_Wissensbibliothek` mit sicherem Fallback auf `03_Bibliothek_Wissen`), Security-/Trust-Copy in `SECURITY.md`, `README*.md` und 11-Sprachen-`site/`, Core-MyPy (`archon/`, `backend/`, `utils/`, `main.py`) bei **0 Fehlern**.

## [v0.6.6] — 2026-12-01 (Welle-Abschluss, Trace- & CI-Härtung)

- **Welle-Restpunkte geschlossen (`WELLE-03/17/22/35/36`):** Demo-Banner außerhalb des Demo-Modus unterdrückt (`banner_text: None`), `traceparent` am HTTP-Ingress mit eigener Server-`span_id` geforkt (ohne künstlichen `hop`-Span), synchrones Datei-I/O in `voice_pipeline` per `asyncio.to_thread` ausgelagert, eingehendes `X-Trace-Id` übernommen und `TraceIdLogFilter` für `uvicorn.access` + Root-Logger ergänzt.
- **CI- & Doku-Sync-Gates:** 3 MyPy-Baseline-Abweichungen behoben (`role_budget_engine.py`, `task_self_healer.py`, `container_ops.py`), `pyproject.toml`, `docker-compose.yml`, `CRM/docker-compose.yml`, `pocketbase/docker-compose.yml`, `README.md`, `README.de.md`, `docs/SYSTEM_HANDBUCH.md` sowie die generierten i18n-Webseiten auf `v0.6.6` synchronisiert.
- **Release-Automatik (`system_updater.py`):** `publish_release_to_github()` synchronisiert Doku, Compose-Tags, `pyproject.toml`, Site-Generatoren und Gate-Pins künftig automatisch bei jedem Release-Push.

## [v0.6.5] — 2026-11-30 (Audit-Abschluss: 8 HIGH + 29 MED geschlossen)

- **Scope:** finale Abarbeitung des belegten Befundregisters aus dem 16-Domaenen-Audit.
  Ergebnis: **0 BLOCKER / 0 HIGH / 0 MED** offen; Bewertung nach der eingefrorenen
  Anti-Willkuer-Regel **10,0 / 10** (vorher 3,0 nach Roh-Audit).
- **HIGH (8):** signierte Delegations-Kindpayloads inkl. `payload_signature` (`11-01`),
  Handoff-Actor-Bindung im Accept (`11-02`), GoBD-Fehlproofs bei Transportfehler (`05-01`),
  ehrlicher Inbox-Leerzustand statt synthetischer Kernel-/IMAP-Events (`01-01`),
  PocketBase-Fehler nicht mehr als Erfolg (`01-02`), Shadow-Gate serverseitig
  (`01-03`), founder-Rolle binaer beratend (`15-01`), W3C-`traceparent` am Bild-Hop (`16-01`).
- **MED (29):** u. a. Router-Importmenge per Hash-Marker eingefroren (`09-01`),
  n8n-Token-Datei ab erstem Byte `0600` + garantierter Temp-Cleanup (`06-01`),
  Handoff-Create an den verifizierten Session-Actor (`11-07`), Policy-Veto schlaegt
  LLM-Zustimmung (`14-01`), MoA-Cancel ohne verwaiste Provider-Calls (`07-01`),
  Git-Commit-Timeout (`07-02`), RAG-Sync-Reaping (`07-03`), stoppsbarer Wartungs-Thread
  (`07-04`), Dossier-Skip-Signal (`07-05`), Service-Token-Cache-Fehler (`07-06`),
  Token-Reservierung pro Aufruf (`13-01`), Boardroom-Schrittgrenze (`13-02`),
  `blocked`-Persistenz (`13-03`), Healing-Caps (`13-04`), Decision-ID im Konsens (`14-02`),
  Domain-Fristen (`14-03`), Eval-Gate-SSOT mit `EVAL_MIN_PASS_SCORE_FLOOR=70` (`14-04`),
  Hochbetrag-Risiko (`14-05`), Trace-Span-ID am Dispatch (`16-N02`) u. a.
- **Nachweis:** 27 neue Regressionstests (Rot-Beweis vor Fix), Runtime-Suite + 15
  Fachsuiten gruen, Architektur-Gate Exit 0, Head-Pins gruen, Ruff/ESLint/tsc Exit 0,
  27 LOC-Ratchets nachgezogen, SOUL-SSOT-Drift 0.
- **Images:** `agent-os-container:v0.6.5` (Archon) neu gebaut; `crm-frontend:v0.6.4.4`
  neu gebaut und der CRM-Container recreated (Frontend-Fixes `01-02/01-04/01-05`).

All notable changes to **Archon OS** are documented in this file.

## [v0.6.4.4] — 2026-11-29 (Restore-Gate: Replikat-Poll)

- Der feste 3-Sekunden-Wait war auf dem Runner zu knapp; der Gate prüft jetzt bis zu 15 s pollend, ob Litestream eine echte Replikatdatei geschrieben hat.
- Zusätzlich erzeugt das CI-Fixture jetzt für **alle** vorhandenen Tenant-DBs echte `tenant_<tid>__<db>_ci.db.gz`-Artefakte; `tenant_live` bleibt damit überall unzulässig.
- Im Fehlerfall werden `docker logs` des Replikations-Containers ausgegeben, bevor der Gate abbricht.

## [v0.6.4.3] — 2026-11-29 (Restore-Gate: Litestream-Shutdown)

- **Ursache:** `litestream replicate -exec "sleep 2"` beendete auf dem Linux-Runner mit Exit 1 (`failed to close database`), obwohl das Replikat geschrieben wurde. Der Restore-Gate brach dadurch vor dem eigentlichen Restore-Test ab.
- **Fix:** Der Workflow startet den Replikations-Container jetzt kontrolliert mit `docker run -d`, wartet 3 s, stoppt ihn sauber und verlangt explizit mindestens eine Replikatdatei unter `dr_replicas`.
- **Zusätzlich:** Laufzeit-Notifications aus `config/ceo_inbox.json` wieder aus der Distribution entfernt.

## [v0.6.4.2] — 2026-11-29 (Restore-Gate-Fixture)

- **Ursache:** Der Restore-Test verlangt für jede Tenant-DB ein echtes Backup-Artefakt (`tenant_<tid>__<db>_*.db.gz`); das CI-Fixture erzeugte nur `tenant.db` und wurde deshalb als `tenant_live` korrekt abgelehnt.
- **Fix:** `.github/workflows/ci.yml` schreibt nach dem Tenant-Fixture zusätzlich `tenant_ci_verify__tenant.db_ci.db.gz` in `.hermes/backups/db` — im Namensschema des `db_backup_manager`, ohne Live-DB als Beweis.
- **Verifikation:** Lokaler Restore-Durchlauf: `tenant:ci_verify/tenant.db` jetzt `PASSED`; Replikat-Restore und TENANT_REPLICATION laufen über das echte Artefakt.

## [v0.6.4.1] — 2026-11-29 (CI-Hotfix: 72 Profile / 504 SOUL-Artefakte)

- **Ursache:** Der D15-Gate `Kanonische souls/ gegen SSOT prüfen` schlug fehl, weil `usecase_workflow_architect` manuell statt aus der SSOT generiert wurde (497 erwartet, 504 erzeugt).
- **Fix an der Quelle:** `scripts/build_souls_ssot.py` akzeptiert jetzt 504 Artefakte (72 × 7), alle Artefakte und `souls/manifest.json` wurden aus `agent_profiles.json` neu generiert; Runtime-Cache-Sync erzeugt fehlende SSOT-Verzeichnisse in beiden Cache-Bäumen.
- **Konsistenz:** Zähltests (71→72 / 497→504), README-Badges und -Texte (DE/EN + 8 Übersetzungen), Landingpage-Generatoren, Site-i18n und `USECASE_KATALOG_GUIDE.md` nachgezogen; historischer Audit-Eintrag mit Nachtrag versehen.
- **Verifikation:** Pre-Flight-Kette (Config, Profil-SSOT, SOUL-SSOT, Runtime-Drift, HMAC, Secrets, Syntax, Semantik, HIGH_RISK) und 86 gezielte Tests grün; `node --check` grün.

## [v0.6.4] — 2026-11-29 (Hermes Usecase-Katalog)

- **Operations-Tab „Usecases":** Hermes-zentrierter Katalog mit **708 Einträgen** — 395 offizielle `userStories.json` + 313 kuratierte Einträge aus n8n Forum und Indie Hackers. Alle Einträge in **11 Sprachen** übersetzt (`incomplete = 0`), Shortlist **120** / Archiv **588**.
- **Quellen-Registry & Scout:** Registrieren/Austritten, Quellenfilter in der Ansicht, manueller Scout mit n8n-Pagination (`Built with n8n`, ID 15), Belegstärke 0–3, Verwerfen/Restore und dreistufiges Rating (Quellen-Vorab, Karten-Override, Auto-Score).
- **Workflow-Entwicklung:** Support-Hilfe-Modal als Workflow-Modal mit Profil `usecase_workflow_architect`, dynamische Grill-Runde bis zur Erfüllbarkeit, Template per `POST /api/v2/workflows/templates`, Merken der letzten Workflow-ID. **Kein Auto-Start** — Start erfolgt ausschließlich über den vorhandenen Workflow-Button.
- **Audit-Verifier:** Blockierte Dispatches mit dokumentiertem `no_active_prompt_version` werden als Sonderfall akzeptiert; die Fail-closed-Gates bleiben unverändert.
- **Profil-SSOT:** `usecase_workflow_architect` als 72. Profil aus der SSOT generiert; kanonische SOUL-Artefakte **504** (= 72 × 7), Manifest und alle Zähl-Gates nachgezogen.
- **Dokumentation:** Neuer Guide `docs/system/USECASE_KATALOG_GUIDE.md`, verlinkt in README.md und README.de.md; Versions-SSOT (`config/version.json`, `pyproject.toml`, Badges) auf **v0.6.4** synchronisiert.
- **Grenzen:** Skool manuell, Reddit ohne OAuth nicht automatisch, Starter Story JS-only; Bulksprachen-Übersetzung über Subagenten-Batches statt gedrosseltem gtx.

## [v0.6.3] — 2026-11-29 (Full Audit Remediation & Härtung M1–M11)

- **Frisch-Audit 16 Domänen:** 142 Befunde (11 BLOCKER, 67 HIGH, 64 MED), alle behoben und einzeln verifiziert (`audit_reports/FINAL_VERIFICATION.md`); Reifegrad **7,7 / 10** (Baseline 4,6).
- **Härtung:** Backup/Restore, Audit-Kette/-Anker, HITL-/RBAC-Kaskette, Trajectory-/Budget-Gates, Silent-Failure-Eskalation, Trace-Propagation und Soul-/Prompt-/Rollen-SSOT.
- **Verifikation:** Full Suite **3735 passed / 16 skipped / 4 xfailed / 0 failed**; Architektur-Budget, Import-Verträge, Soul-/Rollen-SSOT und `node --check` grün.
- **Version & Doku:** Alle Release-Referenzen, Image-Pins und Landing Pages auf **v0.6.3** synchronisiert; `config/version.json` und `pyproject.toml` als SSOT.
- **Betriebshinweis:** `audit_anchor/` und `data/*.db` sind gitignorierte Laufzeitdaten und nicht Teil der Distribution; vor dem nächsten Start den externen Anker an der Quelle an den Ketten-Head angleichen.

## [v0.6.2.5] — 2026-11-28 (Audit Remediation & CI Green)

- **151 Audit-Befunde** behoben, davon 8 BLOCKER; 0 offen. Gesamtsuite **3472 passed / 16 skipped / 4 xfailed**, CI-Lauf grün.
- **Sicherheit & Integrität:** Tenant-Isolation, SSRF-/Auth-Header-Schutz, Audit-Anker nur für die Primär-DB, fail-closed Startup-Gate, Zero-Egress-Modelnachweis.
- **Orchestrierung:** Trajectory-ID serverseitig, `created_by`, Rollen-/Handoff-Verträge, Budget- und Loop-Gates.
- **Betrieb:** Autoheal-/Watchdog-SLAs, Doku-/Versionsabgleich, Image-Pins, Restore-Gates.
- **Projektseite:** Keine Demo- oder Erstgespräch-Angebote; Archon OS ist ein privates Open-Source-Projekt ohne Dienstleistungsbetrieb.
- Interne Audit-/Bewertungsdokumente sind nicht Teil der öffentlichen Distribution.

## [Unreleased] — 2026-11-27 (Roadmap-Welle M67–M72, M95, M97–M100, M109, M111, M112)

### Added & Verified
- **M67/M68/M69/M70/M74/M71/M72/M111/M112:** Host-State & Prompt-Kompression, Compliance-Inventar/DPIA/Audit-Replay, Policy-as-Code (YAML, 24h-Vendor-Limits, signierte Tokens), „Braucht mich"-Panel + Auto-Review, Eval-Attestierung, modellabhängiges Task-Sizing/Skills-Leihe, Bulkheads/Tool-Output-Caps/Circuit-Breaker und unveränderliches Event-Ledger mit Merkle-Anker. Neue Router zentral in `main.py` registriert; `NeedsMePanel` im Cockpit eingehängt.
- **Qualität & Gates:** `ruff check --select E,F,I --ignore E501` und `mypy --config-file mypy.ini` über 35 geänderte/neue Python-Dateien jeweils Exit 0; gezielte Suite **611 passed** (1 bekannte Starlette-/httpx-Warnung); `npm run build` und `npx tsc --noEmit` Exit 0. Bestehende Router-Sequenz-, Pfad- und Hook-Ratchets auf die neuen Endpunkte aktualisiert.
- **Risiko-Abschluss:** periodischer Merkle-Anker als Startup-/Shutdown-Hook (M112), DPIA-Salt in Produktion fail-closed statt deployweit identisch (M68), explizite M68/M69-Adapterverdrahtung im Needs-Me-Router (M70/M74), Cross-Tenant-Test für den Host-State (M67), Pydantic-Feld `response_schema` mit Wire-Alias `schema` (Warnung eliminiert), Node-Engine auf `>=22 <25` erweitert.
- **Roadmap:** Status der umgesetzten Meilensteine auf `Umgesetzt` gesetzt; M96, M2/M34 und M66 bleiben bewusst `Geplant`.

## [v0.6.0.1] — 2026-11-27 (Audit Remediation W0–W7 & Full-Suite Green)

### Fixed & Verified
- **Audit-Sanierung W0–W7 vollständig abgeschlossen:** Alle **121 gewichteten Funde** der Wellen W0–W7 behoben und dokumentiert (`0` offen, `0` teilweise); `docs/system/NEVER_DO_LIST.md` in allen Wellen eingehalten.
- **Testsuite auf 0 Fehler gebracht:** Alle 21 vorbestehenden Baseline-Testfehler über eine explizite, nicht-`autouse` Auth-/RBAC-Fixture (`admin_rbac_bypass`) und aktualisierte Einzelverträge behoben (`5fcbc352`), Produktiv-Guards unverändert fail-closed; zusätzlich Windows-Teardown-Flake (`WinError 32`) in `tests/test_m49_eu_ai_act_compliance.py` behoben (`3d174692`).
- **Qualität & Gates:** Full-Suite **2961 passed / 16 skipped / 0 failed**, Ruff (`E,F,I`), MyPy (`mypy.ini`), `lint-imports` (2/2 Verträge KEPT) und Frontend `tsc --noEmit` jeweils **Exit 0**.
- **Dokumentation & Landing Page:** `config/version.json`, `README.md`, `README.de.md`, Sprach-Readmes, `docs/SYSTEM_HANDBUCH.md` und `site/index.html` auf **v0.6.0.1** synchronisiert.

## [v0.6.0] — 2026-11-26 (Full-Scan Hardening, Red-Team Verification & Operational Resilience)

### Added & Hardened
- **Security & Workspace Isolation:** Gehärteter Workspace-Path-Jail in `plugins/security_audit_hook/plugin.py` (Case-Normalisierung, Traversal-, Symlink- und Sensitive-File-Schutz), PocketBase-Filter-Escaping in `extension/background.js` und atomare Cost-Guard-Persistierung in `plugins/cost_guard/plugin.py`.
- **Runtime & Shutdown Resilience:** Timeout-Record-Erfassung und Cancel-Drain-Eskalation in `archon/core/background_loops.py`; `SOUL`-Pinning und fehlertolerantes Shutdown-Handling gehärtet.
- **Audit-Kette & Produktivbetrieb:** Fail-Closed-HMAC-Startup-Gate aktiv (`auth.enabled=true`); historischer Kettenbruch aus DB-Restoration bewusst Read-Only nach GoBD archiviert (`data/backups/pre_hmac_archive_2026-11-26/`), nicht re-signiert, Betreiberentscheidung dokumentiert.
- **Qualität & Gates:** MyPy über 439 Dateien fehlerfrei (`0` Fehler, `--disallow-untyped-defs` auf neuen D5-Modulen), 13/13 Maschinen-Gates grün, `pytest tests/` **2538 passed / 20 skipped / 0 failed**, 12/12 Red-Team-Mutations-Checks rot (`audit_reports/V06_CERTIFICATION.md`, `audit_reports/V06_OPEN_POINTS_REVIEW.md`).
- **Dokumentation & Landing Page:** `config/version.json`, `README.md`, `README.de.md`, alle Sprach-Readmes, `docs/SYSTEM_HANDBUCH.md` und `site/index.html` auf **v0.6.0** aktualisiert (PDF-Manuale basieren weiterhin auf **v0.5.2.1**).

### Known Backlog (`v0.6.x`)
- `D5` bleibt bewusst partiell (C4 Boardroom-Orchestrierung & C5 Dispatch-Core offen), `D4` (Telegram-Adapter) außerhalb Ownership; `.mcp.json`-Pinning und `tools/migrate_projects_structure.py` Dry-Run/Rollback auf `v0.6.x` verschoben.

## [Remediation 25.11.2026] — v0.5.7.8 (Final-Re-Audit)

### Fixed
- **Remediation W0–W5 abgeschlossen:** 2 BLOCKER (`B-05` Audit-Fail-Fast, `B-11` verlustfreie Session-DAG) und **49 HIGH**-Befunde des Audits vom 25.11.2026 behoben; Nachweise in `audit_reports/fix_w*.md` und `audit_reports/FIX_VERIFICATION_LOG.md`.
- **Full-Suite grün:** `ARCHON_DATA_DIR=<temp> .ci_venv\Scripts\python.exe -m pytest tests/ -q --tb=short` → **2335 passed / 0 failed / 16 skipped**. `compileall`, `docker compose -f docker-compose.yml config --quiet`, `npx tsc --noEmit` und `npm run build` jeweils Exit 0; Produktiv-Login bestätigt.
- **Doku-Abgleich:** Versionsreferenzen in `README.md`, `README.de.md`, allen 11 Sprach-Readmes und `docs/SYSTEM_HANDBUCH.md` an den Code-Stand **v0.5.7.8** (`config/version.json`) angepasst. Die PDF-Manuale wurden **nicht** neu erzeugt und basieren weiter auf **v0.5.2.1** — siehe die Einträge ab `[v0.5.7]` in diesem CHANGELOG für v0.5.7.8.
- **Re-Audit:** Alle 16 `audit_reports/domain_*.md` um `## Re-Audit 25.11.2026 (Final)` ergänzt; ursprüngliche Befunde bleiben als historische Evidenz unverändert erhalten.
- **`hermes-orchestrator`:** Alias-Auflösung über die kanonische SSOT (`config/org_hierarchy.json`, `backend/agent_aliases.py`) im Compliance-Pfad wirksam — `COMPLIANCE_BLOCKED` durch `agent_not_in_ai_act_inventory` behoben (statisch geprüft, kein eigener Testlauf in diesem Doku-Pass).

> **Verifikationshinweis:** Die Gate-Ergebnisse stammen aus den dokumentierten Läufen des Orchestrators (`FIX_VERIFICATION_LOG.md`, §9 `MASTER_PLAN.md`). Der Doku-Pass selbst konnte keine Shell starten (`pwsh.exe: Zugriff verweigert, os error 5`) und hat daher keine eigenen Tests ausgeführt.

## [Unreleased] — 2026-11-22 (M114: Abschluss der Multi-Agent- & Content-Machine-Roadmap, 28/28)

### Added
- **M114 Multi-Agent-Orchestrierung (12/12):** Durable-Execution-Kernel mit Fencing-Token, CAS-Leases/Heartbeats, typisierte A2A-Envelope (`message_id`/`reply_to`/`correlation_id`/`confidence`/`attachments`) inkl. `role="assistant"`-Fix, Shared Task Queue mit Idempotenz/Priorität/Work-Stealing, Supervisor-Rollover (`backend/supervisor_rollover.py`), Memory-Scope mit ACL/TTL, Event-Push statt 10-s-Polling, zentrale Cancel-Kette (`backend/cancellation.py`), deterministischer Konsens und Eval-/Promotion-Gates inkl. strikter Profil-Aktivierung.
- **M114 Content-Machine (16/16):** Publish-Sweep im 5-min-Scheduler, zentralisierte HITL-Finalisierung, Research-Tool-Knoten mit Dossier-Pfad, harte Quality-/Kanal-/Fact-Check-Gates, Plagiat-/Rechte-Check mit Quellenlizenzen, SEO-HITL statt Direkt-Publish, kanonischer `idea`-Status, Feedback-Loop, A/B-Experimente, Editorial-Rollen/Historie, verpflichtende `li-human`-Skill-Injektion, GEO-JSON-LD/`llms.txt` mit 48-h-Citation-Check, `idea`-Badge und Media-Handoff im Frontend.
- **Dokumentation:** `docs/system/MULTI_AGENT_CONTENT_ROADMAP_2026_GUIDE.md` mit vollständiger 28-Punkt-Matrix, Dateireferenzen und Verifikationsschritten; Roadmap-Meilenstein M114 ergänzt.

### Changed
- Fan-in-Synthese nutzt `resolve_debate_consensus()` (Votes/Evidence) statt des `aggregation_lisa`-LLM-Prompts inkl. Marker-Repair-Retry; Boardroom-Konsens wird deterministisch und offline entschieden (M-1-Negationsschutz bleibt).
- CI: `validate_config.py --strict` und Profil-SSOT-Drift-Check (`--allow-missing-hermes` für saubere Checkouts).
- Oracle News Radar: zentraler SSRF-geschützter Client + dynamischer GitHub-Cutoff statt hart codiertem Datum.
- `handoff_desk.accept_handoff()` validiert Ergebnis/Status/Akzeptanzkriterien statt bedingungsloser Quittierung.

### Fixed
- Research-Verdict war immer leer (`verdict` vs. `triangulation_verdict`).
- Manuelle Freigaben schrieben keine `decision_id`.
- `success_rate=98.0` für Agenten ohne Daten → `None`/`data_sufficient=false`.
- `datetime`-Fehler im Content-Feedback-Sweep behoben.
- Review-Knoten nutzte einen Skill-Namen als `agent_id` (nicht auflösbar) → echtes Profil.

> **Verifikation:** Die neuen `tests/test_p2_*.py` sind geschrieben, konnten in der Entwicklungssession aber nicht ausgeführt werden (kein Python im PATH). CI muss sie beim nächsten Lauf prüfen.

## [v0.5.7] — 2026-11-22 (Execution Hardening, Governance-Zentrierung & Idempotenz)

### Added
- **M110 Effect-Ledger** (`backend/event_mesh.py`): `PENDING → COMMITTED / FAILED / UNKNOWN`, verpflichtende Reconciliation vor Retry nach `UNKNOWN` (mit Evidence), Outbox mit `X-Idempotency-Key` und DLQ nach 5 Versuchen.
- **Worker-Leases/Heartbeats** (`backend/deadlock_supervisor.py`): atomare Leases, Liveness-Check via `os.kill(pid, 0)`, CAS-Reset, Mindestschwelle 120 s (über dem 90-s-LLM-Timeout).
- **Pre-Execution Plan Validator** (`backend/workflow_dag_runner.py`): Zyklus-Erkennung via Kahn vor dem Start, Schema/Mapping/Budget/Deadline/RBAC-HITL-Prüfung, `replan_count`-Deckel (= 2).
- **PolicyEngine + BudgetBank**: zentrale Tool-Entscheidung, harter Warrant-Zwang für `pay`/`mcp__*` u. a., atomare Budget-Reservierung (`BEGIN IMMEDIATE`) statt Check-then-Use.
- **Audit-HMAC** mit Env-Key (`ARCHON_AUDIT_HMAC_KEY`) und blockierungsfreiem Hintergrund-Anker (`ARCHON_AUDIT_ANCHOR_PATH`).
- **OTel-Verdrahtung** in `llm_kernel.py` und `workflow_dag_runner.py` (Trace pro Run/Call, Span pro Node).
- **Trace-to-Eval (M112):** `build_fixture_from_trace()` und `replay_and_evaluate()` in `backend/eval_gates.py` – PII-redaktierte Replay-Fixtures aus OTel-Traces, Bewertung über die bestehenden Eval-Gates.
- **Workspace:** 5-Stufen-Onboarding-Wizard v2 mit SSRF-sicheren Integrations-Probes, Operations-Kalender-Engine inkl. Service Worker, 11 LinkedIn-Skills (post, profile, human, …) mit Hooks/Rubrics, `competitor_idea_bridge.py` und `execution_routing_guard.py`.

### Changed
- Python 3.13 in Runtime-Images und CI; Test-Abhängigkeiten in `requirements-test.txt` ausgelagert.
- Tenant-Header nur noch für Admins/Service-Tokens; `executescript`-Transaktionsbruch im Mission-Control-Store behoben.
- Versions-/Pfad-/Config-SSOT: `config/version.json` = v0.5.7, einheitliche Vault-Pfad-Auflösung über `archon.core.runtime`, `clear_rules.json` repariert.
- **Compose-Bereinigung:** veraltete Varianten `docker-compose.archon.yml`, `docker-compose.cro.yml` und `docker-compose.vpn.yml` entfernt (Produktiv/Dev/Demo/Hermes bleiben).
- Dokumentation auf v0.5.7 aktualisiert: Security-Versionsmatrix, Roadmap M110 → abgeschlossen, Proxy-README, EU-AI-Act-Guide, 5 statt 4 Wizard-Schritte, JSON-LD-Version.

## [0.5.6.0] - 2026-11-21 (Phase 1–3 Hardening, SQLite 28→3 Consolidation, Content-Maschine v2, Workflow-DAG E2E & Next.js 16 Cockpits)

### Added
- **M106 SQLite Database Consolidation (`28 → 3` Domain DBs: `backend/db_consolidation.py`, `backend/db_paths.py`, `backend/tenant_context.py`, `backend/db_backup_manager.py`):**
  - Consolidated 28 scattered SQLite databases into 3 domain-isolated WAL databases: `data/ops.db` (Kanban, workflows, state, audit, security), `data/business.db` (ERP, CRM, deals, contracts, treasury, content machine), and `data/memory.db` (agentic memory, learnings, compartment vault, LCM sessions).
  - Automatic schema-collision prefixing (`<legacy_stem>__<table>`), pre-migration backup snapshots (`data/_pre_consolidation_backups/<timestamp>/`), `PRAGMA integrity_check`, and transparent backward-compatible path resolution via `db_paths.resolve_db()`, `TenantContextManager.resolve_active_db()`, and `DBBackupManager`.
  - Admin endpoints: `GET /api/v2/system/db-consolidation/plan` and `POST /api/v2/system/db-consolidation/run`.
- **M107 Multi-Channel Content-Maschine v1 & v2 (`backend/content_machine.py`, `archon/routers/content_machine.py`):**
  - Full campaign & asset pipeline for **LinkedIn**, **YouTube Longform**, **YouTube Shorts**, **TikTok**, and **X/Threads** stored in `data/business.db`.
  - **Multi-Agent Repurposing DAG (`run_campaign_repurpose_dag`):** `n_research` → `n_master_brief` → parallel channel fan-out (`n_ch_linkedin`, `n_ch_youtube_longform`, `n_ch_youtube_shorts`, `n_ch_tiktok`, `n_ch_x_threads`) → `n_editorial_gate` (HITL approval).
  - **Content-Maschine v2:** Deterministic **Anti-AI-Slop & Quality Gate** (`evaluate_asset_quality`, 0–100 score), **Source Ingestion** (`POST /api/v2/content-machine/ingest` for SSRF-guarded URLs, path-jailed Obsidian notes, and raw transcripts), **9:16 Video Clip Repurposing Matrix** (`POST /api/v2/content-machine/campaigns/{id}/clip-matrix`), **Webhook Publishing Bridge** (`POST /api/v2/content-machine/assets/{id}/dispatch-webhook`), and **Scheduled Due-Publish Sweep** (`POST /api/v2/content-machine/publish-due`) plus performance feedback learnings (`record_asset_metrics` → `memory.db`).
- **M108 Next.js 16 FastAPI UI Consolidation (`frontend/`):**
  - Direct server-side proxy (`frontend/src/app/api/archon/[...path]/route.ts`) and typed client (`frontend/src/lib/archon-api.ts`) talking directly to Archon FastAPI (`127.0.0.1:8420`) without PocketBase dependency.
  - Added `/workflows` (`WorkflowDagCockpit.tsx`) and `/cockpit` (`ExecutiveCockpit.tsx` for System Health, 28→3 DB Consolidation, Kanban, HITL Decisions, DAG Runs, Content Pipeline & CRM). **Product-model correction 2026-11-23 (D09-M7):** The separate content surface originally listed here is not part of the product model — content runs as task → workflow → agent → gate → artifact; its features are consolidated in `/workflows`, old deep links are only redirected via a legacy alias. There is no standalone content domain.

### Changed & Fixed
- **Phase 1 Security Hardening & P0 Logic Fixes (`fc41341`):**
  - Cryptographic WebAuthn/Passkey verification (`backend/passkey_hitl.py` ES256/RS256 signature verification, `rpIdHash`, `signCount` replay protection).
  - Enforced Zero-Egress (`evaluate_and_gate_llm_dispatch`) in `archon/routers/boardroom.py` and `archon/routers/chat.py`; hardened Showroom Python sandbox (`views_core.py`) with static AST inspection blocking `os`, `subprocess`, `socket`, `ctypes`, and `urllib`.
  - Added public SSRF guard (`check_public_url` in `utils/egress_guard.py`) for `visual_web_agent.py` and fixed XSS in `static/js/boardroom.js` and `static/js/inbox.js`.
  - Fixed P0 runtime bugs across `agent_router.py`, `delegation.py`, `orchestration.py`, `mission_control.py`, `erp_manager.py`, `dunning_engine.py`, `gdpr_compliance_engine.py`, and `obsidian_hygiene.py`.
- **Workflow-DAG Engine E2E Wiring & Legacy Cleanup (`c6763dc`, `0a69dd4`, `5db6d0e`):**
  - Unified `workflow_templates.py`, `workflow_dag_runner.py`, `workflow_scheduler.py`, `v2_capabilities.py`, and `decisions.py` onto a single production DAG execution and HITL-gate resume pipeline (`tests/test_workflow_dag_e2e.py`).
  - Archived obsolete duplicate runners (`backend/dag_scheduler.py`, `backend/hybrid_sop_runner.py`, `backend/main.py`) to `archive/20261121_legacy_workflows/` and removed 7 unwired Triage-C theater modules (`worktree_joust`, `special_extensions`, `external_connectors`, `voice_to_workflow`, `contract_diff_redliner`, `agent_eval_arena`, `workflow_freeze`).
  - Eliminated **407+** silent `except ...: pass` blocks across `archon/routers/*`, `backend/*`, `main.py`, `local_memory_bridge.py`, and `archon/core/orchestration.py` in favor of structured logging.

## [0.5.5.4] — 2026-11-20 (Passkey HITL, Visual Workflow Studio, Event-Bus & Treasury)

### Added
- **M101 Passkey / WebAuthn HITL (`backend/passkey_hitl.py`, `archon/routers/auth.py`, `static/js/passkey_hitl.js`):** Optional two-stage FIDO2/Passkey verification per user in Settings (global or selective for payments, project starts, budget overrides, destructive actions) with SHA-256 audit logging. See `docs/system/PASSKEY_HITL_GUIDE.md`.
- **M102 Visual Multi-Agent Workflow Studio & Event-Bus (`backend/workflow_templates.py`, `backend/workflow_monetization_catalog.py`, `backend/workflow_scheduler.py`, `static/js/workflow_templates_studio.js`):**
  - Dedicated **Workflows** tab under Operations with drag-and-drop 20px-grid node editor, configurable edge conditions & data modes, per-station Prompt/Expected-Output/Tools/Guardrails inspector, **52 curated templates** (including Dropshipping & 36 monetization workflows), and **n8n JSON import**.
  - Active **Cron Scheduler** (`start_at`, `end_at`, `start_condition`, `end_condition`) and unified **Event-Bus** connecting Watchdog, Inbox, Research Lab, AI Boardroom, Calendar, and Approvals with loop protection and a live **Event-Bus** tab under Telemetrie & Logs. See `docs/system/WORKFLOW_TEMPLATES_GUIDE.md`.
- **M103 Treasury & Payment Cockpit (`backend/treasury_engine.py`, `static/js/treasury_studio.js`):** Liquidity overview across bank accounts, PayPal, Stripe, watch-only crypto wallets, and capped agent-allowance (`x402`) wallets, categorized spend ledger with SHA-256 hash chain, and enforced Passkey/HITL payment approval queue. See `docs/system/TREASURY_PAYMENTS_GUIDE.md`.
- **UI & Operations Polish:** Read-only archived task modal & clone action, DAW Gantt & interactive Dependency Graph improvements, non-destructive Org grid snap + hierarchy presets/undo, Playbooks consolidation, new transparent Cadre icons (`calendar.png`, `workflows.png`, `approvals.png`), and rebuilt `static/css/tailwind.generated.css`.

## [Unreleased] — 2026-11-19 (UI-Konsolidierung & Operations-Feinschliff)

### Changed
- **Autonomie-Module in „Autonomie & Freigaben“ integriert:** Der separate Sidebar-Punkt `Autonomie-Module` (`#nav-autonomy`) wurde entfernt. Die 36 Autonomie-, Resilienz- & Enterprise-Module sitzen nun direkt als eigener Reiter **Autonomie** (mit eigenem Icon `static/img/cadre_icons/approval_autonomy.png`) hinter *Finanzen* in **Autonomie & Freigaben** (`view_approval_policies.html`).
- **Corporate & Mandant in Settings integriert:** Die eigenständige Sidebar-Ansicht `view_corporate.html` (`nav-corporate`) wurde vollständig in das **System Control Center** als Reiter `CORPORATE & MANDANT` (`#settings-tab-corporate`) überführt. `setTab('corporate')` leitet nahtlos in diesen Reiter weiter.

## [Unreleased] — 2026-11-18 (Hermes Marketplace Skills & MCP Plugins)

### Added
- **M6 Design System v2 & v2 Capabilities UI Bridge:** Added `static/css/design_system_v2.css` (typography, WCAG 2.2 `:focus-visible`, refined scrollbar/modal tokens) and `static/js/v2_capabilities_panel.js` (`window.archonV2Panel`), wired into `static/index.html`.
- **Compliance, Tenant DB Registry & Legacy RCE Cleanup:**
  - Removed legacy `node -e eval(...)`, `sql.unsafe(...)`, and hardcoded Postgres credentials from `backend/post_task_pipeline.py` (`sync_paperclip_completion` now fails closed).
  - Added `backend/tenant_db_registry.py` (`resolve_tenant_db_path`, `gdpr_erase_subject_data`) and mounted `POST /api/v2/gdpr/erase` in `archon/routers/v2_capabilities.py` for Art. 17 DSGVO erasure across all v2 SQLite DBs.
  - Enforced § 201 StGB participant consent gate (`all_participants_consented=True`) in `backend/meeting_copilot.py` and `/api/v2/meetings/note`.
  - Enforced BGB/EU-AI-Act Art. 50 contract confirmation (`terms_accepted`, `ai_disclosure_shown`, `client_ip`, `document_sha256`) in `backend/client_approval_portal.py`.
  - Added EU AI Act Annex III high-risk human-oversight mandate to `.agents/skills/auto_senior_applicant_screener/SKILL.md`.
- **Audit Hardening & Full v2 Router Wiring:**
  - Hardened `backend/main.py` CORS (replaced `allow_origins=["*"]` with configurable localhost origins via `ARCHON_CORS_ORIGINS`).
  - Removed hardcoded HMAC fallback secret in `backend/tool_warrants.py` (now loads `ARCHON_WARRANT_SECRET` or generates a 32-byte random local key in `data/warrant_hmac.key`).
  - Added unified runtime gate `enforce_runtime_tool_gate` + `mark_session_tainted_on_tool_read` in `backend/delegation_isolation.py` and wired it into `archon/routers/plugins.py` (`api_execute_plugin_tool`).
  - Mounted all 26 v2 capability modules via `archon/routers/v2_capabilities.py` (`/api/v2/*`) in `main.py` (orphaned backend modules reduced from 26 to 0).
- **Milestone M88 Implemented (`backend/special_extensions.py`):** Added SSH/Slurm remote worker command builder (`flota`/`own-compute`), approval-gated Kujo runtime bridge (`kujo-hermes`), media Keep/Cut/Redo swipe deck (`riah-swipe`), and politeness/token metrics (`manners-meter`).
- **Milestones M41, M40, M42, M85, M87 Implemented:**
  - **M41 (`backend/calendar_sync_blocker.py`):** Bidirectional CalDAV/ICS sync (`parse_ics_events`, `export_ics_events`, `sync_calendar_bidirectional`) and automated Deep-Work focus blocker (`schedule_focus_blocks`).
  - **M40 (`backend/contract_diff_redliner.py`):** Clause-level contract diff, XSS-safe HTML redlining, and legal risk keyword detection (`diff_contract_clauses`, `assess_clause_risks`).
  - **M42 (`backend/client_approval_portal.py`):** Password-protected, expiring client approval links (`data/client_portal.db`) with direct ERP status transition (`Angebot` -> `Auftrag`).
  - **M85 (`backend/worktree_joust.py`):** Best-of-N isolated Git worktree contender planning, creation, and test/diff ranking (`score_joust_contenders`).
  - **M87 (`backend/external_connectors.py`):** Unified connector adapters for `inkly` (eSignature), `local-business-leads`, `hermes-issue-sync`, and `ghl-command`.
- **Block C & D Milestones Implemented (M32, M63, M64, M62, M55/M25, M33, M38, M37, M39, M54):**
  - **M32 (`backend/telegram_gateway_v2.py`):** Conflict-free session keying, slash-command agent routing, inline HITL keyboards, and live status formatting.
  - **M63 (`static/js/sidebar_v2.js`):** Persistent collapsible sidebar sections wired into `static/index.html`.
  - **M64 (`static/views/system_settings_modal.html`):** Added `Setup-Wizard` relaunch button (`#modal-header-onboarding-btn`) in the Settings header.
  - **M62 (`backend/operations_templates.py`):** Unified template registry and live placeholder preview renderer (`list_operations_templates`, `preview_operations_template`).
  - **M55 / M25 (`backend/enterprise_calendar.py`, `static/js/enterprise_calendar_ui.js`):** Day/week/month grid builder, recurring event expansion, drag-and-drop reschedule, and agent resource grouping.
  - **M33 (`backend/watchdog_radar_v2.py`):** Semantic relevance scoring, SHA-256 deduplication (`data/watchdog_v2.db`), and automatic fallback-URL self-healing.
  - **M38 (`backend/contract_deadline_watcher.py`):** 30/14-day contract & subscription deadline scanner with automated cancellation notice drafts.
  - **M37 (`backend/time_tracking_invoice.py`):** SQLite WAL timer (`data/time_tracking.db`), project budget variance, and 1-click ERP invoice line-item export.
  - **M39 (`backend/meeting_copilot.py`):** Speaker-diarized transcript formatting, Kanban action-item extraction, and CRM meeting note builder.
  - **M54 (`backend/voice_to_workflow.py`):** Two-stage dictation ambiguity detector and deterministic playbook compiler.
- **Block A & B Milestones Implemented (M84, M90, M80, M82, M93, M92, M94, M50, M45, M65):**
  - **M84 (`backend/injection_range.py`):** 8-scenario prompt injection drill suite (`run_injection_drill`) incl. Base64, HTML comments, memory poisoning, and tool smuggling.
  - **M90 (`backend/tool_warrants.py`):** HMAC-SHA256 signed, expiring tool warrants with parameter constraints (`issue_warrant`, `verify_warrant_for_call`).
  - **M80 (`backend/hybrid_sop_runner.py`):** Hybrid SOP runner separating deterministic `script` steps from `agent` judgment steps.
  - **M82 (`backend/session_receipts.py`):** Structured delegation receipts and self-contained offline HTML evidence documents (`render_offline_html_receipt`).
  - **M93 (`backend/tool_output_firewall.py`):** Context-protecting `guard_tool_output` and single-turn `run_batch_tool_calls`.
  - **M92 (`backend/workflow_freeze.py`):** Deterministic `freeze_tool_sequence` and zero-token `replay_frozen_workflow` (`data/frozen_workflows.db`).
  - **M94 (`backend/lossless_session_dag.py`):** Lossless SQLite turn/summary DAG (`data/lcm_sessions.db`) and multi-perspective `run_storm_panel`.
  - **M50 (`backend/agent_eval_arena.py`):** Local reference benchmark deck (`run_eval_arena`, `data/eval_arena.db`).
  - **M45 (`backend/deep_research_lab.py`):** Trust-tier source triangulation (`triangulate_sources`) and Obsidian dossier export (`compile_research_dossier`).
  - **M65 (`static/views/system_settings_modal.html`):** Grouped wrapping tab navigation and consistent spacing in the System Control Center modal.
- **Next-5 Roadmap Milestones Implemented (M77, M79, M81, M83, M86):**
  - **M77 (Workflow DAG Runner):** Added `backend/workflow_dag_runner.py` (JSON-DAGs with parallel fan-out/quorum, human/machine gates, and SHA-256 fingerprint replay-skip resume in SQLite WAL).
  - **M79 (Offline Encrypted Memory Vault):** Added `backend/offline_memory_vault.py` (100% offline AEAD-encrypted local hybrid/vector memory store with zero network calls or external API keys).
  - **M81 (Cross-Model Verifier & Assertion Guard):** Extended `backend/kanban_verifier.py` with `detect_deleted_test_assertions`, `pick_independent_verifier_model`, and `cross_model_verify_card`.
  - **M83 (Flightlog & Policy Backtester):** Added `backend/flightlog_backtester.py` (`record_flight_event`, `detect_silent_failures`, `backtest_policy`).
  - **M86 (Quota & Verification Escalation):** Extended `backend/agent_router.py` with `select_quota_and_escalation_route` and `chat_with_verification_escalation`.
- **Top-5 Roadmap Milestones Implemented (M75, M89, M76, M91, M78):**
  - **M75 (Delegation Isolation):** Added `backend/delegation_isolation.py` and wired strict profile-only `tools`/`skills`/`model` isolation into `archon/core/delegation.py` (`_execute_delegation`).
  - **M89 (Session Taint Guard):** Added `backend/session_taint_guard.py` (SQLite WAL) and HITL approval endpoints (`GET/POST /api/v1/guardian/taint/approvals`) in `archon/routers/kanban.py`.
  - **M76 (Kanban Verifier & Proof Gate):** Added `backend/kanban_verifier.py` (token budget check, proof-command execution, 1 auto-retry, HITL decision endpoint `POST /api/operations/kanban/tasks/{task_id}/hitl`) and wired it into `backend/operations_api.py`.
  - **M91 (Tenant-Isolated Precedent Log):** Added `backend/precedent_log.py` (strict `(tenant_id, project_id)` isolation, CRUD endpoints `/api/operations/precedents`) and prompt injection in `backend/operations_api.py`.
  - **M78 (Kanban Gantt & Dependency Graph):** Added `backend/kanban_views.py` (hybrid Gantt + longest-path dependency graph), endpoints `GET /api/operations/kanban/gantt|graph`, and frontend renderer `static/js/kanban_gantt_graph.js`.
- **Hermes Marketplace Skills & MCP Integration:** Integrated 18 skills in `.agents/skills/` (`hermes-agent`, `sdlc-review`, `simplify-code`, `claude-code`, `codex`, `kinocut`, `kinocut-repurpose`, `pay`, `patsnap-search`, `canonry`, `penthera`, `opendockit`, `seo`, `seo-audit`, `seo-geo`, `seo-technical`, `seo-schema`, `seo-content`), added `.mcp.json` (`kinocut`, `pay`, `pay-cli`, `patsnap`, `canonry`, `opendockit`), assigned skills and `mcp` tool access to specialist profiles in `agent_profiles.json`, added Roadmap Milestones **M75–M94** in `docs/system/ROADMAP_2026.md`, and documented server prerequisites in `docs/HERMES_PLUGINS_SKILLS_INTEGRATION.md`.

## [Unreleased] — 2026-11-15 (Core Audit & Hardening Fixes)

### Added
- **Context Hygiene (M73):** Context meter in the master chat footer (fill level with green/amber/red thresholds), click-to-open context panel with one-click session compaction (`POST /api/chat/compact-session`), automatic compaction hook before every chat dispatch (`auto_compact_pct`, default 85%), and the HITL-gated MCP tool `archon__compress_agent_context` for orchestrator-triggered compaction. Docs: `docs/system/CONTEXT_METER_GUIDE.md`.

### Fixed
- **Orchestration & Runtime Stability:**
  - Imported missing orchestration helpers (`project_folder_name`, `build_dossier_from_report`, `send_telegram_document`, `send_telegram_message`) in `main.py` to resolve `NameError` in synthesis wrappers, and fixed `_set_agent_profile_status` to return its `bool` result for AutoHire.
  - Fixed `UnboundLocalError` in `core_dispatcher.stream_boardroom_debate` when `use_moa=True`, prevented empty HTTP-200 OmniRoute responses from masking fallback providers, passed `full_system_prompt` (incl. memory/prefetch) to Anthropic direct calls, and used `openrouter_api_key` in the OpenRouter fallback.
  - Replaced `int(time.time() * 1000) % 100000` sub-task IDs in `archon/core/orchestration.py` with full millisecond timestamps to prevent 100s modulo collisions, and narrowed error detection to status codes / explicit error prefixes.
  - Fixed `api_provider.deploy_keys(dry_run=True)` so dry-runs no longer write `.env` files, and ensured `_cli()` returns integer exit codes.
  - Fixed `archon/routers/telegram.py` (`api_telegram_voice_relay` passing empty `datei_name`/`datei_b64` instead of FastAPI `FieldInfo` objects; secret redaction in `api_telegram_send`) and `scripts/patches/hermes_telegram_adapter.py` inbox key lookup (`emails`/`email`).
- **Routing, Memory & Context Compaction:**
  - `backend/agent_router.py`: Circuit breaker now aborts outbound LLM calls via `BudgetExceededError`; `_compress_conversation_window` preserves the task anchor before recent turns; `stream_chat_completion` now applies `AUTO_MODEL_MAP` and `gate["provider"]` (EU fallback).
  - `backend/memory_consolidator.py`: Corrected `audit_log` pruning columns (`timestamp`, `action`) with warning logging; `backend/context_compactor.py`: fixed `and` vs `or` trigger condition; `local_memory_bridge.py`: isolated explicit `session_id` history queries and chunked `DELETE ... IN (...)` eviction into 500-row batches.
- **Security, Zero-Egress & RBAC:**
  - `archon/routers/chat.py`: Enforced `safe_path_within` on `[Datei angehängt: ...]` attachments and validated `agent_id` against path traversal.
  - `archon/routers/hermes_proxy.py` & `utils/reverse_proxy.py`: Disabled HTTP redirect following (`follow_redirects=False`) in `proxy_web_ui`, HTML-escaped `url`/error output, and stripped `Authorization`, `Proxy-Authorization`, `X-Archon-Session`, and `X-Archon-Service-Token` from proxied upstream headers.
  - Enforced Zero-Egress hard-block propagation in `core_dispatcher.dispatch_to_external_agent` and gated `archon/routers/container_ops.send_prompt_to_agent` via `evaluate_and_gate_llm_dispatch`.
  - Replaced fail-open `hasattr(app_main, "require_admin")` checks in `mesh.py`, `resilience.py`, `documents.py`, `watchdog.py`, `core_settings.py`, and `inbox_tools.py` with fail-closed fallback to `archon.routers._rbac.require_admin_or_503` (and handled `request is None` cleanly in `archon/routers/auth.py`).
  - Hardened `backend/agent_rbac_jail.py` (removed leading `/` stripping via `lstrip("./")`, fail-closed on unknown roles) and sanitized `tool_name`/`skill_name`/`agent_id` in `backend/self_evolving_tooling.py` and `backend/skill_synthesizer.py`.
- **Concurrency, SQLite & Frontend:**
  - `archon/core/runtime.py`: Thread-safe SSE dispatch via `loop.call_soon_threadsafe()` and `_TICKER_LOCK` around `ticker_entries`.
  - `archon/core/delegation.py`: Closed Kanban connections in `try/finally` and spawned background execution after `commit()`; enabled `PRAGMA journal_mode=WAL;` in `archon/core/state_db.py`.
  - `static/js/watchdog_controller.js` & `static/js/chat_engine.js`: Re-enabled basket button in `finally`, added non-2xx error alert, and kept `window.currentMasterChatAttachments` in sync on clear.
  - `scripts/audit_secrets.py`: Whitelisted `tests/test_zero_egress_and_dispatch_audit.py` dummy key in `SAFE_FILE_EXCEPTIONS` for CI.
  - **Locale Parity & Legacy Cleanup:** Added missing `data-i18n` / `data-i18n-title` annotations in `system_settings_modal.html`, `log_stream_view.html`, and `index.html` with full key parity across all 11 locale JSON catalogs (`static/locales/*.json`); archived the disconnected Streamlit mock `app.py` to `_archive_legacy/app.py`.
  - **Frontend XSS & Single-SSE Consolidation:** Consolidated duplicate `/api/v1/events/stream` `EventSource` connections onto the shared `archon:sse` event bus (`operations_kanban.js` + `chat_engine.js`), added in-flight mount guards to `setOperationsTab`, enforced `http(s)/`-scheme filtering on Watchdog links, escaped dynamic attributes/quotes (`chat_engine.js`, `system_settings.js`, `watchdog_controller.js`, `static/index.html`, `operations_kanban.js`), and gated `_privacyPollingInterval` on `document.hidden`.
  - **Voyager Sandbox & Event-Loop Offloading:** Isolated `backend/self_evolving_tooling.test_in_sandbox` in a clean `TemporaryDirectory` with `python -I`, stripped host env secrets, and POSIX `rlimit` caps; offloaded `main.py` lifespan hooks to `asyncio.to_thread(...)`, and converted `core_dispatcher._TASK_SEMAPHORE` to per-loop lookup.
  - **SQLite Point-Lookups, Bounded I/O & Backend Module Wiring:** Added `_load_single_task_from_conn` in `archon/core/mission_control.py` so `mc_get_task_sqlite` and `mc_update_task_sqlite` query only the target task + links instead of loading the entire state; introduced bounded `run_io_bound` (`ThreadPoolExecutor(max_workers=4)`) in `archon/core/runtime.py` for `orchestration.py` Obsidian sync; wired XML-escaped `core_memory_manager.compile_system_prompt_injection()` and epsilon-greedy `bandit_model_router.select_best_model()` (`auto/bandit`) into `core_dispatcher.py`.
  - **Runtime-Crash-, Auth- & Pipeline-Sanierung (M59):** Fixed import/method crashes in `hr.py`, `governance.py`, `operations_autonomy.py`, `email_draft_engine.py` (`get_status_counts`), `operations_org.py`, and `memory_consolidator.py`; eliminated the remaining 9 fail-open `_require_admin` fallbacks; stopped `archon/routers/core_settings.py` from forwarding Archon `Authorization: Bearer` calls to Hermes; unified `auth.py` toggle paths and dynamic `secure` cookie flag; completed `"failed"` terminal detection in `archon/core/delegation.py`, accurate `target_status` propagation in `operations_api.py`, chat `history` + Anthropic `type == "text"` parsing + OmniRoute precedence + token usage logging in `core_dispatcher.py`/`agent_router.py`, live telemetry in `archon/routers/telemetry.py`, tenant `erp.db` lookups in `backend/speculative_prefetcher.py`, real async step execution in `backend/playbooks_engine.py`, and missing handlers in `apollo_voice_engine.py`.
  - **Event-Loop, HTTP-Pool, SQLite & Frontend-Entlastung (M57/M58):** Offloaded blocking subprocess/SQLite loops (`gateway.py`, `operations_org.py`, `skills.py`) via `asyncio.to_thread`; added pooled `httpx.AsyncClient` reuse across `core_dispatcher.py`, `hermes_proxy.py`, and `system.py`; hardened SQLite connections (`_ClosingAuthConn` in `auth_service.py`, path/PRAGMA caching in `db_paths.py`, `state_db.py`, `mission_control.py`, indexes + touch cooldown in `local_memory_bridge.py`, SQL date filter in `guardian.py`, `deque` + config cache in `async_write_batcher.py`). Removed dead `EventSource` in `skill_markt.js` and duplicate SSE stream in `mission_control_cockpit.js`, lazy-loaded `localhost:9119` iframes and secondary views in `static/index.html`, restricted `no-cache` to `/static/avatars/` in `main.py`, removed `selectionchange` icon re-scans in `agent_profiles.js`, and added debounced/`AbortController` search in `crm_studio.js`, `agent_profiles.js`, and `erp_studio.js`.
  - **Aktive Security-Middleware, Recht/Compliance & Legacy-Entkopplung (M60/M61):** Wired `enforce_egress_firewall_for_url` and `sanitize_outbound_llm_payload` (`secret_masker` + `pii_scrubber`) directly into `core_dispatcher.py` and `agent_router.py`; moved browser transcription in `frontend/src/utils/aiAudio.ts` onto server-side `POST /api/voice/transcribe` (`archon/routers/voice.py`); added full payload SHA-256 recomputation in `execution_receipt_ledger.verify_chain_integrity()`, GoBD reversion locks in `erp_manager.py`, daily § 288 BGB default interest + fee-free level 1 in `dunning_engine.py`, strict DSGVO opt-in defaults (`0`) in `crm_service.py`/`tenant_context.py`, honest `privacy_router` local labels, EU AI Act Art. 4/Art. 50 guards (`compliance_engine.py`, `eu_ai_act_inventory.py`, `chat.py`), `/api/legal/impressum` & `/api/legal/datenschutz` links (§ 5 DDG / Art. 13 DSGVO), XSS escaping in `prompt_studio.js` & `erp_studio.js`, legacy `evey-*` filtering (`guardian.py`), and `POCKETBASE_ENABLED=false` gating in `erp_manager.py`, `gdpr_compliance_engine.py`, and `settings_state.py`.
  - **Sprint-2 Härtung (Sandbox, DSGVO Voll-Export, Frontend-XSS/WCAG & Compose/Lizenzen):**
    - `views_core.py`: Enforced `safe_path_within` on `/showroom/file/delete`, `/restore`, `/purge` and `run_showroom_code` `filepath`, and isolated Python execution inside `TemporaryDirectory` with `python -I`, stripped host env secrets, and POSIX `rlimit` caps.
    - `backend/gdpr_compliance_engine.py`: Switched Art. 15 `export_subject_data` default to ungekürzte `LIMIT 500 OFFSET ?` pagination (optional `max_messages` preview still flags truncation) and Art. 17 redaction to case-insensitive `re.IGNORECASE` matching.
    - `docker-compose.yml` & `THIRD_PARTY_LICENSES.md`: Passed missing API/service/webhook/vault/PocketBase env keys (`POCKETBASE_ENABLED=false`) to `archon-os` and documented Backend Python & Frontend vendor libraries (`lucide`, `tailwind`, `marked`, `dompurify`, `chart.js`, `3d-force-graph`/`Three.js`).
    - Frontend XSS & WCAG fixes: Removed nested `<main>` in `static/index.html`, removed `maximum-scale=1.0, user-scalable=no` in `static/mobile.html`, escaped Boardroom SSE + history (`static/js/skill_markt.js`), Comm-Feed (`static/js/operations_kanban.js`), and NotebookLM (`static/index.html`) interpolations, and replaced bare `outline: none` focus suppression in `static/css/themes.css` with visible `box-shadow` focus rings.
  - **M57 Abschluss (Build-CSS, WCAG-Dialoge & ERP-i18n):**
    - `scripts/build_tailwind_css.mjs` & `static/css/tailwind.generated.css`: Precompiled Tailwind v3.4 utilities offline (`npm`/browser-JIT-free), replacing `static/js/tailwind.cdn.js` in `static/index.html` and external CDNs in `static/hermes-hud/index.html` with local static CSS/vendor assets.
    - `static/js/modal_a11y.js`, `static/index.html`, and `static/views/*.html`: Added `role="dialog" aria-modal="true"` across all 39 modals/drawers (`role="status" aria-live="polite"` on `global-loading-overlay`) with automatic `aria-labelledby`, `Tab`/`Shift+Tab` focus trap, `Escape` handling, and opener focus restoration.
    - `static/erp_studio.js` & `static/locales/*.json`: Replaced all 124 hardcoded German UI strings and static tab metadata tables with `erpT("ui.erp_studio.*", ...)` (`window.archonI18n`), synced cleanly across all 11 locale catalogs (`de`, `en`, `es`, `fr`, `it`, `ja`, `ko`, `nl`, `pt`, `ru`, `zh`).
  - **M30 First-Run Branding & M28 ERP Core Exports:**
    - `static/archon_os_logo.png`, `static/js/onboarding_wizard.js`, `static/js/customizer.js`, `backend/onboarding_wizard.py`, `archon/routers/onboarding.py`, `static/views/system_settings_modal.html`: Added the Archon OS hero logo banner above the First-Run wizard settings, added a live top-left Corner CI-Brand logo selector (3 presets + custom image upload + validated `logo_url` persistence into `company_profile` and `/api/theme`), exposed `existing_data_detected` hints so pre-configured systems can safely skip or reopen Setup via *Settings > Design*, and aligned `customizer.js` default corner logo to `/static/archon_os_logo.png`.
    - `backend/erp_manager.py`, `backend/erp_zugferd_pdf.py`, `archon/routers/erp.py`, `static/erp_studio.js`, `static/views/view_operations_erp.html`: Completed **M28 ERP Core Expansion** with EN 16931 / XRechnung 3.0 UBL-2.1 XML export (`GET /api/erp/documents/{doc_id}/xrechnung.xml`), dependency-free ZUGFeRD 2.2 / Factur-X Hybrid PDF export (`GET /api/erp/documents/{doc_id}/zugferd.pdf` embedding `factur-x.xml` + EN 16931 XMP), DATEV EXTF Buchungsstapel CSV export (`GET /api/erp/export/datev.csv`), `leitweg_id` schema/snapshot propagation, idempotent atomic inventory deduction/reversal (`stock_deducted`), and ISO 20022 `CAMT.053` / SWIFT `MT940` / Bank-`CSV` import & OPOS reconciliation (`erp_bank_transactions`, `/api/erp/bank/import`, `/api/erp/bank/transactions/{tx_id}/match`, XXE guard, SHA-256 deduplication). Removed obsolete duplicate static/view files (`static/3d-force-graph.min.js`, `static/three.min.js`, `views/view_library.py`) and updated `backend/system_dossier_generator.py` & `docs/system/ROADMAP_2026.md`.
    - **M29 Visual Form & Document Editor:** Added dependency-free ISO-18004 ECC-M EPC-QR GiroCode generator (`backend/qr_girocode.py`), refactored `backend/corporate_manager.py` with per-company persisted template layouts (`template_layouts`), DIN 5008 fold marks, company logo embedding, 6 document templates (incl. `dunning` levels 1–3), idempotent XSS-safe `{{placeholder}}` resolution, and live § 14 Abs. 4 UStG compliance verification (`validate_ustg_compliance`); added `/api/corporate/template-layout` and A4 vector-PDF export `/api/corporate/render-pdf` (`backend/erp_zugferd_pdf.build_corporate_template_pdf`) alongside upgraded editor UI (`static/views/view_corporate.html`, `static/js/corporate_controller.js`, `static/erp_studio.js`, 11 locale catalogs).
  - **Air-Gap Vendoring, Profile SSOT & GPU Micro-Effects Polish:**
    - `static/hermes-webui/` (`index.html`, `boot.js`, `ui.js`, `terminal.js`, `sw.js`): Vendored remaining `cdn.jsdelivr.net` libraries (`xterm@5.3.0`, `xterm-addon-fit`, `xterm-addon-web-links`, `prismjs@1.29.0`, `pdfjs-dist@4.9.155`, `mermaid@10.9.3`) locally under `static/hermes-webui/vendor/` for zero external CDN calls.
    - `archon/routers/hermes_config.py` & `archon/core/profiles.py`: Fixed `APP_ROOT` resolution for `agent_profiles.json` and stopped `save_all_agent_profiles` from writing redundant `roles.json` clones when mirror paths do not already exist; archived duplicate `data/live_theme_overrides.json` into `archive/live_theme_overrides.json`.
    - `static/index.html` & `static/custom.css`: Pointed favicon links to existing `/static/logo.png` and `/static/favicon.ico`, added Tailwind v4 utility polyfills, lifted blanket `* { box-shadow: none !important; }` reset, and added GPU-accelerated hover/press/dialog micro-effects with `prefers-reduced-motion` support (`tests/test_audit_fixes_batch.py`).

## [v0.5.2.1] — 2026-11-13 (Global Release Edition)

### Added
- **M31 — Complete Global English Edition (DE / EN System-Wide Parity):**
  - Full bilingual specialist roster: all **70 specialists across 8 domains** now ship with complete English and German personas, 3-stage `SOUL.md` directives (`compact` / `pro` / `full`), and international regulatory profiles (US-GAAP/IFRS, GDPR/CCPA, FDA/OSHA, ISO alongside HGB/BauGB/GoBD).
  - **832 Bilingual Parametric Prompt Templates** in `prompt_studio_catalog.json` with dynamic `en`/`de` schema and rendering support (`/api/templates/catalog?lang=en`).
  - **55 Bilingual AI Boardroom Frameworks** across 7 decision-science categories (`/api/boardroom/frameworks?lang=en`).
- **M30 — Interactive First-Run Web Setup Wizard & Onboarding (`archon/routers/onboarding.py`):**
  - Guided 4-step browser wizard (1. Company & Tenant Profile, 2. AI Providers & Live Latency Check + Zero-Egress, 3. Channels & Obsidian Vault, 4. Specialist Domain Activation) complementing `./install.sh` and `setup.ps1`.
- **M47 — "Zero-Install" Read-Only Live-Demo Mode (`ARCHON_DEMO_MODE=true`):**
  - Hardened ASGI `DemoModeMiddleware` + `docker-compose.demo.yml` for zero-risk, zero-token public showcase hosting (*"Mittelstand Muster GmbH"* pre-populated 6-phase Boardroom debate, Kanban tasks, CRM/ERP sample records, and deterministic instant chat simulation).
- **M35 & M36 — Public Launch Kit & Ecosystem Integration Pack:**
  - Added `SECURITY.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, GitHub Issue/PR templates, and `deploy/ecosystem/` manifests & migration guides (*Awesome-Selfhosted*, *Awesome-AI-Agents*, *Awesome-MCP-Servers*, CrewAI/AutoGen/Relevance AI migration).
- **M48 — Native Archon OS MCP Server (`/mcp` Gateway):**
  - Streamable HTTP (`POST /mcp`), SSE (`GET /mcp`, `/mcp/sse`), and client config helper (`GET /mcp/info`) for Claude Desktop, Cursor & VS Code with Scoped API-Keys and HITL approval gates.
- **M51 — Portable `.archonpack` Squad Blueprint Manager:**
  - Verified ZIP export/inspect/import for agent squads, 3-stage `SOUL.md`, skills, boardroom frameworks, prompt templates & n8n workflows with SHA-256 verification and Zip-Slip protection.
- **M43 — Multi-Tenant Switcher & End-to-End SQLite Isolation (Holding / GmbH / SPV):**
  - Topbar tenant switcher & isolation modal (`static/js/tenant_switcher.js`), physical per-tenant SQLite WAL DB isolation (`data/tenants/<id>/` wired across `erp.db`, `kanban.db`, `crm.db`, `contracts.db`, and `deals.db` with non-destructive primary-tenant migration), company provisioning (`POST /api/v1/tenants/companies`), and atomic per-tenant document number ranges.
- **M49 — EU AI Act Compliance Engine & 1-Click GoBD / AI Act Procedural Documentation PDF:**
  - Precision specialist risk classification across all 70 specialists (`HIGH_RISK` Annex III, `SPECIFIC_TRANSPARENCY` Art. 50, `MINIMAL_RISK` Art. 95) with cryptographic `SOUL.md` SHA-256 hashes, Art. 4 AI Literacy & Competence Register (`backend/compliance_engine.py`), mandatory guardrail checks, Operations Compliance Studio (`static/js/eu_ai_act_studio.js`), and dependency-free multi-page DIN-A4 PDF 1.4 export (`GET /api/v1/governance/compliance/verfahrensdokumentation.pdf`).
- **M56 — Archon OS Sidebar Version & GitHub Update Badge (`static/js/archon_version_badge.js`):**
  - Permanent Archon OS version bar in the bottom-left sidebar above the Hermes status strip, comparing local `config/version.json` & `HEAD` against `origin/main` on GitHub and jumping with 1 click directly to *Settings → System-Update* when an update is available.
- **M44, M52, M53 & M25 — Business Playbooks, Pre-Flight/Shadow-Mode, Epistemic Hygiene & Operations Calendar:**
  - Added 10 active + 15 catalog Business Playbooks with editor CRUD (`backend/playbooks_engine.py`), chain cost estimation & >90% Shadow-Mode graduation (`backend/shadow_mode.py`), Obsidian vault conflict/staleness scanner (`backend/epistemic_hygiene.py`), and unified Operations Calendar (`backend/operations_calendar.py`).

## [v0.5.2] — 2026-11-13 (Zero-Trust & Multi-Arch Hardening)

### Fixed & Hardened
- **Multi-Arch Docker Build (`amd64` + `arm64` / Apple Silicon):** Dynamic `TARGETARCH` Docker CLI binary resolution and standalone image packaging (`archon/`, `backend/`, `utils/`, `plugins/`, `config/`, `scripts/`, `templates/`).
- **Fresh-Clone Compose Reliability:** Removed `external: true` network blocker, resolved host port `3001` collision (`grafana` moved to `3003`), integrated `omniroute:3.8.50` into default `docker-compose.yml`, and pinned multi-arch upstream images (`nousresearch/hermes-agent:v0.23.1`, `n8nio/n8n:2.36.8`, `tecnativa/docker-socket-proxy:v0.5.0`).
- **Zero-Trust Runtime & RBAC:** Enforced non-root UID `1000` (`read_only: true`, `cap_drop: [ALL]`, no raw `docker.sock`), added global + 72-router write-block for `viewer` role, and upgraded 83 SQLite context-manager sites to deterministic handle-closing connections.
