# Android-App Verteilung: GitHub Releases, Obtainium, F-Droid & Google Play

Die Android-App von Archon OS (`android-app/`, Paket-ID `de.archon.mobil`) kommt komplett ohne Google Play Services und ohne Tracker aus (nur `androidx.core:core-ktx` und `androidx.work:work-runtime-ktx`).

## 1. Einmalig: Eigenen Release-Keystore für GitHub Releases einrichten

Ohne Keystore baut der Workflow `.github/workflows/android-apk.yml` eine Debug-APK (`archon-mobil-debug.apk`). Mit eigenem Release-Keystore baut er bei jedem Release-Tag (`v*`) automatisch eine **signierte Release-APK (`archon-mobil.apk`) + SHA-256-Prüfsumme**, die direkt über Updates aktualisiert werden kann.

1. Keystore lokal erzeugen (niemals ins Repo committen!):
   ```powershell
   keytool -genkeypair -v -keystore archon-release.jks -alias archon -keyalg RSA -keysize 4096 -validity 10000
   ```
2. Base64-String für GitHub Secrets erzeugen:
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("archon-release.jks")) | Set-Clipboard
   ```
3. In **GitHub → Settings → Secrets and variables → Actions** folgende 4 Secrets anlegen:
   - `ANDROID_KEYSTORE_BASE64` (der kopierte Base64-String)
   - `ANDROID_KEYSTORE_PASSWORD` (Keystore-Passwort)
   - `ANDROID_KEY_ALIAS` (`archon`)
   - `ANDROID_KEY_PASSWORD` (Key-Passwort)
4. Den Keystore sicher offline (z. B. Passwortmanager + verschlüsseltes Backup) aufbewahren. Wer den Keystore verliert, kann später keine Updates über bestehende Installationen spielen.

## 2. Obtainium (sofort nutzbar, 0 €, automatische Updates)

Obtainium lädt signierte APKs direkt aus deinen GitHub Releases und hält die App auf Android automatisch aktuell.

1. Auf Android [Obtainium](https://obtainium.imranr.dev/) installieren.
2. In Archon OS unter **Einstellungen → Auth & Passkey → Sicherer mobiler Zugang → 5. Android-App** auf **„Obtainium-Konfiguration kopieren“** klicken (oder die URL `https://github.com/michaelbeatman/ARCHON-OS` direkt in Obtainium hinzufügen).
3. In Obtainium **„Add App“** → URL `https://github.com/michaelbeatman/ARCHON-OS` → APK-Filter `archon-mobil\.apk` → **Add**.
4. Ab jetzt meldet Obtainium jedes neue Archon-Release automatisch und installiert das Update per 1-Klick.

## 3. IzzyOnDroid & F-Droid (0 €, kein 12-Tester-Zwang)

Da `android-app/` zu 100 % Open Source (MIT) ist und keine proprietären Bibliotheken nutzt, eignet es sich direkt für beide freien Android-Kataloge:

- **Schnellstart über IzzyOnDroid (wenige Tage):**
  1. Mindestens eine signierte Release-APK (`archon-mobil.apk`) an einem GitHub Release (`v0.7.4.4` o. ä.) veröffentlichen.
  2. Im [IzzyOnDroid Repo](https://gitlab.com/IzzyOnDroid/repo/-/issues) ein Aufnahme-Issue mit Link zu `https://github.com/michaelbeatman/ARCHON-OS`, Lizenz `MIT` und Hinweis auf `android-app/` anlegen.
  3. Nutzer können die App anschließend direkt über jeden F-Droid-Client (mit aktiviertem IzzyOnDroid-Repo) installieren und updaten.
- **Offizielles F-Droid-Hauptverzeichnis:**
  1. Fastlane-Metadaten unter `android-app/fastlane/metadata/android/{de-DE,en-US}/` ergänzen (`title.txt`, `short_description.txt`, `full_description.txt`, Screenshots).
  2. Request for Packaging (`rfp`) im [F-Droid rfp Tracker](https://gitlab.com/fdroid/rfp/-/issues) eröffnen. F-Droid baut die APK dann selbst reproduzierbar aus dem Quellcode.

## 4. Google Play Store (später ab v1.0)

- Einmalige Gebühr: **25 \$** für das Entwicklerkonto.
- Voraussetzung bei Privatkonto: **14 Tage geschlossener Test mit mindestens 12 Opt-in-Testern**.
- Für den optionalen `NotificationListenerService` im Play-Console-Formular klar dokumentieren, dass er standardmäßig aus ist (Opt-in) und ausschließlich lokale Benachrichtigungen an den eigenen selbst gehosteten Archon-Server weiterleitet.
