# -*- coding: utf-8 -*-
"""
backend/voice_pipeline.py — Archon OS Voice & Audio Pipeline

Ermöglicht Sprachverarbeitung für mobile Nutzung via Telegram und Dashboard:
1. Audio-Transkription (Voice-to-Text via Groq, OpenAI, Gemini oder OmniRoute)
2. Sprachausgabe (Text-to-Speech via edge-tts mit de-DE-ConradNeural)
3. Telegram Voice Relay: Eingehende Sprachmemos (.ogg/Opus) empfangen, transkribieren,
   an den Ziel-Agenten übergeben und optional als Sprachnachricht zurücksenden.
"""

import asyncio
import base64
import functools
import logging
import os
import tempfile
from pathlib import Path
from typing import Optional, Tuple

logger = logging.getLogger("archon_os.voice")

TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "").strip()
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "").strip()
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "").strip()
GOOGLE_API_KEY = os.environ.get("GOOGLE_API_KEY", "").strip()

DEFAULT_VOICE = "de-DE-ConradNeural"

# M8a/D12: Der Router erkennt diesen Prefix als service-unverfügbar. Ein
# Fehlschlag darf nie als fertiges Transkript („success“) durchgereicht werden.
_VOICE_FAILURE_PREFIX = "[Sprachnachricht empfangen, aber kein Whisper-"


def _voice_failure_text(error_codes: list[str]) -> str:
    """Ehrliche Datenlücke mit den echten Fehlercodes der Versuche."""
    codes = []
    for code in error_codes or []:
        cleaned = str(code or "").strip()
        if cleaned and cleaned not in codes:
            codes.append(cleaned)
    detail = ";".join(codes) if codes else "UNKNOWN"
    return (
        _VOICE_FAILURE_PREFIX + "/Gemini-Transkript — TRANSCRIPTION_UNAVAILABLE: "
        + detail + "; kein Text — Datenlücke]"
    )


async def transcribe_audio_file(file_path: str, language: str = "de") -> str:
    """
    Transkribiert eine Audiodatei (.ogg, .mp3, .wav, .m4a) zu Text.
    Nutzt prioritär Groq Whisper, OpenAI Whisper oder Google Gemini API.
    """
    p = Path(file_path)

    def _read_audio() -> bytes:
        if not p.exists():
            raise FileNotFoundError(f"Audiodatei nicht gefunden: {file_path}")
        return p.read_bytes()

    audio_bytes = await asyncio.to_thread(_read_audio)
    return await transcribe_audio_bytes(audio_bytes, filename=p.name, language=language)


def _gate_cloud_voice_dispatch(url: str, *, provider: str, model: str,
                               metadata: dict, data_category: str = "general") -> dict:
    """F-022: ein gemeinsames Egress+DLP-Gate fuer ALLE Cloud-Audio-Zweige.

    Vorher hatte nur der Groq-Zweig die URL-Firewall; OpenAI, Gemini und TTS
    schickten Audio/PII ohne Pre-Flight-Gate und ohne Maskierung nach draussen.
    """
    from backend.llm_egress_guard import (
        ZeroEgressBlockedError,
        enforce_egress_firewall_for_url,
        evaluate_and_gate_llm_dispatch,
        sanitize_outbound_llm_payload,
    )
    enforce_egress_firewall_for_url(url, agent_id="voice_pipeline")
    gate = evaluate_and_gate_llm_dispatch(
        agent_id="voice_pipeline",
        provider=provider,
        model=model,
        messages=[{"role": "user", "content": "audio transcription metadata"}],
        explicit_category=data_category,
        intended_url=url,
    )
    if not gate.get("allowed", True):
        raise ZeroEgressBlockedError(
            "Voice-Dispatch durch Egress-Gate blockiert.",
            error_code=gate.get("error_code") or "VOICE_EGRESS_BLOCKED",
        )
    return sanitize_outbound_llm_payload(
        metadata, agent_id="voice_pipeline", is_local=bool(gate.get("routed_to_local"))
    ) or {}


