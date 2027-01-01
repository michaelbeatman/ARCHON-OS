# DuckDB (Tabellen auswerten)

Wertet CSV-, JSON- und Parquet-Dateien mit SQL aus, ohne Datenbankserver. Die Datei heißt in der Abfrage „daten“.

## Eingaben

- `file_path`: CSV, TSV, JSON oder Parquet aus einem freigegebenen Ordner
- `query`: SQL-Abfrage auf die Tabelle daten

## Gut zu wissen

- CEO und Default dürfen den Baustein selbst einschalten.
- Beim ersten Lauf lädt Archon das Programm von PyPI, mit festen Versionen und Prüfsummen, nach `data/tools/duckdb`.
- Im strengen Datenschutz-Modus wird nichts heruntergeladen.
- Projektseite: https://github.com/duckdb/duckdb (Lizenz MIT)
