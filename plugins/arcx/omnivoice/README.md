# OmniVoice Sprachausgabe

Start auf dem eigenen Rechner: `pip install omnivoice-server`, dann `omnivoice-server --host 0.0.0.0` (Port 8880). Eine Grafikkarte ist empfohlen.

Mit einer Stimmprobe spricht OmniVoice in dieser Stimme. Dafür muss die Person zugestimmt haben und `voice_consent` auf „ja“ stehen.

## VoiceStudio

[VoiceStudio](https://github.com/debpalash/VoiceStudio) ist die Variante mit Oberfläche (AGPL-3.0, läuft auch ohne Grafikkarte, dann langsam). Die mitgelieferten OmniVoice-Stimmen sind nur für nicht-kommerzielle Nutzung frei (CC-BY-NC).

```
docker run -d --name voicestudio -p 127.0.0.1:3900:3900 -e OMNIVOICE_API_KEY=dein-schluessel -e OMNIVOICE_DATA_DIR=/app/omnivoice_data -v voicestudio-data:/app/omnivoice_data ghcr.io/debpalash/voicestudio:stable
```

1. `server_url` auf `http://host.docker.internal:3900` stellen und denselben Schlüssel beim Baustein eintragen.
2. Die Stimme in VoiceStudio unter `http://localhost:3900` anlegen und ihren Namen bei `voice` eintragen, sonst `default`.

Eine Stimmprobe direkt aus Archon geht mit VoiceStudio nicht. Ein Text darf dort höchstens 4.096 Zeichen haben.
