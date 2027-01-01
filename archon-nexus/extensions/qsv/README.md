# qsv (große CSV-Tabellen)

Wertet große CSV-Dateien aus: Kennzahlen, Spalten, Zeilenzahl, Häufigkeiten.

## Eingaben

- `file_path`: CSV-Datei
- `command`: stats, headers, count, frequency oder slice
- `column`: Spalte für frequency

## Gut zu wissen

- CEO und Default dürfen den Baustein selbst einschalten.
- Das Programm steckt im Docker-Image, wenn es mit `ARCHON_WITH_SLIM_TOOLS=1` gebaut wurde.
- Projektseite: https://github.com/dathere/qsv (Lizenz Unlicense OR MIT)
