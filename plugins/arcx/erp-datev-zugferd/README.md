# DATEV & E-Rechnung

Erstellt Dateien aus Archons eigener Buchhaltung. Läuft ohne Internet und braucht kein Konto.

| Aktion | Ergebnis | Eingabe |
|---|---|---|
| `datev_csv` | DATEV-Buchungsstapel (EXTF, SKR03) eines Monats | `period`, zum Beispiel `2026-12` |
| `zugferd_pdf` | Rechnung als ZUGFeRD-PDF | `document` = Belegnummer |
| `xrechnung_xml` | Rechnung als XRechnung | `document` = Belegnummer |

## Gut zu wissen
- **Keine Verbindung zu DATEV:** Die Datei gibst du selbst weiter oder importierst sie. Der direkte Zugang zu DATEV setzt eine Anmeldung als Partner bei DATEV voraus.
- **Nur SKR03.** SKR04 wird nicht unterstützt.
- Lass den ersten Buchungsstapel von deiner Steuerberatung prüfen, bevor du ihn regelmäßig nutzt.