def _audit_voice_dispatch(
    url: str,
    *,
    provider: str,
    model: str,
    http_status: int = 0,
    text: str = "",
    error: str = "",
    error_code: str = "",
    data_category: str = "voice_transcription",
) -> None:
    """D05-H1: signierter ``llm_dispatch``-Proof für jeden Cloud-Audio-Call.

    Erfolg (2xx/3xx + verwertbarer Text) → ``llm_call_dispatched``; HTTP-Fehler,
    Transportfehler oder leere Antwort → geblockter Proof mit ``error_code``.
    Auditfehler eskalieren als ``RuntimeError`` (D05-M1) und werden von den
    Aufrufern bewusst NICHT verschluckt.
    """
    from backend.llm_egress_guard import audit_dispatch_sync

    status = int(http_status or 0)
    completed = bool(text) and 200 <= status < 400
    audit_dispatch_sync(
        agent_id="voice_pipeline",
        provider=provider,
        model=model,
        target_endpoint=url,
        http_status=status,
        completed=completed,
        data_category=data_category,
        error_code=(
            "" if completed
            else (error_code or (
                "LLM_EMPTY_RESPONSE" if 200 <= status < 400 else f"LLM_HTTP_{status}"
            ))
        ),
        reason="" if completed else (error or "Keine verwertbare Audio-Antwort."),
    )


async def _try_local_stt(data: bytes, filename: str, language: str, cfg: dict) -> Optional[str]:
    """Block 3A: Lokaler STT-Adapter (z. B. whisper.cpp / Handy-STT-Bridge).

    Akzeptiert ausschließlich Loopback-/Docker-Host-URLs (SSRF-geschützt),
    damit Spracheingaben auch im strikten Zero-Egress-Modus funktionieren.
    """
    from urllib.parse import urlparse

    from backend.privacy_router import _ALLOWED_LOCAL_LLM_HOSTS

    raw_url = str(os.getenv("LOCAL_STT_URL") or cfg.get("local_stt_url") or "").strip()
    if not raw_url:
        return None
    parsed = urlparse(raw_url)
    host = (parsed.hostname or "").strip().lower()
    if parsed.scheme not in ("http", "https") or host not in (_ALLOWED_LOCAL_LLM_HOSTS | {"localhost"}):
        logger.warning("[Voice] LOCAL_STT_URL '%s' abgelehnt (nur Loopback/Docker-Host erlaubt).", raw_url)
        return None
    try:
        import httpx
        files = {"file": (filename, data, "audio/ogg")}
        async with httpx.AsyncClient(timeout=30.0) as client:
            resp = await client.post(raw_url, files=files, data={"language": language, "model": "whisper-local"})
            if resp.status_code == 200:
                payload = resp.json()
                txt = str(payload.get("text", "") or "").strip()
                if txt:
                    logger.info("[Voice] Lokale STT-Transkription erfolgreich (%d Zeichen).", len(txt))
                    return txt
    except Exception as e:
        logger.warning("[Voice] Lokaler STT-Endpunkt nicht erreichbar (%s): %s", raw_url, e)
    return None


# Richtpreise in USD je Minute Ton. Die Laenge wird aus der Dateigroesse geschaetzt
# (Telegram-Sprachnachricht: rund 16 kbit/s), lieber etwas zu lang als zu kurz.
_VOICE_USD_PER_MINUTE = {"groq": 0.00185, "openai": 0.006, "gemini": 0.002}
_VOICE_BYTES_PER_MINUTE = 120_000


def _paid_voice_call(provider: str, model: str, data: bytes):
    from backend.budget_guard import paid_call

    minutes = max(1.0 / 6.0, len(data) / _VOICE_BYTES_PER_MINUTE)
    return paid_call(
        "voice_pipeline", model=model, provider=provider, input_tokens=1, max_output_tokens=0,
        cost_usd=round(minutes * _VOICE_USD_PER_MINUTE[provider], 6),
    )


