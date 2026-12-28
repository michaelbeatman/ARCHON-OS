# sevDesk

Liest Kontakte und Rechnungen und legt Entwürfe an. Voraussetzung ist die Buchhaltung 2.0 von sevDesk.

## Einrichten
1. In sevDesk unter Einstellungen, Benutzer den API-Token kopieren.
2. Token beim Baustein eintragen und den Baustein einschalten.

## Aktionen
| Aktion | Wirkung | Eingaben |
|---|---|---|
| `list_contacts` | Kontakte suchen | `search`, `limit` |
| `list_invoices` | Rechnungen | `search` = Rechnungsnummer, `status` = Entwurf, offen oder bezahlt |
| `get_invoice_pdf` | Rechnung als PDF speichern, ohne sie als versendet zu markieren | `record_id` |
| `create_contact` | Firma als Kunde anlegen | `payload`: `{"name": "Muster GmbH"}` |
| `create_invoice_draft` | Rechnungsentwurf | `payload`, siehe unten |

## Rechnungsentwurf
Unter `payload`:
```json
{"contact_id": 123, "tax_rule": 1, "items": [{"name": "Beratung", "quantity": 2, "price_net": 90, "tax_rate": 19}]}
```
`tax_rule` ist 1 (umsatzsteuerpflichtig, 0, 7 oder 19 %) oder 11 (Kleinunternehmer, 0 %). Ansprechpartner ist der erste Benutzer deines Kontos, das Land ist Deutschland. Es entsteht immer ein Entwurf.

## Sicherheit
- Lesen läuft ohne Freigabe. Vor jedem Schreiben hält Archon an und zeigt dir die Angaben.
- Dein Schlüssel geht nur an `my.sevdesk.de`. Weiterleitungen folgt der Baustein nicht.
- Schreiben wird nie automatisch wiederholt. Bleibt unklar, ob etwas angekommen ist, sagt es die Meldung.
- `dry_run` auf `true` prüft nur die Eingaben und sendet nichts. Die Meldung sagt das auch.
- Im strengen Datenschutz-Modus startet der Baustein nicht.

## Stand der Prüfung
Gebaut nach der öffentlichen Beschreibung des Anbieters und mit nachgestellten Antworten getestet. **Mit einem echten Konto noch nicht geprüft.** Beginne deshalb mit `list_contacts`.
