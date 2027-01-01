# Codex

Codex von OpenAI bearbeitet einen Ordner nach deinem Auftrag und liefert eine Antwort und einen Patch. Dein Original bleibt unverändert, Codex arbeitet an einer Kopie.

## Einmal einrichten
1. In der `.env` neben `docker-compose.yml` die Zeile `ARCHON_WITH_CODEX=1` eintragen und das Image neu bauen. Ohne Docker: `npm install -g @openai/codex@0.180.0` (unter Windows ohne Docker nicht geprüft).
2. Anmelden: `docker exec -it ARCHON-OS sh -c 'mkdir -p "$CODEX_HOME" && codex login --device-auth'`. Den angezeigten Link im Browser öffnen und den Code eingeben.

Du meldest dich direkt bei OpenAI an. Codex legt die Anmeldung unter `data/codex` ab, Archon liest sie nicht. Eine Sicherung des Datenordners enthält sie mit. Abmelden: `docker exec -it ARCHON-OS codex logout`.

## So benutzt du den Baustein
1. Im Workflow-Planer unter **ARCX & Tools** den Baustein **Codex** auf die Fläche ziehen.
2. Auftrag, Ordner und Kostengrenze eintragen. Modell leer lassen bedeutet `gpt-6.2-sol`.
3. Workflow starten. Archon hält vor dem Baustein an und zeigt dir Auftrag, Ordner und Grenze zur Freigabe.
4. Das Ergebnis liegt im Ergebnisordner: `aenderungen.patch` und die geänderten Dateien unter `dateien/`.

**Aus dem Chat:** Schreib deinem Agenten zum Beispiel „Lass Codex im Ordner app den Fehler beheben“. Er legt den Auftrag an, gestartet wird erst nach deiner Freigabe unter „Human Interaction“. Ohne Angabe liegt die Grenze bei 0,50 €, mehr als 5 € gehen aus dem Chat nicht. Einen neuen Ordner legt Archon nach der Freigabe an, wenn du den vollen Pfad nennst. Dateien, die Archon nicht lesen darf, bleiben außen vor und stehen im Ergebnis.

**Änderungen übernehmen:** Unter **Workflows › Läufe** den Lauf öffnen, „Änderungen ansehen“ und dann „Übernehmen“ klicken. Die alten Fassungen liegen danach im Ergebnisordner unter `vorher/`. Hat sich eine betroffene Datei seit dem Lauf geändert, wird nichts übernommen.

## Kosten
- **Mit ChatGPT-Abo:** Der Lauf zählt auf die Grenzen deines Abos und wird in Archon mit 0 € gebucht. Die Kostengrenze gilt als Gegenwert nach OpenAIs Preisliste. Zugekaufte Credits kann Codex danach verbrauchen, Archon sieht das nicht.
- **Mit OpenAI-Schlüssel:** Der Lauf kostet Geld. Archon reserviert die Grenze im Budget und bucht danach den Verbrauch nach OpenAIs Preisliste vom 27.12.2026. Codex nennt nur Tokens, keinen Preis.
- Archon prüft die Grenze nach jedem Schritt und beendet Codex, wenn sie erreicht ist. Der letzte Modellaufruf kann sie überschreiten. Bei einem Abbruch kann ein noch laufender Aufruf in der Abrechnung fehlen.
- Erlaubt sind nur Modelle mit bekanntem Preis. Die Liste steht in `backend/arcx_harness_codex.py`.

## Was Codex darf
- Textdateien in der Kopie lesen, durchsuchen, schreiben und löschen. Keine Befehle, keine Websuche, keine weiteren Werkzeuge. `AGENTS.md` lädt Codex hier nicht von selbst.
- `.env`-Dateien, Schlüssel, `.git`, Verknüpfungen und eigene Agenten-Konfigurationen werden nicht mitkopiert.
- Erlaubt sind Archons Projektordner und die Ordner aus `ARCHON_FILE_ROOTS`.
- Der Inhalt der gelesenen Dateien geht an OpenAI. Im strengen Datenschutz-Modus startet der Baustein nicht.
- Das Protokoll des Laufs löscht Archon nach dem Ende.
