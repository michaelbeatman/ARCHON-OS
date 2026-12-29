# Blood Browser

[Blood Browser](https://github.com/context-dot-dev/blood-browser) von Context.dev (MIT) ist ein sehr kleiner Browser ohne Fenster. Der Baustein liest damit öffentliche Webseiten, auch solche, die erst durch JavaScript entstehen. Er liefert Text, Links, ein Bildschirmfoto oder ein PDF.

## Einrichten

Blood Browser läuft in einem eigenen, abgeschotteten Container. In PowerShell, mit einem selbst ausgedachten Schlüssel:

```
docker run -d --name blood-browser --init --restart unless-stopped --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges --memory 2g -p 127.0.0.1:9223:9222 -e BLOOD_BROWSER_TOKEN=dein-schluessel ghcr.io/context-dot-dev/blood-browser:0.1.12@sha256:1d8e3f849b9ca9ddcb95c807407d36bb5f43827882994cc927a88b56e2220a71 api
```

Denselben Schlüssel beim Baustein eintragen und einschalten.

## Gut zu wissen

- Der Baustein liest nur. Er klickt nicht, füllt nichts aus und meldet sich nirgends an.
- Adressen im eigenen Netz sperren Archon und der Browser. Den Zusatz `--allow-private-networks` nicht verwenden.
- Im strengen Datenschutz-Modus ruft er nichts ab.
- Das Programm ist sehr neu und wurde noch nicht von außen auf Sicherheit geprüft. Deshalb der eigene Container ohne Zugriff auf deine Dateien.
- Seiten, die Programme aussperren, sperren auch ihn aus.
