# llama.cpp (Sprachmodell lokal)

Beantwortet einen Auftrag mit einem Sprachmodell auf deinem Rechner, ohne Kosten. Braucht eine GGUF-Modelldatei.

## Eingaben

- `prompt`: Auftrag an das Modell

## Gut zu wissen

- CEO und Default dürfen den Baustein selbst einschalten.
- Das Programm steckt im Docker-Image, wenn es mit `ARCHON_WITH_SLIM_TOOLS=1` gebaut wurde.
- In den Einstellungen `model_path` auf die Modelldatei in einem freigegebenen Ordner setzen. Archon lädt keine Modelle.
- Projektseite: https://github.com/ggml-org/llama.cpp (Lizenz MIT)
