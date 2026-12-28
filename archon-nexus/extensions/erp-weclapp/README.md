# weclapp

Liest Kunden, Aufträge, Rechnungen und Bestand und legt Kunden und Angebote an.

## Einrichten
1. In weclapp unter „Meine Einstellungen“, API ein Token erzeugen. Ein neues Token macht das alte ungültig.
2. Adresse und Token beim Baustein eintragen und ihn einschalten. Der Baustein darf genau das, was dein weclapp-Benutzer darf.

## Aktionen
| Aktion | Wirkung | Eingaben |
|---|---|---|
| `list_customers` | Kunden suchen | `search` = Name, E-Mail oder Kundennummer |
| `list_orders` | Aufträge, neueste zuerst | `search` = genaue Nummer, `status` wie `ORDER_CONFIRMED` |
| `list_invoices` | Rechnungen, neueste zuerst | `search` = genaue Nummer, `status` wie `OPEN` oder `PAID` |
| `check_stock` | Bestand über alle Lager | `search` = Name oder Artikelnummer |
| `get_invoice_pdf` | Rechnung als PDF speichern | `record_id` |
| `create_customer` | Firma als Kunde anlegen | `payload`: `{"name": "Muster GmbH", "email": "…"}` |
| `create_quote` | Angebot anlegen, ohne Versand | `payload`, siehe unten |

## Angebot
Unter `payload`:
```json
{"contact_id": 4711, "items": [{"product_id": 815, "quantity": 2, "price_net": 90}]}
```
Die Nummern stehen in `list_customers` und `check_stock`. Die Steuer setzt weclapp nach dem Artikel.

## Sicherheit
- Lesen läuft ohne Freigabe. Vor jedem Schreiben hält Archon an und zeigt dir die Angaben.
- Dein Schlüssel geht nur an die eingetragene weclapp-Adresse. Weiterleitungen folgt der Baustein nicht.
- Schreiben wird nie automatisch wiederholt. Bleibt unklar, ob etwas angekommen ist, sagt es die Meldung.
- `dry_run` auf `true` prüft nur die Eingaben und sendet nichts. Die Meldung sagt das auch.
- Im strengen Datenschutz-Modus startet der Baustein nicht.

## Stand der Prüfung
Gebaut nach öffentlichen Beschreibungen der Schnittstelle und mit nachgestellten Antworten getestet. **Mit einem echten Konto noch nicht geprüft.** Beginne deshalb mit `list_customers`.
