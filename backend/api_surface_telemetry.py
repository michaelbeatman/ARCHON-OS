"""Lightweight API-surface usage telemetry (WP-7: measure before shrinking).

Tracks per-(method, route_template) hits in memory with periodic non-blocking
atomic flushes to ``data/api_surface_usage.json``. Enables evidence-based
deprecation/removal of unreferenced ``/api/v2/*`` and legacy endpoints without
breaking external MCP clients, cron scripts, or webhooks.
"""
from __future__ import annotations

import json
import os
import tempfile
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, Mapping, Optional, Set, Tuple


def _atomic_write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp_api_tel_", suffix=".json", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, indent=2)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_name, str(path))
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise

_DEFAULT_STATE_PATH = Path(__file__).resolve().parents[1] / "data" / "api_surface_usage.json"
_MAX_TRACKED_ROUTES = 4096
_FLUSH_INTERVAL_SECONDS = 60.0
_FLUSH_HIT_THRESHOLD = 50


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_iso(ts: str) -> Optional[datetime]:
    if not ts:
        return None
    try:
        dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def _route_group(path: str) -> str:
    if path.startswith("/api/v2/content-machine"):
        return "/api/v2/content-machine"
    if path.startswith("/api/v2/"):
        return "/api/v2"
    if path.startswith("/api/v1/"):
        return "/api/v1"
    if path.startswith("/api/operations"):
        return "/api/operations"
    if path.startswith("/api/"):
        return "/api/legacy"
    return "other"


