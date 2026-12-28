"""Connector fuer LinkedIn: Textbeitrag im eigenen Profil.

API: https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/share-on-linkedin
"""
from __future__ import annotations

from typing import Any, Dict, Mapping

from backend.arcx_connectors import (
    Api,
    Connector,
    ConnectorError,
    Inputs,
    Result,
    credential,
    run_connector,
)

_MAX_TEXT = 3000


def _connect(credentials: Mapping[str, str]) -> Api:
    token = credential(credentials, "LINKEDIN_ACCESS_TOKEN", "Zugriffstoken von LinkedIn")
    return Api("LinkedIn", "https://api.linkedin.com/v2", {"Authorization": f"Bearer {token}", "X-Restli-Protocol-Version": "2.0.0"})


async def _account(api: Api) -> Dict[str, Any]:
    account = await api.get_json("userinfo")
    if not isinstance(account, dict) or not account.get("sub"):
        raise ConnectorError("CONNECTOR_BAD_ANSWER", "LinkedIn nennt kein Profil. Hat das Token die Rechte openid und profile?")
    return account


async def check_account(api: Api, inputs: Inputs) -> Result:
    return Result(f"Verbunden mit dem Profil {(await _account(api)).get('name') or 'ohne Namen'}.")


async def create_post(api: Api, inputs: Inputs) -> Result:
    text = inputs.text("post_text")
    visibility = inputs.text("visibility").upper() or "PUBLIC"
    if not text or len(text) > _MAX_TEXT:
        raise ConnectorError("INPUT_INVALID", f"Der Beitrag braucht 1 bis {_MAX_TEXT} Zeichen, er hat {len(text)}.")
    if visibility not in ("PUBLIC", "CONNECTIONS"):
        raise ConnectorError("INPUT_INVALID", "Als Sichtbarkeit geht PUBLIC oder CONNECTIONS.")
    if inputs.text("attachment_path"):
        raise ConnectorError("INPUT_INVALID", "Anhänge kann dieser Baustein nicht. Es wurde nichts veröffentlicht. Bitte ohne Anhang starten.")
    author = (await _account(api))["sub"]
    answer = await api.post_json("ugcPosts", {
        "author": f"urn:li:person:{author}", "lifecycleState": "PUBLISHED",
        "specificContent": {"com.linkedin.ugc.ShareContent": {"shareCommentary": {"text": text}, "shareMediaCategory": "NONE"}},
        "visibility": {"com.linkedin.ugc.MemberNetworkVisibility": visibility}})
    post = str(answer.get("id") or "") if isinstance(answer, dict) else ""
    return Result("Beitrag veröffentlicht" + (f": https://www.linkedin.com/feed/update/{post}" if post else "."))


CONNECTOR = Connector("LinkedIn", _connect, read={"check_account": check_account}, write={"create_post": create_post})


async def run_aex(
    inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any], credentials: Mapping[str, str],
) -> Dict[str, Any]:
    return await run_connector(CONNECTOR, {**inputs, "action": inputs.get("action") or "create_post"}, artifact_dir, node, credentials)
