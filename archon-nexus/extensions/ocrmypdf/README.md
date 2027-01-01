# OCRmyPDF (Scans durchsuchbar)

Macht aus gescannten PDFs und Bildern ein durchsuchbares PDF und liefert den Text.

## Eingaben

- `file_path`: PDF oder Bild
- `language`: deu, eng oder deu+eng

## Gut zu wissen

- CEO und Default dürfen den Baustein selbst einschalten.
- Braucht Tesseract und Ghostscript. Beides steckt im Docker-Image, wenn es mit `ARCHON_WITH_SLIM_TOOLS=1` gebaut wurde.
- Projektseite: https://github.com/ocrmypdf/OCRmyPDF (Lizenz MPL-2.0)
