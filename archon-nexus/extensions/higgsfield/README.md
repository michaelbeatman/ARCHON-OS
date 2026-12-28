# Higgsfield

Erzeugt aus einer Beschreibung ein Video mit Kling 4.5 Preview über Higgsfields offizielle API und legt es als MP4 ab. Folgeschritte finden den Pfad unter `video_path`.

## Einmal einrichten
1. In der [Higgsfield Console](https://console.higgsfield.ai) Guthaben aufladen und einen Schlüssel anlegen.
2. Beim Baustein **Higgsfield** Key-ID und Secret eintragen und den Baustein einschalten.

**Wichtig:** Die API rechnet über ein Guthaben ab, das du in der Console auflädst. Dass Credits aus einem Higgsfield-Abo dort gelten, steht in Higgsfields Anleitung nicht. Plane also mit eigenem Guthaben. Higgsfields Kommandozeile nutzt die Credits, meldet sich aber nur über einen Browser auf demselben Gerät an und nennt Preise in Credits statt in Geld. Deshalb nutzt dieser Baustein die API.

## So benutzt du den Baustein
1. Im Workflow-Planer unter **ARCX & Tools** den Baustein **Higgsfield** auf die Fläche ziehen.
2. Beschreibung, Länge (3 bis 45 Sekunden), Format, Auflösung und Kostengrenze eintragen.
3. Workflow starten. Archon hält vor dem Baustein an und zeigt dir die Angaben zur Freigabe.

## Kosten
Listenpreis am 27.12.2026, je Sekunde Video:

| Auflösung | Preis | 5 Sekunden |
|---|---|---|
| 480p (Entwurf) | 0,049 $ | 0,25 $ |
| 1080p | 0,197 $ | 0,99 $ |

- Vor jedem Auftrag fragt der Baustein den Preis bei Higgsfield ab. Liegt er über deiner Kostengrenze oder über dem Budget in Archon, wird nichts gesendet.
- Fehlgeschlagene und abgelehnte Videos kosten nichts.
- Dauert es zu lange, nennt die Meldung eine Auftragsnummer. Trage sie unter `request_id` ein, dann holt der Baustein das fertige Video ohne neue Kosten. Higgsfield bewahrt Videos 7 Tage auf.

Die Beschreibung geht an Higgsfield. Im strengen Datenschutz-Modus startet der Baustein nicht.
