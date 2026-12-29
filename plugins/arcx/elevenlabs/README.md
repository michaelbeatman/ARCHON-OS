# ElevenLabs

Erzeugt Sprecherstimmen, Geräusche und Musik als MP3.

1. Bei ElevenLabs unter **Developers, API Keys** einen Schlüssel anlegen. Er braucht die Rechte Text to Speech, Sound Effects, Music und Voices (lesen).
2. Schlüssel beim Baustein eintragen und einschalten.
3. Einmal die Aktion `list_voices` laufen lassen und die `voice_id` deiner Stimme übernehmen.

| Aktion | Preis (Liste, 28.12.2026) |
|---|---|
| `speech` mit eleven_v4, eleven_v3, eleven_multilingual_v2 | 0,08 $ je 1.000 Zeichen |
| `speech` mit eleven_v4_turbo, eleven_flash_v2_5 | 0,04 $ je 1.000 Zeichen |
| `sound` | 0,12 $ je Minute |
| `music` | 0,15 $ je Minute |

ElevenLabs nennt vorab keinen Preis. Archon rechnet mit dieser Liste, dein Tarif kann davon abweichen.

## Kosten und Sicherheit
- Jeder bezahlte Auftrag braucht deine Freigabe. Liegt der Preis über `max_cost_eur` oder über dem Budget in Archon, wird nichts gesendet.
- Der Auftrag geht genau einmal raus. Bei einem Abbruch sendet der Baustein ihn nicht von allein noch einmal.
- Deine Eingaben gehen an den Anbieter. Im strengen Datenschutz-Modus startet der Baustein nicht.
