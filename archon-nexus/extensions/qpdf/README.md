# qpdf (PDF teilen und verbinden)

Zeigt Seitenzahl, verbindet, teilt und entsperrt PDFs. Das Original bleibt unverändert.

## Eingaben

- `file_path`: PDF
- `action`: info, merge, split oder decrypt
- `second_path`: Zweites PDF für merge
- `pages`: Seiten für split, z. B. 2-5
- `password`: Passwort einer gesperrten PDF

## Gut zu wissen

- CEO und Default dürfen den Baustein selbst einschalten.
- Nutzt qpdf über das Python-Paket pikepdf.
- Projektseite: https://github.com/pikepdf/pikepdf (Lizenz MPL-2.0 AND Apache-2.0)
