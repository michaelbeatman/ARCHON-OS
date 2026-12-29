# Passkey / WebAuthn HITL-Verifizierung (Meilenstein 101)

> Status: Implementiert (Basis) · Backend: `backend/passkey_hitl.py`, `archon/routers/auth.py` · UI: `Einstellungen → Benutzer`

## Zweck

Die Passkey-Verifizierung stellt kryptographisch sicher, dass sensible **Human-in-the-Loop (HITL)**-Freigaben (z. B. Zahlungen, Budget-Überschreitungen, Projektstarts oder destruktive Systemaktionen) ausschließlich durch den berechtigten Menschen mit seinem Gerät (Google Passkey, Windows Hello, Apple Touch ID/Face ID oder Hardware-Key) bestätigt werden können. Ein KI-Modell hat keinen Zugriff auf den privaten Schlüssel und kann keine Signatur vortäuschen.

## Einrichtung pro Benutzer (`Einstellungen → Benutzer`)

1. **System Control Center → Benutzer** öffnen und den gewünschten Benutzer im Abschnitt **Passkey / WebAuthn HITL-Verifizierung (M101)** auswählen.
2. Auf **+ Passkey registrieren** klicken und den Browser-Dialog (z. B. Google Passkey oder Windows Hello) bestätigen.
   Zugelassen sind normale Passkeys (Windows Hello, Handy, Passwortmanager). Steht in `ARCHON_PASSKEY_AAGUID_ALLOWLIST` eine Liste von Bauarten, gelten nur noch diese Schlüssel, mit geprüftem Herstellernachweis.
3. Über **Testen** lässt sich die Challenge-Response-Signaturprüfung direkt verifizieren.

## Zweistufige Konfiguration & Multi-Origin-Passkeys

- **Stufe 1 — Schutzstufe (`off` / `guard` / `strict` / `paranoid`):** Die Standardstufe ist **`guard`** (siehe Tabelle unten). Ohne registrierten Passkey greift die Warn- bzw. Einrichtungsführung; ein Wechsel auf eine strengere Stufe setzt einen registrierten Passkey voraus, ein Absenken erfordert die Bestätigung mit dem Passkey.
- **Stufe 2 — Geltungsbereich:**
  - **Für alle HITL-Freigaben erzwingen:** Jede HITL-Freigabe erfordert eine gültige WebAuthn-Signatur.
  - **Nur für ausgewählte Kategorien:** Granulare Auswahl zwischen `Zahlungen & Finanzen` (`payments`), `Projektstart` (`project_start`), `Budget-Überschreitung` (`budget_overrun`) und `System-Aktionen` (`destructive_actions`).
- **Multi-Origin-Passkeys (`ARCHON_PASSKEY_ORIGINS`):** Für den gleichzeitigen Betrieb unter `http://localhost:8501` und einer privaten HTTPS-Adresse (z. B. Tailscale Serve) werden erlaubte Origins als kommagetrennte Liste in `ARCHON_PASSKEY_ORIGINS` gepflegt (optional als `rp_id=origin`). Unbekannte Origins werden mit `403` abgelehnt. Bei Docker-Betrieb hinter einem lokalen Reverse-Proxy muss dessen Bridge-IP in `ARCHON_TRUSTED_PROXIES` stehen. Schritt-für-Schritt-Anleitung: [MOBILE_ZUGANG_GUIDE.md](MOBILE_ZUGANG_GUIDE.md).
- **Content-Hash-Bindung (SHA-256 Dynamic Linking):** Jede Passkey-Freigabe bindet die WebAuthn-Challenge kryptografisch an den SHA-256-Prüfwert der konkreten Aktion bzw. des angezeigten Inhalts. Ändert sich der Inhalt nach der Anzeige, passt der Prüfwert nicht mehr zum Server und die Freigabe wird abgewiesen.

## Technische Hinweise

- **Voraussetzung:** WebAuthn funktioniert direkt auf `http://localhost` bzw. `127.0.0.1` sowie auf entfernten Servern über **HTTPS** (z. B. Tailscale Serve, Details in [MOBILE_ZUGANG_GUIDE.md](MOBILE_ZUGANG_GUIDE.md)).
- **Speicherort:** Benutzer-Konfigurationen und öffentliche SPKI-Schlüssel liegen in `config/passkey_hitl.json` (private Schlüssel verlassen niemals das Endgerät).
- **API-Endpunkte:**
  - `GET / POST /api/auth/passkey/config`
  - `POST /api/auth/passkey/register/options` & `/verify`
  - `DELETE /api/auth/passkey/credentials/{cred_id}`
  - `POST /api/auth/passkey/hitl/options` & `/verify`

## Schutzstufen: welche Freigabe braucht den Schlüssel?

Einstellbar unter `Einstellungen → Benutzer`. Ohne eigene Einstellung gilt **Guard**.

| Freigabe | Off | Guard | Strict | Paranoid |
|---|---|---|---|---|
| Rechte-Änderungen, Installationen, Missionen, Boardroom-Ergebnisse, Systemanträge | ja | ja | ja | ja |
| Geld: Finanz-Freigaben, jeder Antrag mit Betrag, Preisabweichung im Workflow | nein | ja | ja | ja |
| Löschende Befehle aus dem Code-Modus | nein | ja | ja | ja |
| Aufgaben, Workflow-Haltepunkte, MCP-Aufträge, Regeln, Kader-Modellwechsel | nein | nein | ja | ja |
| Alle übrigen Freigaben | nein | nein | nein | ja |

- Ablehnen geht immer ohne Schlüssel.
- Freigaben mit Schlüssel gehen nicht über Telegram.
- Ein Passkey gilt nur für die Adresse, unter der er registriert wurde. Für das Handy ist ein eigener nötig.
- Eine höhere Stufe lässt sich erst mit einem registrierten Passkey einstellen. Eine niedrigere braucht den Passkey.
- „Nur Hardware-Schlüssel“ geht erst, wenn ein geprüfter Hardware-Schlüssel registriert ist.
- Die Stufen betreffen Freigaben. Was du selbst direkt anklickst (Workflow starten, Regel ändern, E-Mail-Entwurf oder Mahnung freigeben, Baustein einschalten), fragt nicht nach dem Schlüssel. Der Zahlungsbereich hat seine eigene feste Passkey-Pflicht.

## Notfall: Schlüssel weg oder ausgesperrt

Beides geht nur direkt am Rechner, auf dem Archon läuft, und wirkt ohne Neustart.

1. **Stufe senken:** `docker compose exec archon-os python -m backend.agent_authenticator --stufe off --ohne-hardware-zwang`. Das steht danach im Prüfprotokoll. Rechte-Änderungen und Missionen brauchen den Passkey trotzdem.
2. **Neuen Passkey anlegen, wenn der alte verloren ist:** `config/passkey_hitl.json` umbenennen (nicht löschen), in Archon unter `http://localhost:8501` anmelden und einen neuen Passkey registrieren. Danach die Passkey-Pflicht wieder einschalten. Das setzt die Passkeys aller Benutzer zurück.
