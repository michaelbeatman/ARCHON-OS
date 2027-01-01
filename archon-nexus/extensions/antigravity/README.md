# Antigravity

Gibt einen Auftrag an die Antigravity CLI (`agy`) auf deinem Rechner und liefert die Antwort.

## Einrichten

1. `agy` installieren und einmal starten, um dich bei Google anzumelden.
2. In der `.env` `ARCHON_HOST_ANTIGRAVITY=1` setzen.
3. Den Host-Updater (neu) starten.
4. Den Baustein einschalten.

## Gut zu wissen

- Jeder Lauf braucht deine Freigabe. Der Auftrag geht an Google, im strengen Datenschutz-Modus ist der Baustein gesperrt.
- `agy` arbeitet im Ordner `Archon-Antigravity` in deinem Benutzerordner, mit `--sandbox`. Schritte, die eine Freigabe bräuchten, lässt es aus.
- Was du in den Einstellungen von `agy` selbst dauerhaft erlaubt hast, gilt auch hier.
- Anleitung: https://antigravity.google/docs/cli/headless/
