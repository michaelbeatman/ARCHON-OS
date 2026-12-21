# ERP Connector: Odoo (JSON-RPC)

Bindet bestehende **Odoo**-Instanzen (Community & Enterprise) sauber über ARCX an Archon OS an — kein eigenes ERP nötig.

## Unterstützte Aktionen
- `list_contacts` — Kunden & Lieferanten abfragen
- `create_quote` — Angebotsentwurf anlegen (HITL-geschützt)
- `sync_invoice` — Rechnungsstatus abgleichen
- `check_stock` — Lagerbestände prüfen

## Sicherheit
- `dry_run_default: true` — Schreibvorgänge werden ohne explizite HITL-Freigabe nur simuliert.
- Zugangsdaten (`ODOO_API_KEY`, `ODOO_DB_NAME`) liegen ausschließlich in `.env` (0600).
