# Archon Mobil — Android-APK Installations- & Nutzungsanleitung (Samsung S24 Ultra)

Diese Anleitung beschreibt die Installation und Einrichtung der nativen Android-App **Archon Mobil** (`de.archon.mobil`, Paket 6, Variante B) auf dem Samsung Galaxy S24 Ultra.

## 1. APK auf das Smartphone uebertragen und installieren

1. Die gebaute Debug-APK liegt nach dem lokalen Build unter `android-app/app/build/outputs/apk/debug/app-debug.apk`. Es handelt sich um eine **unsignierte Debug-APK für den eigenen, selbst gehosteten Betrieb** (kein Store-Build, kein Produktiv-Signaturzertifikat).
2. Uebertrage die Datei per USB-Kabel, Quick Share, Tailscale Taildrop oder lokalem Download auf dein Samsung S24 Ultra (z. B. in den Ordner **Downloads**).
3. Tippe auf dem Handy in der App **Eigene Dateien** auf `app-debug.apk`.
4. Falls Samsung/Android fragt: **Einstellungen -> Aus dieser Quelle zulassen („Unbekannte Apps installieren“)** einmalig fuer „Eigene Dateien“ aktivieren und anschliessend **Installieren** tippen.
5. Danach optional die Berechtigung „Unbekannte Apps“ fuer „Eigene Dateien“ aus Sicherheitsgruenden wieder deaktivieren.

## 2. Erster Start: Archon-Server-URL einrichten

1. Oeffne **Archon Mobil**.
2. Im Einrichtungs-Dialog die private Archon-Server-URL eintragen:
   ```text
   https://<geraet>.<tailnet>.ts.net
   ```
   *(Aus Sicherheitsgruenden akzeptiert die App ausschliesslich `https://`-Adressen sowie `http://localhost` / `http://127.0.0.1` fuer lokale Entwicklung.)*
3. Auf **Speichern** tippen und im eingebetteten WebView einmalig mit deinem Archon-Konto anmelden.
4. **Tipp fuer Passkeys (WebAuthn):** Falls dein Passkey in der eingebetteten WebView nicht direkt ausloest, tippe oben rechts auf **Einstellungen -> Im HTTPS-Browser oeffnen**, melde dich dort an oder nutze das klassische Login in der App.

## 3. Native Benachrichtigungen fuer wartende Archon-Aufgaben

1. Nach dem Speichern der Server-URL fragt Android 13/14/15/16 nach der Berechtigung **Benachrichtigungen senden** (`POST_NOTIFICATIONS`) — bitte **Zulassen**.
2. Die App prueft im Hintergrund sparsam auf wartende Freigaben und Video-Abnahmen (`Archon Freigaben`, Kanal `archon_approvals`):
   - Sperrbildschirm-Anzeige ist auf `VISIBILITY_PRIVATE` gesetzt.
   - Meldungen zeigen **nur Wer und welche Art** (niemals Befehle, Betraege oder Kundendaten).
   - Es gibt **niemals** einen „Freigeben“-Knopf in der Benachrichtigung — nur **Ansehen**, was direkt zur Aufgabe `/app/mobil?task=<id>` springt.

## 4. Optional (Variante B): Systembenachrichtigungen des Handys an Archon senden

Diese Funktion ist **standardmaessig ausgeschaltet (striktes Opt-in)**. Wenn aktiviert, liest Archon Mobil ausgewaehlte Handy-Systembenachrichtigungen und legt sie als reine, nicht-ausfuehrbare Daten auf deinem Archon-Server ab.

So aktivierst du Variante B bei Bedarf:

1. Tippe in Archon Mobil oben rechts auf **Einstellungen**.
2. Aktiviere den Schalter **Systembenachrichtigungen lesen & an Archon senden (Variante B, Opt-in)** und tippe auf **Speichern**.
3. Tippe erneut in den Einstellungen auf **Android-Benachrichtigungszugriff oeffnen**.
4. Waehle in der Android-Systemliste **Archon Mobil (Systembenachrichtigungen)** aus und erlaube den Zugriff.
5. *(Auf Samsung One UI / Android 13+ bei Sideload-APKs ggf. noetig)*: Falls der Schalter ausgegraut ist („Eingeschraenkte Einstellung“), oeffne einmalig **Android-Einstellungen -> Apps -> Archon Mobil -> Drei-Punkte-Menue oben rechts -> Eingeschraenkte Einstellungen zulassen** und aktiviere danach den Benachrichtigungszugriff.

### Eingebaute Sicherheits- & Datenschutzgrenzen

- **Sensible Apps werden ignoriert (lokal & serverseitig):** Banking-, pushTAN-/photoTAN-, Passwortmanager- (Bitwarden, 1Password, KeePass usw.) und Authenticator-Apps sowie `de.archon.mobil` selbst und laufende System-/Medienmeldungen werden automatisch verworfen.
- **Keine Aktionsausloesung:** Alle uebermittelten Meldungen werden serverseitig strikt mit `origin: "untrusted_android_notification"` und `triggers_action: false` gespeichert. Sie koennen niemals eigenstaendig Aufgaben, Freigaben oder Befehle ausloesen.
- **Kurze Aufbewahrung:** Titel (max. 160 Zeichen) und Textvorschau (max. 400 Zeichen) werden bereinigt gespeichert (max. 200 Eintraege pro Nutzer, automatische Loeschung nach 48 Stunden, jederzeit sofort loeschbar per `DELETE /api/mobil/system-notifications`).

## 5. Teilen, Foto/Video-Upload und Jarvis-Sprache

- **Teilen aus anderen Apps:** In jeder Android-App **Teilen -> Archon Mobil** waehlen (Links, Texte, Fotos oder Videos). Archon Mobil oeffnet direkt `/app/mobil?tab=senden` und legt Material passiv ab (ein Auftrag entsteht erst durch deinen eigenen Prompt).
- **Jarvis & Diktat:** Beim ersten Tippen auf das Mikrofon fragt die App nach der **Mikrofon-Berechtigung** (`RECORD_AUDIO`) und leitet sie sicher an deine konfigurierte Archon-URL weiter.
