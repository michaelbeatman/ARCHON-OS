# Suche auf X

Sucht über die offizielle Schnittstelle von X nach Beiträgen der letzten sieben Tage. Das Ergebnis enthält Datum, Likes, Text und Link.

1. In der [Entwicklerkonsole von X](https://console.x.com) eine App anlegen und Guthaben aufladen. Ein Abo ist nicht nötig.
2. Den Bearer Token beim Baustein eintragen und einschalten.

X berechnet 0,005 $ je gelesenem Beitrag (Liste, 29.12.2026), also 0,05 $ für zehn. Archon bucht immer die angefragte Anzahl. Liefert X weniger, war es billiger.

Für YouTube-Kanäle und RSS gibt es den kostenlosen Feed-Leser. **Reddit geht nicht:** Reddit hat seine Feeds am 13.11.2026 abgeschaltet, neue Zugänge gibt es nicht mehr.

## Kosten und Sicherheit
- Jeder bezahlte Auftrag braucht deine Freigabe. Liegt der Preis über `max_cost_eur` oder über dem Budget in Archon, wird nichts gesendet.
- Der Auftrag geht genau einmal raus. Bei einem Abbruch sendet der Baustein ihn nicht von allein noch einmal.
- Deine Eingaben gehen an den Anbieter. Im strengen Datenschutz-Modus startet der Baustein nicht.
