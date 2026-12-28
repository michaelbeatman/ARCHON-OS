import asyncio

import httpx
import pytest

from archon.routers import system


@pytest.mark.parametrize(
    ("docker_code", "names", "status", "counted"),
    [
        (200, ["/hermes"], "healthy", False),
        (200, ["/hermes", "/hermes-dashboard"], "unhealthy", True),
        (403, [], "unhealthy", True),
    ],
)
def test_dashboard_counts_only_when_container_exists(monkeypatch, docker_code, names, status, counted):
    def answer(request):
        if request.url.path == "/containers/json":
            return httpx.Response(docker_code, json=[{"Names": [name]} for name in names])
        if request.url.port in (9119, 9120):
            raise httpx.ConnectError("nicht da")
        return httpx.Response(200, json={})

    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(answer)) as client:
            monkeypatch.setattr(system, "_get_system_http_client", lambda: client)
            monkeypatch.setattr(system, "_HEALTH_CACHE", None)
            monkeypatch.setattr(system, "_HEALTH_CACHE_TS", 0.0)
            return await system.api_system_health()

    result = asyncio.run(run())

    assert result["status"] == status
    assert ("hermes_dashboard" in result["services"]) is counted
