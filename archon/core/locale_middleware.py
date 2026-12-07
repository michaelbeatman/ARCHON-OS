"""
Locale Middleware: setzt request.state.lang aus Accept-Language Header.
Wird von Exception-Handler und Routern für server-seitige Lokalisierung genutzt.
"""

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

SUPPORTED_LANGUAGES = {"de", "en", "es", "fr", "it", "nl", "pt", "ru", "ja", "ko", "zh"}


class LocaleMiddleware(BaseHTTPMiddleware):
    """Extrahiert Sprache aus Request und setzt request.state.lang."""

    async def dispatch(self, request: Request, call_next):
        path = request.url.path
        if path.startswith("/static/") or path.startswith("/assets/"):
            request.state.lang = "de"
            response = await call_next(request)
            if not path.startswith("/static/avatars/") and "cache-control" not in response.headers:
                if "v" in request.query_params or path.startswith("/static/vendor/") or path.startswith("/assets/"):
                    response.headers["Cache-Control"] = "public, max-age=86400"
                else:
                    response.headers["Cache-Control"] = "public, max-age=300"
            return response
        lang = request.cookies.get("archon_language", "")
        if lang not in SUPPORTED_LANGUAGES:
            for lang_code in request.headers.get("accept-language", "").split(","):
                lang_code = lang_code.split(";")[0].strip().lower()
                if lang_code in SUPPORTED_LANGUAGES:
                    lang = lang_code
                    break
                base = lang_code.split("-")[0]
                if base in SUPPORTED_LANGUAGES:
                    lang = base
                    break
        request.state.lang = lang if lang in SUPPORTED_LANGUAGES else "de"
        response = await call_next(request)
        response.headers["Vary"] = "Accept-Language, Cookie"
        return response
