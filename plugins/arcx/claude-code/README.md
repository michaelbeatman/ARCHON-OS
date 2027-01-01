# Claude Code

Claude Code bearbeitet einen Ordner nach deinem Auftrag und liefert eine Antwort und einen Patch. Dein Original bleibt unverändert, Claude Code arbeitet an einer Kopie.

## Einmal einrichten
1. In der `.env` neben `docker-compose.yml` die Zeile `ARCHON_WITH_CLAUDE_CODE=1` eintragen und das Image neu bauen. Ohne Docker: `npm install -g @anthropic-ai/claude-code@2.1.358`.
2. Anmelden: `docker exec -it ARCHON-OS claude auth login`. Den angezeigten Link im Browser öffnen, zustimmen und den Code ins Terminal kopieren. Ohne Docker zeigt Archon beim ersten Start den passenden Befehl.

Du meldest dich direkt bei Anthropic an. Claude Code legt die Anmeldung in seinem eigenen Ordner unter `data/claude-code` ab, Archon liest sie nicht. Eine Sicherung des Datenordners enthält sie mit. Abmelden: `docker exec -it ARCHON-OS claude auth logout`.

## So benutzt du den Baustein
1. Im Workflow-Planer unter **ARCX & Tools** den Baustein **Claude Code** auf die Fläche ziehen.
2. Auftrag, Ordner und Kostengrenze eintragen. Modell: `sonnet` oder `opus`, leer bedeutet `sonnet`.
3. Workflow starten. Archon hält vor dem Baustein an und zeigt dir Auftrag, Ordner und Grenze zur Freigabe.
4. Das Ergebnis liegt im Ergebnisordner: `aenderungen.patch` und die geänderten Dateien unter `dateien/`.

**Aus dem Chat:** Schreib deinem Agenten zum Beispiel „Lass Claude Code im Ordner app den Fehler beheben“. Er legt den Auftrag an, gestartet wird erst nach deiner Freigabe unter „Human Interaction“. Ohne Angabe liegt die Grenze bei 0,50 €, mehr als 5 € gehen aus dem Chat nicht. Einen neuen Ordner legt Archon nach der Freigabe an, wenn du den vollen Pfad nennst. Dateien, die Archon nicht lesen darf, bleiben außen vor und stehen im Ergebnis.

**Änderungen übernehmen:** Unter **Workflows › Läufe** den Lauf öffnen, „Änderungen ansehen“ und dann „Übernehmen“ klicken. Die alten Fassungen liegen danach im Ergebnisordner unter `vorher/`. Hat sich eine betroffene Datei seit dem Lauf geändert, wird nichts übernommen.

## Kosten
- **Mit Abo:** Der Lauf zählt auf die Grenzen deines Abos und wird in Archon mit 0 € gebucht. Die Kostengrenze gilt als Gegenwert nach Anthropics Preisliste. Hast du bei Anthropic zusätzliche bezahlte Nutzung eingeschaltet, kann sie anfallen. Archon sieht das nicht.
- **Mit Anthropic-Konto** (`claude auth login --console`): Der Lauf kostet Geld. Archon reserviert die Grenze im Budget und bucht danach, was Claude Code meldet.
- Claude Code hält die Grenze selbst ein und prüft nach jedem Modellaufruf. Der letzte Aufruf kann sie leicht überschreiten.

## Was Claude Code darf
- Lesen, Suchen und Schreiben in der Kopie. Keine Befehle, kein Internet, keine weiteren Werkzeuge.
- `.env`-Dateien, Schlüssel, `.git`, Verknüpfungen und eigene Agenten-Konfigurationen werden nicht mitkopiert. Projektregeln aus `CLAUDE.md` lädt Claude Code hier nicht von selbst.
- Erlaubt sind Archons Projektordner und die Ordner aus `ARCHON_FILE_ROOTS`.
- Der Inhalt der gelesenen Dateien geht an Anthropic. Im strengen Datenschutz-Modus startet der Baustein nicht.

## Regeln von Anthropic
Jeder nutzt seine eigene Anmeldung. Ein Image mit Claude Code darfst du nur nach Anthropics Commercial Terms weitergeben ([Regeln](https://code.claude.com/docs/en/legal-and-compliance)).
