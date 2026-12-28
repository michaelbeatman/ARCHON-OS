# Odoo

Liest Kontakte, Angebote, Rechnungen und Lagerbestand und legt Entwürfe an.

## Einrichten
1. In Odoo einen API-Schlüssel anlegen (Einstellungen, Konto-Sicherheit).
2. Adresse, Datenbankname und Schlüssel beim Baustein eintragen und ihn einschalten.
3. **Bis Odoo 18** zusätzlich den Benutzernamen eintragen, dann nutzt der Baustein die ältere Schnittstelle. **Ab Odoo 19** das Feld leer lassen.

Bei Odoo Online gibt es den Zugriff von außen laut Odoo nur im Tarif „Custom“. Steht Odoo im eigenen Netz, trage die IP-Adresse ein, zum Beispiel `http://192.168.1.20:8069`.

## Aktionen
| Aktion | Wirkung | Eingaben |
|---|---|---|
| `list_contacts` | Kontakte suchen | `search`, `limit` |
| `list_quotes` | Angebote und Aufträge | `search` = Kunde, `status` wie `draft` oder `sale` |
| `list_invoices` | Ausgangsrechnungen | `search` = Kunde, `status` wie `not_paid` |
| `check_stock` | Lagerbestand | `search` = Name oder Artikelnummer |
| `create_contact` | Kontakt anlegen | `payload`: `{"name": "Muster GmbH", "email": "…"}` |
| `create_quote` | Angebot als Entwurf | `payload`, jede Position mit `product_id` |
| `create_invoice_draft` | Rechnungsentwurf | `payload`, siehe unten |

Die nötigen Odoo-Apps (Verkauf, Buchhaltung, Lager) müssen installiert sein.

## Rechnungsentwurf
Unter `payload`:
```json
{"contact_id": 7, "items": [{"name": "Beratung", "quantity": 2, "price_net": 90}]}
```
Die Steuer setzt Odoo nach seinen Voreinstellungen. Bitte dort prüfen.

## Sicherheit
- Lesen läuft ohne Freigabe. Vor jedem Schreiben hält Archon an und zeigt dir die Angaben.
- Dein Schlüssel geht nur an die eingetragene Adresse. Weiterleitungen folgt der Baustein nicht.
- Schreiben wird nie automatisch wiederholt. Bleibt unklar, ob etwas angekommen ist, sagt es die Meldung.
- `dry_run` auf `true` prüft nur die Eingaben und sendet nichts. Die Meldung sagt das auch.
- Im strengen Datenschutz-Modus startet der Baustein nicht.

## Stand der Prüfung
Alle Aktionen liefen am 28.12.2026 gegen ein echtes Odoo 19 (freie Community-Fassung mit Beispieldaten), über beide Schnittstellen. Odoo 18 und älter sowie Odoo Online sind nicht geprüft.
