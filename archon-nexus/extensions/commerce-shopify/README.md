# Shopify

Liest Bestellungen, Produkte mit Bestand und Kunden und legt Entwürfe an.

## Einrichten
1. Im Shopify Dev Dashboard eine eigene App anlegen und in deinem Shop installieren. App und Shop müssen zur selben Shopify-Organisation gehören.
2. Der App diese Rechte geben: `read_orders`, `read_products`, `read_inventory`, `read_customers`, `write_draft_orders`, `write_products`.
3. Shop-Adresse, Client-ID und Client-Secret beim Baustein eintragen und ihn einschalten. Hast du noch eine ältere App mit festem Zugriffstoken, trage stattdessen das Token ein.

## Aktionen
| Aktion | Wirkung | Eingaben |
|---|---|---|
| `list_orders` | Bestellungen, neueste zuerst | `search`, `status` wie `paid` oder `pending` |
| `list_products` | Produktvarianten mit Preis und Bestand | `search` = Name oder `sku:ABC` |
| `list_customers` | Kunden | `search` |
| `create_draft_order` | Bestellentwurf | `payload`, siehe unten |
| `create_product_draft` | Produkt, im Shop noch nicht sichtbar | `payload`: `{"name": "Tasse", "price": 12.9, "sku": "T-1"}` |

Shopify zeigt Apps ohne das Recht `read_all_orders` nur die Bestellungen der letzten 60 Tage.

## Bestellentwurf
Unter `payload`:
```json
{"email": "kunde@example.com", "items": [{"variant_id": 123, "quantity": 2, "price": 12.9}, {"name": "Gravur", "quantity": 1, "price": 5}]}
```
Der Preis gilt so, wie dein Shop eingestellt ist (mit oder ohne Steuer). Prüfe die Summe im Entwurf.

## Sicherheit
- Lesen läuft ohne Freigabe. Vor jedem Schreiben hält Archon an und zeigt dir die Angaben.
- Dein Schlüssel geht nur an die eingetragene Shop-Adresse. Weiterleitungen folgt der Baustein nicht.
- Schreiben wird nie automatisch wiederholt. Bleibt unklar, ob etwas angekommen ist, sagt es die Meldung.
- `dry_run` auf `true` prüft nur die Eingaben und sendet nichts. Die Meldung sagt das auch.
- Im strengen Datenschutz-Modus startet der Baustein nicht.

## Stand der Prüfung
Gebaut nach der öffentlichen Beschreibung. Alle Abfragen sind gegen Shopifys eigenes Schema 2026-10 geprüft, der Ablauf mit nachgestellten Antworten. **Mit einem echten Shop noch nicht geprüft.** Beginne deshalb mit `list_products`.
