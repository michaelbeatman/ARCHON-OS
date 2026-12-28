# Meeting-Mitschrift

Mitschrift mit Zeitangaben aus einer Aufnahme. Ohne bestätigte Einwilligung aller Teilnehmer startet der Baustein nicht. Er unterscheidet keine Sprecher.

Der Server muss lokal laufen, zum Beispiel [whisper.cpp](https://github.com/ggml-org/whisper.cpp):
`whisper-server -m models/ggml-large-v3-turbo.bin --host 0.0.0.0 --port 8080`

Andere Server mit dem OpenAI-Weg gehen auch, dann bei `server_url` die Adresse mit `/v1/audio/transcriptions` eintragen. Ist `server_url` leer, gilt `LOCAL_STT_URL`.