def _budget_stop_as_notice(transcribe):
    """Bei erreichtem Budget kommt der ehrliche Hinweis statt eines Texts."""
    @functools.wraps(transcribe)
    async def wrapper(*args, **kwargs) -> str:
        from backend.budget_guard import BudgetStop

        try:
            return await transcribe(*args, **kwargs)
        except BudgetStop as stop:
            logger.warning("[Voice] Cloud-Transkription gestoppt: %s", stop.message)
            return _voice_failure_text([stop.error_code])
    return wrapper


@_budget_stop_as_notice
async def transcribe_audio_bytes(data: bytes, filename: str = "audio.ogg", language: str = "de") -> str:
    """
    Transkribiert rohe Audio-Bytes (Zero-Egress-geschuetzt, inkl. lokalem STT-Hook).
    """
    # P0-4: is_zero_egress_active existiert nicht in llm_egress_guard →
    # ImportError; der TypeError mit data_category= liess den Guard nie laufen.
    from backend.llm_egress_guard import ZeroEgressBlockedError
    from backend.privacy_router import get_privacy_config

    attempt_errors: list[str] = []
    cfg = get_privacy_config()

    # 0. Lokales STT (whisper.cpp / Handy-STT-Bridge) immer zuerst versuchen, wenn konfiguriert
    local_txt = await _try_local_stt(data, filename, language, cfg)
    if local_txt:
        return local_txt

    if bool(cfg.get("zero_egress_strict")):
        logger.warning("[Voice] Zero-Egress aktiv & kein lokaler STT erreichbar — Cloud-Transkription blockiert.")
        return _voice_failure_text(["ZERO_EGRESS_BLOCKED"])

    # 1. Groq Whisper (extrem schnell & präzise)
    if GROQ_API_KEY:
        try:
            import httpx
            groq_url = "https://api.groq.com/openai/v1/audio/transcriptions"
            headers = {"Authorization": f"Bearer {GROQ_API_KEY}"}
            files = {"file": (filename, data, "audio/ogg")}
            data_fields = _gate_cloud_voice_dispatch(
                groq_url, provider="groq", model="whisper-large-v3",
                metadata={"model": "whisper-large-v3", "language": language},
            )
            with _paid_voice_call("groq", "whisper-large-v3", data) as call:
                async with httpx.AsyncClient(timeout=20.0) as client:
                    resp = await client.post(groq_url, headers=headers, files=files, data=data_fields)
                call.book_http_status(resp.status_code)
            txt = ""
            if resp.status_code == 200:
                result = resp.json()
                txt = str(result.get("text", "") or "").strip()
            # D05-H1: Proof direkt nach der HTTP-Response. Auch ein
            # HTTP-Fehler oder leerer Body hinterlässt einen Block-Proof.
            _audit_voice_dispatch(
                groq_url, provider="groq", model="whisper-large-v3",
                http_status=resp.status_code, text=txt,
            )
            if txt:
                logger.info(f"[Voice] Transkription via Groq Whisper erfolgreich: {len(txt)} Zeichen")
                return txt
            attempt_errors.append(
                "LLM_HTTP_" + str(resp.status_code) if resp.status_code != 200 else "LLM_EMPTY_RESPONSE"
            )
        except ZeroEgressBlockedError:
            # D04/MED: der Block-Proof wurde bereits im Gate signiert
            # (chained_audit_log.record_llm_dispatch). Ein blockierter Dispatch
            # darf NIEMALS zum nächsten Cloud-Provider fallen.
            logger.error("[Voice] Groq-Dispatch durch Egress-Gate blockiert — kein Fallback.")
            raise
        except RuntimeError:
            # D05-M1: Audit-Schreibfehler nie verschlucken — hart eskalieren.
            raise
        except Exception as e:
            _audit_voice_dispatch(
                groq_url, provider="groq", model="whisper-large-v3",
                http_status=0, error=str(e), error_code="LLM_TRANSPORT_ERROR",
            )
            logger.warning(f"[Voice] Groq Whisper fehlgeschlagen: {e}")
            attempt_errors.append("LLM_TRANSPORT_ERROR")

    # 2. OpenAI Whisper
    if OPENAI_API_KEY:
        try:
            import httpx
            openai_url = "https://api.openai.com/v1/audio/transcriptions"
            headers = {"Authorization": f"Bearer {OPENAI_API_KEY}"}
            files = {"file": (filename, data, "audio/ogg")}
            data_fields = _gate_cloud_voice_dispatch(
                openai_url, provider="openai", model="whisper-1",
                metadata={"model": "whisper-1", "language": language},
            )
            with _paid_voice_call("openai", "whisper-1", data) as call:
                async with httpx.AsyncClient(timeout=25.0) as client:
                    resp = await client.post(openai_url, headers=headers, files=files, data=data_fields)
                call.book_http_status(resp.status_code)
            txt = ""
            if resp.status_code == 200:
                result = resp.json()
                txt = str(result.get("text", "") or "").strip()
            # D05-H1: Proof direkt nach der HTTP-Response.
            _audit_voice_dispatch(
                openai_url, provider="openai", model="whisper-1",
                http_status=resp.status_code, text=txt,
            )
            if txt:
                logger.info(f"[Voice] Transkription via OpenAI Whisper erfolgreich: {len(txt)} Zeichen")
                return txt
            attempt_errors.append(
                "LLM_HTTP_" + str(resp.status_code) if resp.status_code != 200 else "LLM_EMPTY_RESPONSE"
            )
        except ZeroEgressBlockedError:
            logger.error("[Voice] OpenAI-Dispatch durch Egress-Gate blockiert — kein Fallback.")
            raise
        except RuntimeError:
            # D05-M1: Audit-Schreibfehler nie verschlucken — hart eskalieren.
            raise
        except Exception as e:
            _audit_voice_dispatch(
                openai_url, provider="openai", model="whisper-1",
                http_status=0, error=str(e), error_code="LLM_TRANSPORT_ERROR",
            )
            logger.warning(f"[Voice] OpenAI Whisper fehlgeschlagen: {e}")
            attempt_errors.append("LLM_TRANSPORT_ERROR")

    # 3. Google Gemini Audio-Inferenz — nur wenn ausdrücklich freigeschaltet.
    # Standard aus, weil jeder Aufruf das Google-Kontingent des Eigentümers belastet.
    def _google_voice_allowed() -> bool:
        return os.environ.get("ARCHON_GOOGLE_VOICE_ENABLED", "").strip().lower() in ("1", "true", "yes")

    if GOOGLE_API_KEY and _google_voice_allowed():
        try:
            import httpx
            b64_audio = base64.b64encode(data).decode("utf-8")
            url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent"
            payload = {
                "contents": [{
                    "parts": [
                        {"text": "Transkribiere diese deutsche Audiospur präzise und wortgetreu. Gib ausschließlich den transkribierten Text ohne Erklärung aus."},
                        {"inline_data": {"mime_type": "audio/ogg", "data": b64_audio}}
                    ]
                }]
            }
            # F-022: API-Key in den Header (nicht in die URL, damit er nicht
            # signiert/geloggt wird) und gemeinsames Egress+DLP-Gate.
            headers = {"x-goog-api-key": GOOGLE_API_KEY}
            _gate_cloud_voice_dispatch(
                url, provider="gemini", model="gemini-1.5-flash",
                metadata={"prompt": "audio transcription", "mime_type": "audio/ogg"},
            )
            with _paid_voice_call("gemini", "gemini-1.5-flash", data) as call:
                async with httpx.AsyncClient(timeout=25.0) as client:
                    resp = await client.post(url, json=payload, headers=headers)
                call.book_http_status(resp.status_code)
            txt = ""
            if resp.status_code == 200:
                res_json = resp.json()
                txt = str(
                    res_json["candidates"][0]["content"]["parts"][0]["text"] or ""
                ).strip()
            # D05-H1: Proof direkt nach der HTTP-Response.
            _audit_voice_dispatch(
                url, provider="gemini", model="gemini-1.5-flash",
                http_status=resp.status_code, text=txt,
            )
            if txt:
                logger.info(f"[Voice] Transkription via Gemini Flash erfolgreich: {len(txt)} Zeichen")
                return txt
            attempt_errors.append(
                "LLM_HTTP_" + str(resp.status_code) if resp.status_code != 200 else "LLM_EMPTY_RESPONSE"
            )
        except ZeroEgressBlockedError:
            logger.error("[Voice] Gemini-Dispatch durch Egress-Gate blockiert — kein Fallback.")
            raise
        except RuntimeError:
            # D05-M1: Audit-Schreibfehler nie verschlucken — hart eskalieren.
            raise
        except Exception as e:
            _audit_voice_dispatch(
                url, provider="gemini", model="gemini-1.5-flash",
                http_status=0, error=str(e), error_code="LLM_TRANSPORT_ERROR",
            )
            logger.warning(f"[Voice] Gemini Transkription fehlgeschlagen: {e}")

    # 4. Fallback: echte Datenlücke mit den tatsächlichen Fehlercodes.
    if attempt_errors:
        logger.warning("[Voice] Keine verwertbare Transkription: %s", ";".join(attempt_errors))
        return _voice_failure_text(attempt_errors)
    logger.info("[Voice] Kein API-Schlüssel für Whisper/Gemini hinterlegt.")
    return "[Sprachnachricht empfangen, aber kein Whisper- oder Gemini-API-Key konfiguriert]"


