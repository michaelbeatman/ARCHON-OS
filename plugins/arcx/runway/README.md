# Runway

Erzeugt Videos aus einer Beschreibung oder aus einem Startbild.

1. Im [Entwicklerportal von Runway](https://dev.runwayml.com) eine Organisation anlegen, Guthaben aufladen und einen Schlüssel erzeugen. Dieses Guthaben ist vom normalen Runway-Abo getrennt.
2. Schlüssel beim Baustein eintragen und einschalten.

Vor jedem Auftrag fragt der Baustein den Preis bei Runway ab. Am 28.12.2026 waren es 0,12 $ je Sekunde für Gen-4.5 und 0,05 $ für Gen-4 Turbo.

Dauert es zu lange, nennt die Meldung eine Auftragsnummer. Mit der Aktion `fetch` und dieser Nummer holst du das Video ohne neue Kosten.

## Kosten und Sicherheit
- Jeder bezahlte Auftrag braucht deine Freigabe. Liegt der Preis über `max_cost_eur` oder über dem Budget in Archon, wird nichts gesendet.
- Der Auftrag geht genau einmal raus. Bei einem Abbruch sendet der Baustein ihn nicht von allein noch einmal.
- Deine Eingaben gehen an den Anbieter. Im strengen Datenschutz-Modus startet der Baustein nicht.
