"""Pydantic-Basis: TypedBody extra="ignore", PassthroughBody ratchetiert extra="allow"
mit harten Groessen-, Tiefen- und Knotengrenzen (B-04);
as_payload bleibt tolerant gegen Dicts (HTTP-Validierung bleibt aktiv)."""

from __future__ import annotations

import json
from typing import Any, Dict, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

PASSTHROUGH_MAX_BYTES = 2 * 1024 * 1024
PASSTHROUGH_MAX_DEPTH = 16
PASSTHROUGH_MAX_NODES = 10_000


def _check_payload_bounds(obj: Any, *, max_depth: int = PASSTHROUGH_MAX_DEPTH, max_nodes: int = PASSTHROUGH_MAX_NODES) -> None:
    nodes = 0
    stack: list[tuple[Any, int]] = [(obj, 0)]
    while stack:
        cur, depth = stack.pop()
        if depth > max_depth:
            raise ValueError(f"Payload-Verschachtelung ueberschreitet Maximum ({max_depth}).")
        nodes += 1
        if nodes > max_nodes:
            raise ValueError(f"Payload ueberschreitet maximale Elementanzahl ({max_nodes}).")
        if isinstance(cur, dict):
            for k, v in cur.items():
                if isinstance(k, str) and len(k) > 512:
                    raise ValueError("Payload-Schluessel ueberschreitet 512 Zeichen.")
                stack.append((v, depth + 1))
        elif isinstance(cur, list):
            for item in cur:
                stack.append((item, depth + 1))


class TypedBody(BaseModel):
    model_config = ConfigDict(extra="ignore")


class PassthroughBody(BaseModel):
    """Fuer Handler, die den kompletten Payload an Services weitergeben (mit DoS-Grenzen)."""

    model_config = ConfigDict(extra="allow")

    @model_validator(mode="after")
    def _enforce_passthrough_bounds(self) -> "PassthroughBody":
        dumped = self.model_dump()
        _check_payload_bounds(dumped)
        try:
            raw_len = len(json.dumps(dumped, ensure_ascii=False, default=str).encode("utf-8"))
        except Exception:
            raw_len = 0
        if raw_len > PASSTHROUGH_MAX_BYTES:
            raise ValueError(
                f"Payload ueberschreitet das Limit von {PASSTHROUGH_MAX_BYTES // (1024 * 1024)} MB."
            )
        return self


class StrictSettingsBody(TypedBody):
    """D09/M10: striktes Schema fuer POST /api/settings (extra="forbid")."""

    model_config = ConfigDict(extra="forbid")
    settings: Dict[str, Any] = Field(default_factory=dict, min_length=1)


class StrictMcpExecuteBody(TypedBody):
    """D09/M10: striktes Schema fuer api_skills_mcp_execute."""

    model_config = ConfigDict(extra="forbid")
    tool_name: str = Field(min_length=1, max_length=128)
    arguments: Dict[str, Any] = Field(default_factory=dict)
    agent_id: Optional[str] = Field(default=None, max_length=128)


def as_payload(value: Any, exclude_none: bool = False) -> Dict[str, Any]:
    if hasattr(value, "model_dump"):
        return value.model_dump(exclude_none=exclude_none)
    return dict(value)