class ApiSurfaceTelemetry:
    """Thread-safe, bounded route-template hit counter with atomic persistence."""

    def __init__(self, state_path: Optional[Path] = None) -> None:
        self._path: Path = Path(state_path) if state_path is not None else _DEFAULT_STATE_PATH
        self._lock = threading.RLock()
        self._loaded = False
        self._started_at: str = _utc_now_iso()
        self._routes: Dict[str, Dict[str, Any]] = {}
        self._dirty_hits = 0
        self._last_flush = time.monotonic()
        self._flush_in_flight = False

    def _ensure_loaded_locked(self) -> None:
        if self._loaded:
            return
        self._loaded = True
        if not self._path.is_file():
            return
        try:
            raw = json.loads(self._path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                started = raw.get("started_at")
                if isinstance(started, str) and started.strip():
                    self._started_at = started.strip()
                routes = raw.get("routes")
                if isinstance(routes, dict):
                    for k, v in routes.items():
                        if isinstance(k, str) and isinstance(v, dict) and len(self._routes) < _MAX_TRACKED_ROUTES:
                            self._routes[k] = dict(v)
        except Exception:
            pass

    def record_hit(self, method: str, route_template: str, status_code: int = 200) -> None:
        if not route_template or not route_template.startswith("/api"):
            return
        key = f"{method.upper()} {route_template}"
        now_iso = _utc_now_iso()
        should_flush = False
        with self._lock:
            self._ensure_loaded_locked()
            entry = self._routes.get(key)
            if entry is None:
                if len(self._routes) >= _MAX_TRACKED_ROUTES:
                    return
                entry = {
                    "method": method.upper(),
                    "path": route_template,
                    "hits": 0,
                    "status_2xx": 0,
                    "status_4xx": 0,
                    "status_5xx": 0,
                    "first_seen": now_iso,
                    "last_seen": now_iso,
                }
                self._routes[key] = entry
            entry["hits"] = int(entry.get("hits", 0)) + 1
            entry["last_seen"] = now_iso
            if 200 <= status_code < 400:
                entry["status_2xx"] = int(entry.get("status_2xx", 0)) + 1
            elif 400 <= status_code < 500:
                entry["status_4xx"] = int(entry.get("status_4xx", 0)) + 1
            elif status_code >= 500:
                entry["status_5xx"] = int(entry.get("status_5xx", 0)) + 1

            self._dirty_hits += 1
            now_mono = time.monotonic()
            if (
                not self._flush_in_flight
                and (
                    self._dirty_hits >= _FLUSH_HIT_THRESHOLD
                    or (now_mono - self._last_flush) >= _FLUSH_INTERVAL_SECONDS
                )
            ):
                self._flush_in_flight = True
                should_flush = True

        if should_flush:
            t = threading.Thread(target=self._flush_background, daemon=True)
            t.start()

    def record_request(self, request: Any, status_code: int = 200) -> None:
        try:
            scope = getattr(request, "scope", None)
            if not isinstance(scope, Mapping):
                return
            route = scope.get("route")
            route_path = getattr(route, "path", None)
            if not isinstance(route_path, str) or not route_path.startswith("/api"):
                return
            method = str(getattr(request, "method", "GET") or "GET").upper()
            self.record_hit(method, route_path, int(status_code))
        except Exception:
            return

    def _snapshot_locked(self) -> Dict[str, Any]:
        return {
            "schema_version": 1,
            "started_at": self._started_at,
            "updated_at": _utc_now_iso(),
            "route_count": len(self._routes),
            "routes": {k: dict(v) for k, v in sorted(self._routes.items())},
        }

    def _flush_background(self) -> None:
        try:
            self.flush_now()
        finally:
            with self._lock:
                self._flush_in_flight = False

    def flush_now(self) -> bool:
        with self._lock:
            self._ensure_loaded_locked()
            payload = self._snapshot_locked()
            self._dirty_hits = 0
            self._last_flush = time.monotonic()
        try:
            _atomic_write_json(self._path, payload)
            return True
        except Exception:
            return False

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            self._ensure_loaded_locked()
            return self._snapshot_locked()

    def observation_days(self) -> float:
        with self._lock:
            self._ensure_loaded_locked()
            started = _parse_iso(self._started_at)
        if started is None:
            return 0.0
        delta = datetime.now(timezone.utc) - started
        return round(max(0.0, delta.total_seconds() / 86400.0), 2)

    def reset_for_tests(self, state_path: Path) -> None:
        with self._lock:
            self._path = Path(state_path)
            self._loaded = False
            self._started_at = _utc_now_iso()
            self._routes = {}
            self._dirty_hits = 0
            self._last_flush = time.monotonic()
            self._flush_in_flight = False


def _iter_leaf_routes(routes: Iterable[Any], prefix: str = "") -> Iterable[Tuple[str, Any]]:
    for route in routes:
        orig_router = getattr(route, "original_router", None)
        if orig_router is not None:
            inc_ctx = getattr(route, "include_context", None)
            inc_prefix = str(getattr(inc_ctx, "prefix", "") or "")
            yield from _iter_leaf_routes(getattr(orig_router, "routes", ()), prefix + inc_prefix)
            continue
        sub_routes = getattr(route, "routes", None)
        if sub_routes:
            sub_prefix = str(getattr(route, "prefix", "") or getattr(route, "path", "") or "")
            yield from _iter_leaf_routes(sub_routes, prefix + sub_prefix)
            continue
        path = getattr(route, "path", None)
        if isinstance(path, str):
            yield prefix + path, route


def extract_api_routes(app_routes: Iterable[Any]) -> list[Dict[str, Any]]:
    """Extract normalized ``/api*`` FastAPI routes recursively from ``app.routes``."""
    seen: Set[Tuple[str, str]] = set()
    extracted: list[Dict[str, Any]] = []
    for full_path, route in _iter_leaf_routes(app_routes):
        methods = getattr(route, "methods", None)
        if not full_path.startswith("/api") or not methods:
            continue
        deprecated = bool(getattr(route, "deprecated", False))
        tags = list(getattr(route, "tags", None) or [])
        for method in sorted(m.upper() for m in methods if m not in {"HEAD", "OPTIONS"}):
            key = (method, full_path)
            if key in seen:
                continue
            seen.add(key)
            extracted.append(
                {
                    "key": f"{method} {full_path}",
                    "method": method,
                    "path": full_path,
                    "group": _route_group(full_path),
                    "deprecated": deprecated,
                    "tags": tags,
                }
            )
    extracted.sort(key=lambda r: (r["path"], r["method"]))
    return extracted


def build_audit_report(
    app_routes: Iterable[Any],
    telemetry: Optional[ApiSurfaceTelemetry] = None,
    static_referenced_paths: Optional[Set[str]] = None,
    min_observation_days: int = 30,
) -> Dict[str, Any]:
    """Compare registered API routes against live hits and optional static refs."""
    tel = telemetry or api_surface_telemetry
    snap = tel.snapshot()
    live_map: Dict[str, Dict[str, Any]] = snap.get("routes", {})
    obs_days = tel.observation_days()
    routes = extract_api_routes(app_routes)
    static_set = static_referenced_paths or set()

    by_group: Dict[str, Dict[str, int]] = {}
    active_routes: list[Dict[str, Any]] = []
    zero_usage_candidates: list[Dict[str, Any]] = []
    deprecated_routes: list[str] = []

    for r in routes:
        grp = r["group"]
        bucket = by_group.setdefault(
            grp,
            {"total": 0, "live_active": 0, "static_only": 0, "zero_usage": 0, "deprecated": 0},
        )
        bucket["total"] += 1
        if r["deprecated"]:
            bucket["deprecated"] += 1
            deprecated_routes.append(r["key"])

        live = live_map.get(r["key"])
        hits = int(live.get("hits", 0)) if isinstance(live, dict) else 0
        has_static = r["path"] in static_set

        if hits > 0:
            bucket["live_active"] += 1
            active_routes.append({**r, "hits": hits, "last_seen": live.get("last_seen") if live else None})
        elif has_static:
            bucket["static_only"] += 1
        else:
            bucket["zero_usage"] += 1
            zero_usage_candidates.append(r)

    return {
        "started_at": snap.get("started_at"),
        "observation_days": obs_days,
        "min_observation_days": min_observation_days,
        "ready_for_removal": obs_days >= float(min_observation_days),
        "total_api_routes": len(routes),
        "live_active_count": len(active_routes),
        "deprecated_count": len(deprecated_routes),
        "zero_usage_candidate_count": len(zero_usage_candidates),
        "by_group": dict(sorted(by_group.items())),
        "top_active": sorted(active_routes, key=lambda x: x["hits"], reverse=True)[:25],
        "zero_usage_sample": [r["key"] for r in zero_usage_candidates[:50]],
    }


api_surface_telemetry = ApiSurfaceTelemetry(
    state_path=Path(os.environ.get("ARCHON_API_TELEMETRY_PATH", str(_DEFAULT_STATE_PATH)))
)
