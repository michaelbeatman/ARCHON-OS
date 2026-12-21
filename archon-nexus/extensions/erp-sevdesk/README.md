# ERP Connector: sevDesk (REST API)

Bindet **sevDesk** per REST API in Archon-Workflows ein (Kontakte, Rechnungsentwürfe, Belegupload).

## Sicherheit
- `SEVDESK_API_TOKEN` wird verschlüsselt/geschützt in `.env` verwaltet.
- Schreibaktionen sind standardmäßig HITL-pflichtig und laufen im `dry_run`, bis freigegeben.
