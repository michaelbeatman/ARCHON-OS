# Animiertes Video (HyperFrames)

[HyperFrames](https://github.com/heygen-com/hyperframes) von HeyGen (Apache-2.0) macht aus Webseiten Videos. Der Baustein baut die Seite aus deinem Text und lässt sie rendern. Das Ergebnis ist ein MP4 ohne Ton. Mit **Kurzvideo zusammensetzen** kommen Stimme und Musik dazu.

## Einrichten

Auf dem Rechner müssen Node.js ab Version 22 und ffmpeg installiert sein. In einem leeren Ordner:

```
npm init -y
npm install @hyperframes/producer
```

Dort eine Datei `start.mjs` anlegen:

```js
import { startServer } from "@hyperframes/producer/server";
startServer({ port: 9847, authToken: "dein-schluessel" });
```

Starten mit `node start.mjs`, denselben Schlüssel beim Baustein eintragen, einschalten. Beim ersten Mal lädt npm einen eigenen Chrome (etwa 200 MB).

## Gut zu wissen

- Farben stehen in den Einstellungen (`background`, `text_color`, `accent`).
- 12 Sekunden Video brauchten im Test rund 20 Sekunden.
- Höchstens 12 Bilder und drei Minuten.
- Fertiges HTML nimmt der Baustein nicht an, weil der Server es in einem echten Browser ausführt.
