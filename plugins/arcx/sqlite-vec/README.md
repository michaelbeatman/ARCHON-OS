# sqlite-vec (Suche nach Bedeutung)

Liest die Texte eines Ordners ein und findet später Stellen nach ihrer Bedeutung, ganz auf deinem Rechner.

## Eingaben

- `action`: index oder search
- `path`: Ordner zum Einlesen (bei index)
- `query`: Suchfrage (bei search)
- `limit`: Anzahl Treffer

## Gut zu wissen

- CEO und Default dürfen den Baustein selbst einschalten.
- Braucht Ollama mit einem Einbettungsmodell (`ollama pull nomic-embed-text`). In den Einstellungen `server_url` auf diesen Server setzen. Die Suchdaten liegen in `data/slim_index`.
- Projektseite: https://github.com/asg017/sqlite-vec (Lizenz MIT OR Apache-2.0)
