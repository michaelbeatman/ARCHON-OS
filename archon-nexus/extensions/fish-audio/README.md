# Fish Audio

Erzeugt eine Sprecherstimme als MP3. Preis nach Liste vom Oktober 2026: 15 $ je Million Bytes, das sind etwa 0,015 $ für 1.000 Zeichen.

1. Bei [fish.audio](https://fish.audio) einen API-Schlüssel anlegen und Guthaben aufladen.
2. Schlüssel eintragen, Baustein einschalten.
3. Für eine bestimmte Stimme ihre Kennung bei `voice_id` eintragen. Fremde Stimmen nur mit Zustimmung der Person nutzen.

## Kosten und Sicherheit
- Jeder bezahlte Auftrag braucht deine Freigabe. Liegt der Preis über `max_cost_eur` oder über dem Budget in Archon, wird nichts gesendet.
- Der Auftrag geht genau einmal raus. Bei einem Abbruch sendet der Baustein ihn nicht von allein noch einmal.
- Deine Eingaben gehen an den Anbieter. Im strengen Datenschutz-Modus startet der Baustein nicht.
