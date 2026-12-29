# GoBD/ISO 27001 Approval-Policies & Freigaberegeln (Archon OS 2026)

Dieses Modul stellt ein revisionssicheres, mehrstufiges Freigabesystem für Archon OS bereit. Es automatisiert Routinefreigaben unterhalb von Wertgrenzen, erzwingt ein Vier-Augen-Prinzip bei Beträgen über Schwellenwerten, überwacht Eskalationsfristen (24 Stunden) und protokolliert jede Regel- sowie Statusänderung in einer manipulationssicheren SHA-256 Hash-Kette.

---

## 1. Übersicht & Benutzeroberfläche

Die Ansicht ist in der Seitenleiste unter **„Infrastruktur & Governance“** an zweiter Stelle platziert:
1. **Rechnungswesen** (Belege & Finanzen)
2. **Approval-Policies** (Schwellen & Freigaben)
3. **LLM Gateway** (OmniRoute)
4. **Token Guard** (Raten- & Budgetwächter)
5. **Telemetrie & Logs** (Live-Audit)

### Header & Subtabs (2-Element-Design, 80px)
- **Status-Pulse:** Zeigt den aktuellen System- und Kettengesundheitsstatus.
- **Urlaubsmodus-Schalter:** Direkter Toggle im Header mit Auswahl des Vertreters (z. B. Katharina Völk für QM/Compliance oder Robert für CEO/Strategie).
- **GoBD SHA-256 Badge:** Ein Klick prüft die mathematische Integrität der gesamten Revisionskette.
- **Drei Fach-Subtabs (72px Cadre-Kacheln):**
  1. **Finanzen:** Auto-Freigabe bis 50 €, Vier-Augen-Prinzip ab 500 €, 24h-Eskalationsfrist.
  2. **Kommunikation & E-Mail:** Freigabepflicht für KI-Antwortentwürfe, 12h-Frist, Domain-Whitelist.
  3. **System & IT:** API-Keys mit Scopes, Notfall-Bypass (Emergency Override), IT-Fristen.

---

## 2. Revisionssicherheit & GoBD/ISO-Konformität

Jede Konfigurationsänderung und jede Freigabeaktion (Erteilung, Ablehnung, Urlaubsdelegation) wird in `approval_policy_audit_chain` in der SQLite-Datenbank append-only abgelegt:

$$\text{hash}_n = \text{SHA256}(\text{hash}_{n-1} \,\|\, \text{timestamp} \,\|\, \text{user\_id} \,\|\, \text{action} \,\|\, \text{payload})$$

Dadurch ist jede nachträgliche Manipulation eines Schwellenwerts oder einer Freigabe sofort als Kettenbruch identifizierbar.

---

## 3. REST-API-Endpunkte

| Methode | Endpunkt | Beschreibung |
|---|---|---|
| `GET` | `/api/operations/approvals/policies` | Ruft alle aktiven Schwellen und Richtlinien ab |
| `POST` | `/api/operations/approvals/policies` | Ändert einen Schwellenwert revisionssicher |
| `GET` | `/api/operations/approvals/requests` | Liste aller Freigabeanfragen (Queue) |
| `POST` | `/api/operations/approvals/requests` | Neue Anfrage einstellen & Schwellen prüfen |
| `POST` | `/api/operations/approvals/requests/{id}/approve` | Freigabe erteilen (1. oder 2. Prüfer) |
| `POST` | `/api/operations/approvals/requests/{id}/reject` | Anfrage mit Begründung ablehnen |
| `GET` | `/api/operations/approvals/delegation` | Status des Urlaubsmodus abfragen |
| `POST` | `/api/operations/approvals/delegation` | Urlaubsmodus aktivieren/deaktivieren |
| `GET` | `/api/operations/approvals/audit-chain` | Die letzten Kettenglieder des Audit-Logs abrufen |
| `GET` | `/api/operations/approvals/audit-verify` | Vollständige mathematische Kettenprüfung ausführen |

## Preiszuschlag-Regel (Bereich Finanzen)

Ändert sich ein Preis nach der Freigabe, gilt die alte Freigabe nur weiter, wenn der Aufschlag **höchstens 2 Prozent
und höchstens 100 Euro** der freigegebenen Gesamtsumme beträgt. Der niedrigere Wert gewinnt. Genau auf der Grenze
läuft es weiter, darüber hält der Ablauf an und fragt über den normalen Haltepunkt (Handy, Telegram, „Für dich“).

- Einstellbar unter Freigaberegeln, Finanzen: `finance_surcharge_percent` und `finance_surcharge_max_eur`. Der Wert 0
  heißt: bei jedem Aufschlag fragen. Jede Änderung steht im Prüfpfad.
- Verglichen wird immer mit der Summe, die ein Mensch freigegeben hat, nicht mit einem schon erhöhten Preis.
- Die Regel gilt auch für kleine Beträge. Die feste Freigabe bis 50 Euro hebt sie nicht auf.
- Archon fragt außerdem nach, wenn ein Betrag fehlt oder nicht eindeutig lesbar ist, nicht im Beleg steht, nicht auf
  Euro lautet oder eine der vorgeschalteten Prüfungen nicht sauber ist.
- Gerechnet wird in `backend/price_tolerance.py` ohne Sprachmodell. Im Workflow-Studio heißt der Baustein
  „Preis mit Freigabe vergleichen“ (`price_check`). Er ersetzt kein Gate vor Bausteinen mit Außenwirkung.
