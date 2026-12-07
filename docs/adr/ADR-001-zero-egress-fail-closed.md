# ADR-001: Fail-Closed Zero-Egress Privacy-Router & Egress-Firewall

- **Status:** Akzeptiert (v0.6.x → v1.0 Core)
- **Komponenten:** `backend/egress_firewall.py`, `docker-compose.yml` (`archon-worker-zero-egress_net: internal: true`)
- **Marktvergleich:** Standard-Agent-Stacks (LangGraph, CrewAI, n8n) verlassen sich auf Provider-SDK-Konfigurationen und fail-open Netzwerk-Defaults. Ein falsch konfigurierter Fallback leitet sensible Daten still an Cloud-APIs ab.

## Entscheidung

Archon OS erzwingt Datensouveränität mehrstufig und **fail-closed**:
1. **Anwendungsebene (`EgressFirewall.check_url`):** Jede ausgehende Ziel-URL wird gegen eine explizite Allowlist geprüft. Rohe IPv4-Adressen (z. B. Cloud-Metadata `169.254.169.254`, private Netze `10.0.0.1`, öffentliche IPs `8.8.8.8`) und nicht gelistete Hosts werden blockiert und im Audit-Log protokolliert.
2. **Netzwerkebene (`internal: true`):** Worker-Container im Zero-Egress-Netz besitzen keine Default-Route ins Internet.
3. **Hard-Block bei Offline-Lokalmodell:** Fällt das lokale LLM aus, wird eine sensible Anfrage abgebrochen statt still in die Cloud zu fallen.

## Gemessene Verifikation (M138, 07.12.2026)

Ausführung: `python scripts/run_m138_governance_benchmarks.py`

| Metrik | Messwert |
|---|---|
| Negative Egress-Probes (Metadata-IP, RFC1918, Raw-IPv4, Fremd-Hosts) | **50 / 50 blockiert (100,0 %)** |
| Latenz-Overhead inkl. SQLite- & HMAC-Audit-Protokollierung (p50 / p95) | **101,95 ms / 123,42 ms** |

## Konsequenzen

- **Positiv:** Nachweisbare DSGVO-/GoBD-Egress-Sperre mit Audit-Spur statt reiner Policy-Absicht.
- **Trade-off:** Neue externe API-Endpunkte müssen explizit auf die Allowlist gesetzt werden.
