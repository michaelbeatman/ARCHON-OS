# fal.ai

Ein Schlüssel für sehr viele Modelle verschiedener Anbieter, für Bild, Video, Ton und Musik.

1. Bei [fal.ai](https://fal.ai/dashboard/keys) Guthaben aufladen und einen Schlüssel anlegen.
2. Schlüssel beim Baustein eintragen und einschalten.
3. Auf der Modellseite den Namen kopieren und bei `model` eintragen. Weitere Eingaben des Modells, zum Beispiel Länge oder Format, kommen als JSON in `payload`: `{"duration": 5}`

Vor jedem Auftrag fragt der Baustein den Preis genau für diese Eingaben ab. Nennt fal keinen Preis, wird nichts gesendet. Höchstens zehn Dateien je Auftrag werden geladen.

Dauert es zu lange, nennt die Meldung eine Auftragsnummer. Mit der Aktion `fetch`, demselben `model` und dieser Nummer holst du das Ergebnis ohne neue Kosten.

## Kosten und Sicherheit
- Jeder bezahlte Auftrag braucht deine Freigabe. Liegt der Preis über `max_cost_eur` oder über dem Budget in Archon, wird nichts gesendet.
- Der Auftrag geht genau einmal raus. Bei einem Abbruch sendet der Baustein ihn nicht von allein noch einmal.
- Deine Eingaben gehen an den Anbieter. Im strengen Datenschutz-Modus startet der Baustein nicht.