async def synthesize_speech(text: str, output_path: Optional[str] = None, voice: str = DEFAULT_VOICE) -> str:
    """
    Erzeugt aus Text eine natürliche deutsche Sprachausgabe (.mp3) via edge-tts.
    """
    clean_text = text.strip()
    if not clean_text:
        raise ValueError("Kein Text für Sprachsynthese übergeben.")

    # Bereinige Markdown-Tags für sauberes Vorlesen
    import re
    clean_text = re.sub(r"```.*?```", "[Codeblock übersprungen]", clean_text, flags=re.DOTALL)
    clean_text = re.sub(r"[`*#_~]", "", clean_text)
    clean_text = clean_text[:2000] # Maximale Leselänge für Sprachnotizen

    if not output_path:
        fd, output_path = tempfile.mkstemp(prefix="archon_voice_", suffix=".mp3")
        os.close(fd)

    # D04/MED: auch die Sprachsynthese ist ein externer Dispatch und läuft
    # deshalb über dasselbe Egress+DLP-Gate wie die Transkription. Vorher
    # wurde nur ein Boolean geprüft und Freitext unmaskiert an edge-tts
    # geschickt. Ist der Endpunkt nicht allowlistet, blockiert das Gate
    # fail-closed (kein stiller Cloud-Dispatch).
    tts_endpoint = os.environ.get(
        "ARCHON_VOICE_TTS_ENDPOINT",
        "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1",
    )
    safe = _gate_cloud_voice_dispatch(
        tts_endpoint, provider="edge-tts", model=voice,
        metadata={"prompt": clean_text}, data_category="voice_tts",
    )
    safe_text = str(safe.get("prompt") or "") if isinstance(safe, dict) else ""
    if not safe_text:
        raise RuntimeError("TTS-Payload wurde vom DLP-Gate verworfen — kein Dispatch.")

    try:
        import edge_tts
        communicate = edge_tts.Communicate(safe_text, voice=voice)
        await communicate.save(output_path)
        # D05-H1: auch die Sprachsynthese ist ein externer Dispatch und braucht
        # einen signierten Nachweis direkt nach der erfolgreichen Ausführung.
        _audit_voice_dispatch(
            tts_endpoint, provider="edge-tts", model=voice,
            http_status=200, text=safe_text, data_category="voice_tts",
        )
        logger.info(f"[Voice] Sprachsynthese erfolgreich gespeichert: {output_path} ({os.path.getsize(output_path)} Bytes)")
        return output_path
    except RuntimeError:
        # D05-M1: Audit-Schreibfehler nie verschlucken — hart eskalieren.
        raise
    except Exception as e:
        _audit_voice_dispatch(
            tts_endpoint, provider="edge-tts", model=voice,
            http_status=0, error=str(e), data_category="voice_tts",
        )
        logger.error(f"[Voice] Fehler bei edge-tts Sprachsynthese: {e}")
        raise


