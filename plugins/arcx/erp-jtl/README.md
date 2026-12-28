# JTL-Wawi

Liest Kunden, Aufträge, Artikel und Bestand aus JTL-Wawi im eigenen Netz und legt Kunden an.

## Einrichten
1. Die JTL-Wawi API auf dem Rechner mit JTL-Wawi starten (üblich ist Port 5883).
2. In JTL-Wawi die App-Registrierung öffnen (Admin, App-Registrierung).
3. Im Archon-Ordner ausführen und den Anweisungen folgen: `python -m backend.arcx_connectors.jtl_register http://IP-ADRESSE:5883`. Am Ende steht der API-Schlüssel, JTL zeigt ihn nur einmal.
4. Adresse und Schlüssel beim Baustein eintragen und ihn einschalten.

## Aktionen
| Aktion | Wirkung | Eingaben |
|---|---|---|
| `list_customers` | Kunden suchen | `search` |
| `list_orders` | Aufträge | `search` = Auftragsnummer |
| `list_items` | Artikel | `search` |
| `check_stock` | Bestand über alle Lager, bis 10 Artikel | `search` (nötig) |
| `list_settings` | Kundengruppen und Firmen mit Nummern | |
| `create_customer` | Kunde anlegen | `payload`, siehe unten |

## Kunde anlegen
Unter `payload`, die beiden Nummern stehen in `list_settings`:
```json
{"name": "Muster GmbH", "street": "Weg 1", "zip": "50667", "city": "Köln", "customer_group_id": 1, "company_id": 1}
```

## Was nicht geht
- **Aufträge anlegen:** JTL braucht dafür mehrere Schritte. Bricht einer ab, bliebe ein halber Auftrag stehen, der schon Abläufe auslösen kann.
- **JTL-Cloud:** Dafür verlangt JTL eine eigene, bei JTL angemeldete Cloud-App.

## Sicherheit
- Lesen läuft ohne Freigabe. Vor jedem Schreiben hält Archon an und zeigt dir die Angaben.
- Dein Schlüssel geht nur an die eingetragene Adresse. Weiterleitungen folgt der Baustein nicht.
- Schreiben wird nie automatisch wiederholt. Bleibt unklar, ob etwas angekommen ist, sagt es die Meldung.
- `dry_run` auf `true` prüft nur die Eingaben und sendet nichts. Die Meldung sagt das auch.
- Im strengen Datenschutz-Modus startet der Baustein nicht.

## Stand der Prüfung
Gebaut nach der öffentlichen Beschreibung von JTL und mit nachgestellten Antworten getestet, auch die Anmeldung. **Mit einer echten JTL-Wawi noch nicht geprüft.** Beginne deshalb mit `list_items`.
