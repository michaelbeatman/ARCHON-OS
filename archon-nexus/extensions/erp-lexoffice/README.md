# Lexware Office (früher lexoffice)

Liest Kontakte und Belege und legt Entwürfe an.

## Einrichten
1. In Lexware Office einen API-Schlüssel anlegen: https://app.lexware.de/addons/public-api. Der Tarif muss die Public API enthalten.
2. Schlüssel beim Baustein eintragen und den Baustein einschalten.

## Aktionen
| Aktion | Wirkung | Eingaben |
|---|---|---|
| `list_contacts` | Kontakte suchen | `search` (Name oder E-Mail, ab 3 Zeichen), `limit` |
| `list_vouchers` | Belege, neueste zuerst | `search` = Belegart wie `invoice`, `status` wie `open` oder `overdue` |
| `get_invoice_pdf` | Rechnung als PDF speichern | `record_id` |
| `create_contact` | Firma als Kunde anlegen | `payload`: `{"name": "Muster GmbH", "email": "…"}` |
| `create_invoice_draft` | Rechnungsentwurf | `payload`, siehe unten |
| `upload_voucher` | Beleg hochladen (PDF, JPG, PNG, XML bis 5 MB) | `file_path` |

## Rechnungsentwurf
Unter `payload`:
```json
{"contact_id": "ID aus list_contacts", "items": [{"name": "Beratung", "quantity": 2, "price_net": 90, "tax_rate": 19}]}
```
Statt `contact_id` geht auch `name` für eine Adresse ohne Kontakt. Es entsteht immer ein Entwurf. Leistungsdatum ergänzen, festschreiben und versenden machst du in Lexware Office.

## Sicherheit
- Lesen läuft ohne Freigabe. Vor jedem Schreiben hält Archon an und zeigt dir die Angaben.
- Dein Schlüssel geht nur an `api.lexware.io`. Weiterleitungen folgt der Baustein nicht.
- Schreiben wird nie automatisch wiederholt. Bleibt unklar, ob etwas angekommen ist, sagt es die Meldung.
- `dry_run` auf `true` prüft nur die Eingaben und sendet nichts. Die Meldung sagt das auch.
- Im strengen Datenschutz-Modus startet der Baustein nicht.

## Stand der Prüfung
Gebaut nach der öffentlichen Beschreibung des Anbieters und mit nachgestellten Antworten getestet. **Mit einem echten Konto noch nicht geprüft.** Beginne deshalb mit `list_contacts`.