async def download_telegram_file(file_id: str, bot_token: Optional[str] = None) -> Tuple[bytes, str]:
    """
    Lädt eine Datei (z. B. Sprachnachricht) über die Telegram Bot API herunter.
    Gibt (file_bytes, filename) zurück.
    """
    token = bot_token or TELEGRAM_BOT_TOKEN
    if not token:
        raise ValueError("Kein TELEGRAM_BOT_TOKEN konfiguriert.")

    import httpx
    async with httpx.AsyncClient(timeout=30.0) as client:
        # 1. getFile
        r1 = await client.get(f"https://api.telegram.org/bot{token}/getFile?file_id={file_id}")
        d1 = r1.json()
        if not d1.get("ok"):
            raise RuntimeError(f"Telegram getFile Fehler: {d1.get('description')}")
        file_path = d1["result"]["file_path"]

        # 2. Download
        r2 = await client.get(f"https://api.telegram.org/file/bot{token}/{file_path}")
        return r2.content, os.path.basename(file_path)


async def send_telegram_voice(chat_id: str, audio_path: str, caption: Optional[str] = None, bot_token: Optional[str] = None) -> bool:
    """
    Sendet eine Sprachnachricht (.mp3/.ogg) an einen Telegram-Chat via sendVoice.
    """
    token = bot_token or TELEGRAM_BOT_TOKEN
    if not token or not chat_id:
        logger.warning("[Voice] Senden abgebrochen: Fehlender Bot-Token oder Chat-ID.")
        return False

    p = Path(audio_path)

    def _read_voice_bytes() -> Optional[bytes]:
        if not p.exists():
            return None
        return p.read_bytes()

    audio_bytes = await asyncio.to_thread(_read_voice_bytes)
    if audio_bytes is None:
        return False

    import httpx
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            files = {"voice": (p.name, audio_bytes, "audio/mpeg")}
            data = {"chat_id": chat_id}
            if caption:
                data["caption"] = caption[:1024]
            resp = await client.post(f"https://api.telegram.org/bot{token}/sendVoice", data=data, files=files)
            ok = resp.json().get("ok", False)
            if ok:
                logger.info(f"[Voice] Sprachnachricht erfolgreich an Telegram {chat_id} übermittelt.")
            else:
                logger.warning(f"[Voice] Telegram sendVoice abgewiesen: {resp.text}")
            return ok
    except Exception as ex:
        logger.error(f"[Voice] Fehler beim Senden an Telegram: {ex}")
        return False


def detect_target_agent(transcript: str) -> Tuple[str, str]:
    """
    Ermittelt aus dem Transkript den Ziel-Agenten anhand von Präfixen oder Rufnamen.
    Gibt (agent_id, bereinigter_text) zurück.
    """
    clean = transcript.strip()
    lower = clean.lower()

    agent_triggers = {
        "/robert": "robert",
        "robert": "robert",
        "/anwalt": "anwalt",
        "anwalt": "anwalt",
        "/steuerberater": "steuerberater",
        "steuerberater": "steuerberater",
        "/katharina": "katharina",
        "katharina": "katharina",
        "/hermes": "hermes-researcher",
        "recherche": "hermes-researcher"
    }

    for trigger, aid in agent_triggers.items():
        if lower.startswith(trigger):
            remainder = clean[len(trigger):].strip(" ,;:-")
            return aid, remainder or clean

    return "robert", clean
