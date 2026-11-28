"""Implementierungen zweier main.py-Endpunkte ohne main.py-Interna.

Die Deklarationen bleiben in main.py; nur die Koerper wandern hierher. Damit
bleiben Include-Sequenz, Route-Contract und alle source-pinnenden Tests
unverändert, während die Fachlogik in einem eigenen Modul liegt.
"""

from __future__ import annotations

from fastapi.responses import Response


def prometheus_metrics_impl() -> Response:
    """Prometheus-konformer Metriken-Endpoint fuer Scraping und Monitoring."""
    try:
        from backend.metrics_collector import metrics_collector
        return Response(
            content=metrics_collector.generate_prometheus_metrics(),
            # OpenMetrics erlaubt Exemplare (`# {trace_id=...,span_id=...}`);
            # Prometheus ist mit exemplar-storage konfiguriert.
            media_type="application/openmetrics-text; version=1.0.0; charset=utf-8"
        )
    except Exception as e:
        return Response(content=f"# Error collecting metrics: {e}\n", status_code=500, media_type="text/plain")


def paperclip_agents_impl() -> dict:
    # C21: bisher `status: success` mit leerer Liste — ein totes Endpoint,
    # das eine funktionierende Integration vortaeuschte.
    return {
        "status": "not_configured",
        "agents": [],
        "message": "Paperclip-Integration ist nicht angebunden; es werden keine Agenten gemeldet.",
    }
