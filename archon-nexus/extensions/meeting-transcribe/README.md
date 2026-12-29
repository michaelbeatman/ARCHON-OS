# Meeting-Mitschrift

Mitschrift mit Zeitangaben aus einer Aufnahme. Ohne bestätigte Einwilligung aller Teilnehmer startet der Baustein nicht.

## Mit Sprechern

Dafür braucht es einen Server mit Sprechererkennung, zum Beispiel [docker-whisper](https://github.com/hwdsl2/docker-whisper) (MIT, läuft ohne Grafikkarte):

```
docker run --name whisper -d -p 127.0.0.1:9000:9000 -v whisper-data:/var/lib/whisper -e WHISPER_MODEL=small -e WHISPER_DIARIZATION=true hwdsl2/whisper-server
```

Bei `server_url` dann `http://host.docker.internal:9000/v1/audio/transcriptions` eintragen. Das Modell `small` braucht etwa 1,5 GB Arbeitsspeicher, `large-v3-turbo` etwa 6 GB. In der Mitschrift stehen „Sprecher 1“, „Sprecher 2“ und so weiter, Namen kennt das Programm nicht.

## Ohne Sprecher

Der Server muss lokal laufen, zum Beispiel [whisper.cpp](https://github.com/ggml-org/whisper.cpp):
`whisper-server -m models/ggml-large-v3-turbo.bin --host 0.0.0.0 --port 8080`

Andere Server mit dem OpenAI-Weg gehen auch, dann bei `server_url` die Adresse mit `/v1/audio/transcriptions` eintragen. Ist `server_url` leer, gilt `LOCAL_STT_URL`.
