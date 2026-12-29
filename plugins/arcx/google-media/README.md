# Google Video, Bild und Musik

**Google Flow selbst hat keine offizielle Schnittstelle.** Dieser Baustein nutzt Googles eigene Modelle über die Gemini API: Gemini Omni für Videos mit Ton, Nano Banana für Bilder und Lyria (steckt in Flow Music) für Musik. Guthaben aus einem Flow- oder Google-AI-Abo gilt dort nicht, abgerechnet wird über den API-Schlüssel.

1. In [Google AI Studio](https://aistudio.google.com) einen Schlüssel anlegen und die Abrechnung einrichten.
2. Schlüssel beim Baustein eintragen und einschalten.

| Ergebnis | Preis (Liste, 28.12.2026) |
|---|---|
| Video 360p, 720p, 1080p | etwa 0,023 $, 0,07 $, 0,104 $ je Sekunde |
| Bild 1K, 2K, 4K | 0,034 $, 0,05 $, 0,113 $ |
| Musik `clip` (30 Sekunden), `song` (ganzer Titel) | 0,04 $, 0,08 $ je Stück |

Mit `file_path` nimmt der Baustein ein Bild als Vorlage. In der EU sind Bilder von Minderjährigen dabei nicht erlaubt.

## Kosten und Sicherheit
- Jeder bezahlte Auftrag braucht deine Freigabe. Liegt der Preis über `max_cost_eur` oder über dem Budget in Archon, wird nichts gesendet.
- Der Auftrag geht genau einmal raus. Bei einem Abbruch sendet der Baustein ihn nicht von allein noch einmal.
- Deine Eingaben gehen an den Anbieter. Im strengen Datenschutz-Modus startet der Baustein nicht.
