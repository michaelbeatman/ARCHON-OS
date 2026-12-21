"""Hermes Dashboard Backend API for archon-nexus-bridge (/api/plugins/archon-nexus-bridge/*)."""
from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..core import (
    fetch_nexus_catalog,
    install_arcx_extension,
    list_installed_extensions,
    run_arcx_extension,
)

router = APIRouter(tags=["archon-nexus-bridge"])


class InstallReq(BaseModel):
    extension_id: str


class RunReq(BaseModel):
    extension_id: str
    params: Optional[Dict[str, Any]] = None
    dry_run: bool = True


@router.get("/catalog")
def get_catalog() -> Dict[str, Any]:
    try:
        return fetch_nexus_catalog()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@router.get("/installed")
def get_installed() -> Dict[str, Any]:
    items = list_installed_extensions()
    return {"count": len(items), "items": items}


@router.post("/install")
def post_install(body: InstallReq) -> Dict[str, Any]:
    try:
        return install_arcx_extension(body.extension_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/run")
def post_run(body: RunReq) -> Dict[str, Any]:
    try:
        return run_arcx_extension(body.extension_id, params=body.params, dry_run=body.dry_run)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
