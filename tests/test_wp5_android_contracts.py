"""WP-5 Regressionstests: Android-App-Vertraege (Share, IME, Back, Offline, Netzwerk)."""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ANDROID_MAIN = ROOT / "android-app" / "app" / "src" / "main"
MAIN_ACTIVITY = ANDROID_MAIN / "java" / "de" / "archon" / "mobil" / "MainActivity.kt"
MANIFEST = ANDROID_MAIN / "AndroidManifest.xml"
NET_CONFIG = ANDROID_MAIN / "res" / "xml" / "network_security_config.xml"
LISTENER = ANDROID_MAIN / "java" / "de" / "archon" / "mobil" / "ArchonNotificationListener.kt"
POLL_WORKER = ANDROID_MAIN / "java" / "de" / "archon" / "mobil" / "ArchonPollWorker.kt"
MOBIL_SHELL = ROOT / "ui" / "src" / "views" / "mobil" / "MobilShell.tsx"


def test_android_share_ime_back_and_offline_contracts() -> None:
    kt = MAIN_ACTIVITY.read_text(encoding="utf-8")
    # Tastatur-Insets fuer targetSdk 36
    assert "WindowInsetsCompat.Type.ime()" in kt
    # Share-Intent: Origin-Check, &shared=1 und Live-Event fuer MobilShell
    assert "isSameServerOrigin(loadedUrl, base)" in kt
    assert "/app/mobil?tab=senden&shared=1" in kt
    assert 'CustomEvent("archon-mobil-shared")' in kt
    # Predictive Back (Android 13+) und deutsche Offline-Fehlerseite
    assert "OnBackInvokedCallback" in kt
    assert "override fun onReceivedError(" in kt
    assert "Archon ist gerade nicht erreichbar" in kt
    # Keine ASCII-Umlaut-Reste in Nutzerdialogen
    for ascii_umlaut in ("Server-URL aendern", "Geraetename", "Datei fuer Archon waehlen", "Schliessen"):
        assert ascii_umlaut not in kt


def test_android_network_security_and_no_cookie_redirects() -> None:
    manifest = MANIFEST.read_text(encoding="utf-8")
    assert 'android:usesCleartextTraffic="false"' in manifest
    assert 'android:networkSecurityConfig="@xml/network_security_config"' in manifest
    assert 'android:enableOnBackInvokedCallback="true"' in manifest

    assert NET_CONFIG.is_file()
    net_xml = NET_CONFIG.read_text(encoding="utf-8")
    assert 'cleartextTrafficPermitted="false"' in net_xml
    assert "<domain includeSubdomains=\"false\">localhost</domain>" in net_xml

    for path in (LISTENER, POLL_WORKER):
        src = path.read_text(encoding="utf-8")
        assert "instanceFollowRedirects = false" in src


def test_mobil_shell_handles_popstate_and_native_share_event() -> None:
    tsx = MOBIL_SHELL.read_text(encoding="utf-8")
    assert 'window.addEventListener("popstate"' in tsx
    assert "window.history.pushState(" in tsx
    assert 'window.addEventListener("archon-mobil-shared"' in tsx
