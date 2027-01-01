# OpenCode

OpenCode bearbeitet einen Ordner nach deinem Auftrag und liefert eine Antwort und einen Patch. Dein Original bleibt unverändert, OpenCode arbeitet an einer Kopie.

## So benutzt du den Baustein
1. Im Workflow-Planer unter **ARCX & Tools** den Baustein **OpenCode** auf die Fläche ziehen.
2. Auftrag, Ordner und Kostengrenze eintragen.
3. Workflow starten. Archon hält vor dem Baustein an und zeigt dir Auftrag, Ordner und Grenze zur Freigabe.
4. Das Ergebnis liegt im Ergebnisordner: `aenderungen.patch` und die geänderten Dateien unter `dateien/`.

Folgeschritte lesen das Ergebnis mit `{{upstream.<schritt>.content}}` und `{{upstream.<schritt>.patch}}`.

**Aus dem Chat:** Schreib deinem Agenten zum Beispiel „Lass OpenCode im Ordner app den Fehler beheben“. Er legt den Auftrag an, gestartet wird erst nach deiner Freigabe unter „Human Interaction“. Ohne Angabe liegt die Grenze bei 0,50 €, mehr als 5 € gehen aus dem Chat nicht. Einen neuen Ordner legt Archon nach der Freigabe an, wenn du den vollen Pfad nennst. Dateien, die Archon nicht lesen darf, bleiben außen vor und stehen im Ergebnis.

**Änderungen übernehmen:** Unter **Workflows › Läufe** den Lauf öffnen, „Änderungen ansehen“ und dann „Übernehmen“ klicken. Die alten Fassungen liegen danach im Ergebnisordner unter `vorher/`. Hat sich eine betroffene Datei seit dem Lauf geändert, wird nichts übernommen.

## Was OpenCode darf
- Lesen, Suchen und Schreiben in der Kopie. Keine Befehle, kein Internet, keine Unteragenten.
- `.env`-Dateien, Schlüssel, `.git`, Verknüpfungen und eigene Agenten-Konfigurationen werden nicht mitkopiert.
- Erlaubt sind Archons Projektordner und die Ordner aus `ARCHON_FILE_ROOTS`.
- Der Inhalt der gelesenen Dateien geht an das gewählte Modell. Im strengen Datenschutz-Modus startet der Baustein nicht.

## Kosten
OpenCode nutzt Archons Modell-Zugang (OmniRoute), keine eigene Anmeldung und kein Abo. Der Betrag wird vor dem Start im Budget des Agenten reserviert und danach mit dem echten Verbrauch gebucht. Ist die Grenze erreicht, beendet Archon das Programm. Gemessen wird nach jedem Modellaufruf, der letzte Aufruf kann die Grenze also leicht überschreiten. Beim Modell `auto` kennt Archon den genauen Preis nicht und rechnet mit einem Schätzwert.

## Installation
Im Docker-Image ist OpenCode 1.19.6 enthalten (abschaltbar mit dem Build-Argument `ARCHON_WITH_OPENCODE=0`). Ohne Docker: `npm install -g opencode-ai@1.19.6`.
