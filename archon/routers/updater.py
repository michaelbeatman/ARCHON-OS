"""Router fuer Hermes Core Updates (/api/v1/hermes/update/*)."""
from __future__ import annotations

import logging

from fastapi import APIRouter, Body, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from pydantic import Field

from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._validated_body import TypedBody, as_payload

logger = logging.getLogger("archon.routers.updater")

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["updater"])


class HermesUpdateApplyBody(TypedBody):
    channel: str = Field(default="latest", min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    restart: bool = True


@router.get("/api/v1/hermes/update/check")
def api_hermes_update_check(force: bool = False):
    from backend import hermes_updater

    return hermes_updater.check_hermes_updates(force_refresh=force)


@router.post("/api/v1/hermes/update/apply")
def api_hermes_update_apply(
    request: Request,
    payload: HermesUpdateApplyBody = Body(default_factory=HermesUpdateApplyBody),
):
    data = as_payload(payload)
    from archon.core.provider_registry import get_provider
    app_main = get_provider("app_main")

    curr_user = app_main.get_current_user_from_request(request)
    if curr_user.get("role") != "admin":
        raise HTTPException(
            status_code=403, detail={"code": "updater_admin_required", "params": {}}
        )
    from backend import hermes_updater

    channel = data.get("channel", "latest")
    auto_restart = data.get("restart", True)
    return hermes_updater.apply_hermes_update(channel=channel, auto_restart=auto_restart)
