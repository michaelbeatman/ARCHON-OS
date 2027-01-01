# ast-grep (Code durchsuchen)

Findet Stellen im Code nach ihrem Aufbau. Ändert nichts.

## Eingaben

- `pattern`: Codemuster, z. B. print($A)
- `path`: Datei oder Ordner
- `language`: z. B. python, ts, rust

## Gut zu wissen

- CEO und Default dürfen den Baustein selbst einschalten.
- Beim ersten Lauf lädt Archon das Programm von PyPI, mit festen Versionen und Prüfsummen, nach `data/tools/ast-grep`.
- Im strengen Datenschutz-Modus wird nichts heruntergeladen.
- Projektseite: https://github.com/ast-grep/ast-grep (Lizenz MIT)
