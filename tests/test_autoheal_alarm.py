"""Der externe Waechter meldet Fehlschlaege ausserhalb von Archon."""

import json

import scripts.archon_autoheal as autoheal


def _fang_ab(monkeypatch, fehler=None):
    gesendet = []

    class _Antwort:
        def __enter__(self):
            return self

        def __exit__(self, *_):
            return False

    def _urlopen(request, timeout):
        gesendet.append((request.full_url, json.loads(request.data)[0]))
        if fehler:
            raise fehler
        return _Antwort()

    monkeypatch.setattr(autoheal, "_ACTIVE_ALERTS", {})
    monkeypatch.setattr(autoheal.urllib.request, "urlopen", _urlopen)
    return gesendet


def test_alarm_und_entwarnung_gehen_an_den_alertmanager(monkeypatch):
    gesendet = _fang_ab(monkeypatch)
    autoheal._report_critical("autoheal_restart_failed", "Container gestoppt.")
    autoheal._report_critical("autoheal_restart_failed", "", active=False)

    (url, alarm), (_, ende) = gesendet
    assert url.endswith("/api/v2/alerts")
    assert alarm["labels"]["severity"] == "critical"
    assert alarm["labels"] == ende["labels"] and alarm["startsAt"] == ende["startsAt"]
    assert ende["endsAt"] < alarm["endsAt"]


def test_ohne_alarm_keine_entwarnung(monkeypatch, capsys):
    gesendet = _fang_ab(monkeypatch)
    autoheal._report_critical("autoheal_restart_failed", "", active=False)
    assert gesendet == [] and capsys.readouterr().out == ""


def test_fehlende_zustellung_steht_im_protokoll(monkeypatch, capsys):
    _fang_ab(monkeypatch, fehler=OSError("weg"))
    autoheal._report_critical("autoheal_restart_failed", "Container gestoppt.")
    ausgabe = capsys.readouterr().out
    assert "Container gestoppt." in ausgabe and "nicht zugestellt" in ausgabe
