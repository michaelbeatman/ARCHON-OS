"""Der Shutdown-Schutz muss mit dem echten Uvicorn-Ablauf zusammenpassen."""

import asyncio
from pathlib import Path

import uvicorn
import uvicorn.server
import yaml


def test_beenden_fuehrt_die_aufraeumschritte_aus(monkeypatch):
    from backend import uvicorn_shutdown_guard as guard

    class _Server(uvicorn.server.Server):
        """Eigene Klasse, damit der Patch nicht in andere Tests hineinwirkt."""

        _archon_shutdown_patched = False
        _archon_total_shutdown_patched = False

    monkeypatch.setattr(uvicorn.server, "Server", _Server)
    assert guard.install() is True
    events = []

    async def app(scope, receive, send):
        assert scope["type"] == "lifespan"
        for step in ("startup", "shutdown"):
            await receive()
            events.append(step)
            await send({"type": f"lifespan.{step}.complete"})

    async def run():
        server = _Server(uvicorn.Config(app, host="127.0.0.1", port=0, log_config=None))
        # should_exit vor dem Start: Uvicorn faehrt hoch und direkt wieder herunter.
        server.should_exit = True
        await asyncio.wait_for(server._serve(), timeout=10)

    asyncio.run(run())
    assert events == ["startup", "shutdown"]


def test_docker_wartet_laenger_als_das_eigene_budget():
    from backend.uvicorn_shutdown_guard import TOTAL_SHUTDOWN_BUDGET_SECONDS

    compose = yaml.safe_load((Path(__file__).parents[1] / "docker-compose.yml").read_text(encoding="utf-8"))
    grace = str(compose["services"]["archon-os"]["stop_grace_period"])
    assert float(grace.removesuffix("s")) > TOTAL_SHUTDOWN_BUDGET_SECONDS
