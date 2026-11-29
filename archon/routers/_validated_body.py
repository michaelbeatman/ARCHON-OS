"""Pydantic-Basis: TypedBody extra="ignore", PassthroughBody ratchetiert extra="allow";
as_payload bleibt tolerant gegen Dicts (HTTP-Validierung bleibt aktiv)."""

from typing import Any, Dict, Optional
from pydantic import BaseModel, ConfigDict, Field
class TypedBody(BaseModel):
    model_config = ConfigDict(extra="ignore")

class PassthroughBody(BaseModel):
    """Fuer Handler, die den kompletten Payload an Services weitergeben."""
    model_config = ConfigDict(extra="allow")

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

def as_payload(value, exclude_none: bool = False) -> Dict[str, Any]:
    if hasattr(value, "model_dump"):
        return value.model_dump(exclude_none=exclude_none)
    return dict(value)
