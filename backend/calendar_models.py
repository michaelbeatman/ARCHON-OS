"""
backend/calendar_models.py
===========================
P3-B: Pydantic-v2 Request-Modelle des Operations-Kalenders (unveraendert).
"""

from __future__ import annotations

from typing import Annotated, Any, Dict, List, Optional, Union

from pydantic import BaseModel, ConfigDict, Field


class _CalendarEventBase(BaseModel):
    model_config = ConfigDict(extra="ignore")
    title: Optional[str] = Field(None, max_length=500)
    start: Optional[str] = Field(None, max_length=64)
    end: Optional[str] = Field(None, max_length=64)
    date: Optional[str] = Field(None, max_length=32)
    time: Optional[str] = Field(None, max_length=16)
    all_day: Optional[bool] = None
    category: Optional[str] = Field(None, max_length=64)
    location: Optional[str] = Field(None, max_length=300)
    meeting_url: Optional[str] = Field(None, max_length=1000)
    attendees: Optional[str] = Field(None, max_length=2000)
    resource: Optional[str] = Field(None, max_length=200)
    allow_conflict: Optional[bool] = None
    reminder_min: Optional[int] = Field(None, ge=0, le=10080)
    recurrence: Optional[str] = Field(None, max_length=32)
    # Pydantic-v2: Annotated statt conint() im Annotationsausdruck (mypy kann
    # Funktionsaufrufe in Typannotationen nicht auflösen).
    recurrence_days: Optional[List[Annotated[int, Field(ge=0, le=6)]]] = Field(None, max_length=7)
    recurrence_until: Optional[str] = Field(None, max_length=32)
    color: Optional[str] = Field(None, max_length=64)
    trigger_workflow_id: Optional[str] = Field(None, max_length=128)
    notes: Optional[str] = Field(None, max_length=20000)
    company_id: Optional[str] = Field(None, max_length=128)


class CalendarEventCreateRequest(_CalendarEventBase):
    title: str = Field(min_length=1, max_length=500)


class CalendarEventUpdateRequest(_CalendarEventBase):
    occurrence_date: Optional[str] = Field(None, max_length=32)
    rsvp_status: Optional[Dict[str, Any]] = None


class CalendarRsvpRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    email: Optional[str] = Field(None, max_length=320)
    status: Optional[str] = Field(None, max_length=32)


class CalendarEventPushRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    source_id: Optional[str] = Field(None, max_length=128)


class BookingTypeUpsertRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    slug: str = Field(min_length=1, max_length=200)
    title: Optional[str] = Field(None, max_length=300)
    duration_min: int = Field(30, ge=15, le=240)
    buffer_before_min: int = Field(0, ge=0, le=60)
    buffer_after_min: int = Field(0, ge=0, le=60)
    max_per_day: int = Field(4, ge=1, le=24)
    brand_name: Optional[str] = Field(None, max_length=200)
    brand_color: Optional[str] = Field(None, max_length=64)
    welcome_text: Optional[str] = Field(None, max_length=2000)
    team_members: Union[str, List[str]] = ""
    price_eur: float = Field(0.0, ge=0, le=1_000_000)
    questions: Union[str, List[str]] = ""


class PublicBookingRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    name: str = Field(min_length=1, max_length=200)
    email: Optional[str] = Field(None, max_length=320)
    start: str = Field(min_length=1, max_length=64)
    end: Optional[str] = Field(None, max_length=64)
    notes: Optional[str] = Field(None, max_length=5000)
    payment_reference: Optional[str] = Field(None, max_length=300)
    answers: Optional[Dict[str, Any]] = None


class CalendarSourceUpsertRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    name: str = Field(min_length=1, max_length=200)
    url: str = Field(min_length=1, max_length=2000)
    id: Optional[str] = Field(None, max_length=128)
    provider: Optional[str] = Field(None, max_length=64)
    username: Optional[str] = Field(None, max_length=200)
    password: Optional[str] = Field(None, max_length=500)
    access_token: Optional[str] = Field(None, max_length=2000)
    refresh_token: Optional[str] = Field(None, max_length=2000)
    expires_at: Optional[str] = Field(None, max_length=64)
    two_way_sync: bool = False
    color: Optional[str] = Field(None, max_length=64)
    enabled: bool = True


class IcsTextRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    ics_text: Optional[str] = Field(None, max_length=5_000_000)


class ResourcesSaveRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    resources: List[str] = Field(default_factory=list, max_length=500)


class CalendarTextRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: Optional[str] = Field(None, max_length=10_000)
    preview: bool = False


class OAuthClientConfig(BaseModel):
    model_config = ConfigDict(extra="ignore")
    client_id: Optional[str] = Field(None, max_length=500)
    client_secret: Optional[str] = Field(None, max_length=500)


class OAuthConfigSaveRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    google: Optional[OAuthClientConfig] = None
    outlook: Optional[OAuthClientConfig] = None


class WebhookWatchRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    webhook_url: Optional[str] = Field(None, max_length=2000)

__all__ = [
    "_CalendarEventBase",
    "CalendarEventCreateRequest",
    "CalendarEventUpdateRequest",
    "CalendarRsvpRequest",
    "CalendarEventPushRequest",
    "BookingTypeUpsertRequest",
    "PublicBookingRequest",
    "CalendarSourceUpsertRequest",
    "IcsTextRequest",
    "ResourcesSaveRequest",
    "CalendarTextRequest",
    "OAuthClientConfig",
    "OAuthConfigSaveRequest",
    "WebhookWatchRequest",
]
