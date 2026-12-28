# Mobiler Zugang zu Archon OS (Tailscale Serve & Passkeys)

Diese Anleitung beschreibt den privaten HTTPS-Zugang vom Handy auf eine lokale Archon-OS-Instanz. Archon bleibt dabei vollständig von außen abgeschottet und gleichzeitig lokal unter `http://localhost:8501` samt eigenem Passkey nutzbar.

## Sicherheitsprinzipien

- **Kein Tailscale Funnel:** Verwende ausschließlich `tailscale serve`, niemals `tailscale funnel`. Funnel macht Archon im öffentlichen Internet erreichbar.
- **Lokale Bindung bleibt unverändert:** `ARCHON_BIND_IP` bleibt `127.0.0.1` und `ARCHON_DOMAIN` bleibt leer.
- **Erzwungene Anmeldung:** Sobald in `ARCHON_PASSKEY_ORIGINS` eine Adresse außerhalb von `localhost` eingetragen ist, erzwingt Archon automatisch die Anmeldung (`401` ohne gültige Sitzung).
- **Getrennte Passkeys je Adresse:** Jeder Passkey merkt sich seine RP-ID und Origin. Ein lokal unter `http://localhost:8501` angelegter Passkey gilt nicht auf der Tailscale-Adresse und umgekehrt.

---

## 1. Tailscale auf Rechner und Handy einrichten

1. Installiere Tailscale auf dem Archon-Rechner (Windows/Linux/macOS) und melde dich in deinem Tailnet an.
2. Installiere die Tailscale-App auf dem Android-Handy und melde dich im **selben Tailnet** an.
3. Prüfe auf dem Rechner mit `tailscale status`, dass beide Geräte sichtbar sind.

---

## 2. MagicDNS und HTTPS-Zertifikate einschalten

WebAuthn/Passkeys und sichere Sitzungs-Cookies erfordern auf Nicht-Localhost-Adressen zwingend HTTPS.

1. Öffne die Tailscale Admin Console unter `https://login.tailscale.com/admin/dns`.
2. Aktiviere **MagicDNS**.
3. Aktiviere unter **HTTPS Certificates** die Option **Enable HTTPS**.

Danach besitzt dein Archon-Rechner eine private HTTPS-Adresse im Format:

```text
https://<geraetename>.<tailnet-name>.ts.net
```

---

## 3. Archon per Tailscale Serve freigeben (kein Funnel)

Führe auf dem Archon-Rechner aus:

```powershell
tailscale serve --bg 8501
```

Prüfe die aktive Weiterleitung:

```powershell
tailscale serve status
```

Erwartete Ausgabe: `https://<geraetename>.<tailnet-name>.ts.net` zeigt auf `http://127.0.0.1:8501` (nur `Tailnet only`, **nicht** `Funnel on`).

Zum späteren Abschalten genügt `tailscale serve reset`.

---

## 4. Adressen in Archon konfigurieren

Trage beide erlaubten Passkey-Adressen in die Server-Konfiguration (`.env` bzw. Docker-Compose-Umgebung) ein. Die Anfrage vom Browser oder Handy darf nur aus dieser festen Liste auswählen; jede unbekannte Adresse wird mit `403` abgelehnt.

```dotenv
ARCHON_BIND_IP=127.0.0.1
ARCHON_DOMAIN=
ARCHON_PASSKEY_ORIGINS=http://localhost:8501,https://<geraetename>.<tailnet-name>.ts.net
```

Hinweise:

- **Explizite RP-ID (optional):** Falls die RP-ID vom Hostnamen abweichen soll (z. B. gemeinsame Tailnet-Domain), nutze das Format `rp_id=origin`:
  `ARCHON_PASSKEY_ORIGINS=localhost=http://localhost:8501,archon.tail1234.ts.net=https://archon.tail1234.ts.net`
- **Archon im Docker-Container:** Wenn Tailscale Serve auf dem Host läuft und an den Docker-Port weiterleitet, sieht der Container die Docker-Bridge-IP als Peer statt `127.0.0.1`. Ergänze in diesem Fall die Bridge-IP in `ARCHON_TRUSTED_PROXIES`, damit `X-Forwarded-Proto: https` vertraut wird und das `archon_session`-Cookie das `Secure`-Flag erhält:
  ```dotenv
  ARCHON_TRUSTED_PROXIES=127.0.0.1,::1,172.17.0.1
  ```
- **Bestehende Einzel-Konfiguration:** Wenn `ARCHON_PASSKEY_ORIGINS` nicht gesetzt ist, funktionieren `ARCHON_PASSKEY_RP_ID` und `ARCHON_PASSKEY_ORIGIN` unverändert weiter.

Starte Archon danach regulär neu (bzw. erstelle bei Code-Änderungen das Docker-Image neu), damit die geänderten Umgebungsvariablen wirksam werden.

---

## 5. Am Handy anmelden und Passkey anlegen

1. Schalte am Handy WLAN aus (Test über Mobilfunknetz) und prüfe, dass Tailscale verbunden ist.
2. Öffne in Chrome: `https://<geraetename>.<tailnet-name>.ts.net`.
3. Prüfe, dass das Schloss-Symbol (gültiges HTTPS-Zertifikat) angezeigt wird.
4. Melde dich mit deinem Archon-Benutzer und Passwort an.
5. Öffne die Passkey-Einstellungen in Archon und registriere einen neuen Passkey für das Handy (z. B. Label „Pixel Handy“).
   - Falls bereits ein anderer Passkey aktiv ist, verlangt Archon zur Sicherheit eine Bestätigung des bestehenden Passkeys oder die Registrierung über eine bereits freigegebene Sitzung.
6. Prüfe am Desktop unter `http://localhost:8501`, dass Anmeldung und Desktop-Passkey weiterhin funktionieren.

---

## Fehlerbehebung

- **`403 Unbekannte Passkey-Origin`:** Die im Browser aufgerufene URL steht nicht exakt (Schema, Hostname, Port) in `ARCHON_PASSKEY_ORIGINS`.
- **`Kein Passkey fuer diese Adresse registriert`:** Für diese Adresse existiert noch kein eigener Passkey. Lege auf dieser Adresse einen neuen Passkey an; ein Passkey von `localhost` wird absichtlich nicht angeboten.
- **Sitzung bleibt am Handy nicht angemeldet:** Prüfe `ARCHON_TRUSTED_PROXIES` (bei Docker-Betrieb muss die Bridge-IP enthalten sein, sonst wird `X-Forwarded-Proto: https` ignoriert).
