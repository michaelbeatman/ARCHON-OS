# restic (Sicherung)

Sichert einen Ordner verschlüsselt. Kann nichts löschen und nichts zurückschreiben.

## Eingaben

- `action`: snapshots, backup, check oder init
- `path`: Ordner (bei backup)

## Gut zu wissen

- CEO und Default dürfen den Baustein selbst einschalten.
- In den Einstellungen `repository` auf einen lokalen Ordner setzen und das Passwort `ARCX_RESTIC_PASSWORD` hinterlegen. Ohne das Passwort ist die Sicherung nicht wiederherstellbar. Wiederherstellen machst du selbst mit restic.
- Projektseite: https://github.com/restic/restic (Lizenz BSD-2-Clause)
