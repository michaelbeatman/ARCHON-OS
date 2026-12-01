"""WELLE-23: Ein toter externer Alarmweg darf nicht die ganze Überwachung töten.

Aus dem Scan: der gesetzte Webhook (`ARCHON_HEARTBEAT_WEBHOOK_URL`) war nicht
erreichbar, der dokumentierte Dead-Man-Switch ist die Prometheus-Regel
(`archon_heartbeat_timestamp_seconds > 300`) — und Prometheus läuft hier nicht.
Folge: Alarmierung fand **nirgends** statt, während die Recovery-Schleife
dauerhaft `degraded` meldete (29 Fehler/59 min, 92 Audit-Events/2 h).

Jetzt stellt `_notify_local_alert` den Alarm über Archons eigene Kette zu
(Notification-Hub → Bot/Kanal, gedrosselt auf 30 min), und
`_recovery_status` kippt die Schleife nicht mehr dauerhaft, solange der Alarm
zugestellt ist — der externe Ausfall bleibt als Metrik, Logzeile und
Statusfeld `external_webhook` sichtbar.
"""

from __future__ import annotations

import time


def test_welle_23_alarm_geht_ueber_die_interne_kette(monkeypatch):
    from backend import fleet_self_healing as fsh
    from backend.notification_hub import notification_hub

    rufe: list[dict] = []
    monkeypatch.setattr(
        notification_hub,
        "dispatch_notification",
        lambda **kwargs: rufe.append(kwargs) or {"status": "sent"},
    )
    monkeypatch.setattr(fsh, "_LOCAL_ALERT_LAST_TS", 0.0)

    assert fsh._notify_local_alert("Dead-Man", "Webhook tot") is True

    assert rufe, "Alarm wurde nicht über die interne Kette zugestellt"
    assert rufe[0]["severity"] == "CRITICAL"
    assert rufe[0]["category"] == "recovery"
    assert rufe[0]["metadata"]["channel"] == "local_hub"


def test_welle_23_alarm_wird_gedrosselt(monkeypatch):
    from backend import fleet_self_healing as fsh
    from backend.notification_hub import notification_hub

    rufe: list[dict] = []
    monkeypatch.setattr(notification_hub, "dispatch_notification", lambda **kw: rufe.append(kw))
    monkeypatch.setattr(fsh, "_LOCAL_ALERT_LAST_TS", time.time() - 5)

    assert fsh._notify_local_alert("Dead-Man", "erneut") is False
    assert rufe == [], "Alarm wurde im 120-s-Takt erneut zugestellt (Spam)"


def test_welle_23_hub_fehler_wird_gemeldet_nicht_geworfen(monkeypatch):
    from backend import fleet_self_healing as fsh
    from backend.notification_hub import notification_hub

    def _boom(**_kwargs):
        raise RuntimeError("Hub nicht erreichbar")

    monkeypatch.setattr(notification_hub, "dispatch_notification", _boom)
    monkeypatch.setattr(fsh, "_LOCAL_ALERT_LAST_TS", 0.0)

    assert fsh._notify_local_alert("Dead-Man", "x") is False


def test_welle_23_status_kippt_nicht_bei_zugestelltem_alarm():
    from backend.fleet_self_healing import _recovery_status

    assert _recovery_status(0, False) == "ok"
    assert _recovery_status(3, False) == "degraded", "ohne zugestellten Alarm muss es degraded bleiben"
    assert _recovery_status(3, True) == "degraded", (
        "N10-F03: ein toter externer Alarmkanal bleibt sichtbar 'degraded' — die lokale\n"
        "Zustellung ist ein Zusatz-Signal (alert_delivered_locally), kein Freibrief."
    )
