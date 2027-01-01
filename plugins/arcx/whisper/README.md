# whisper.cpp (Sprache zu Text)

Schreibt Gesprochenes aus Ton- und Videodateien mit, ganz auf deinem Rechner. Braucht eine ggml-Modelldatei.

## Eingaben

- `file_path`: Ton- oder Videodatei
- `language`: Sprache, z. B. de oder en

## Gut zu wissen

- CEO und Default dürfen den Baustein selbst einschalten.
- Beim ersten Lauf lädt Archon das Programm mit festen Prüfsummen nach `data/tools/whisper`. Im strengen Datenschutz-Modus wird nichts heruntergeladen.
- In den Einstellungen `model_path` auf die Modelldatei in einem freigegebenen Ordner setzen. Archon lädt keine Modelle.
- Projektseite: https://github.com/ggml-org/whisper.cpp (Lizenz MIT)
