"""
backend/concurrency_throttle.py
Konfigurierbare Concurrency-Drosselung mit Prioritäts-Preemption Scheduler (Pillar 1).
Ordnet wartende Aufgaben nach Prioritätsstufen:
- P3 (Dringend / Direkter Chat): Höchste Priorität, rückt an Slot-Spitze vor
- P2 (Normal / Geplante Aufgaben): Standard-Abarbeitung
- P1 (Routine / Hintergrund-Recherche): Nachrangig
Die Obergrenze max_concurrent_agents ist zur Laufzeit frei skalierbar.
"""
import logging
_archon_exc_logger = logging.getLogger("concurrency_throttle")

import os
import sys
import json
import time
import asyncio
import heapq
import threading
from types import MappingProxyType
from typing import Dict, Any, Optional, List, Mapping

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SETTINGS_FILE = os.path.join(WORKSPACE_DIR, "settings.json")

# W5: settings.json wurde pro wartendem Agenten (~1/s) neu gelesen und
# geparst. Kurzer TTL-Cache, Invalidierung beim Speichern.
# F-059: Ein EINZIGER unveraenderlicher Wert; die Referenz-Zuweisung ist
# atomar. Double-Check unter Lock macht den TTL-Rebuild single-flight, damit
# Event-Loop und FastAPI-Threadpool sich nicht gegenseitig ueberschreiben.
_CONFIG_CACHE_LOCK = threading.Lock()
# Der Cache ist ein unveraenderliches (ts, cfg)-Paar; die Werte haben
# unterschiedliche Typen, daher Mapping[str, Any] statt des inferierten
# MappingProxyType[str, float | None].
_CONFIG_CACHE: Mapping[str, Any] = MappingProxyType({"ts": 0.0, "cfg": None})
_CONFIG_TTL = 5.0


def get_concurrency_config() -> Dict[str, Any]:
    global _CONFIG_CACHE
    now = time.time()
    cached = _CONFIG_CACHE
    cfg = cached["cfg"]
    if cfg is not None and (now - cached["ts"]) < _CONFIG_TTL:
        return dict(cfg)

    with _CONFIG_CACHE_LOCK:
        cached = _CONFIG_CACHE
        now = time.time()
        cfg = cached["cfg"]
        if cfg is not None and (now - cached["ts"]) < _CONFIG_TTL:
            return dict(cfg)
        cfg = {
            "max_concurrent_agents": 4,
            "queue_timeout_seconds": 60
        }
        if os.path.exists(SETTINGS_FILE):
            try:
                with open(SETTINGS_FILE, "r", encoding="utf-8") as f:
                    s = json.load(f)
                    if "concurrency" in s and isinstance(s["concurrency"], dict):
                        cfg.update(s["concurrency"])
            except Exception as _exc:
                _archon_exc_logger.debug("[concurrency_throttle] Ignorierte Ausnahme (Z.32): %s", _exc)
        _CONFIG_CACHE = MappingProxyType({"ts": now, "cfg": dict(cfg)})
        return cfg

def save_concurrency_config(new_cfg: Dict[str, Any]) -> bool:
    global _CONFIG_CACHE
    try:
        from backend.settings_json import atomic_update_settings

        def _apply(current):
            current["concurrency"] = new_cfg

        atomic_update_settings(SETTINGS_FILE, _apply)
        # W5: Cache invalidieren — ebenfalls atomar und unter demselben Lock,
        # damit ein parallel laufender Rebuild die Invalidierung nicht verliert.
        with _CONFIG_CACHE_LOCK:
            _CONFIG_CACHE = MappingProxyType({"ts": 0.0, "cfg": None})
        return True
    except Exception as e:
        print(f"[ConcurrencyThrottle] Config save error: {e}", file=sys.stderr)
        return False
_BP_CACHE_LOCK = threading.Lock()
_BP_CACHE: Mapping[str, Any] = MappingProxyType({"ts": 0.0, "data": {}})
_BP_TTL = 2.0
def _cached_backpressure() -> Dict[str, Any]:
    global _BP_CACHE
    now = time.time()
    cached = _BP_CACHE
    data = cached["data"]
    if data and (now - cached["ts"]) < _BP_TTL:
        return data
    with _BP_CACHE_LOCK:
        cached = _BP_CACHE
        now = time.time()
        data = cached["data"]
        if data and (now - cached["ts"]) < _BP_TTL:
            return data
        from backend.resource_backpressure import resource_backpressure_protector
        data = resource_backpressure_protector.check_health_and_backpressure()
        if not isinstance(data, dict):
            data = {}
        _BP_CACHE = MappingProxyType({"ts": now, "data": dict(data)})
        return _BP_CACHE["data"]
class PriorityConcurrencyThrottle:
    def __init__(self):
        self._active_slots: Dict[str, Any] = {}
        self._wait_queue: List[Any] = []  # Heap von (-priority, seq, slot_key, task_id, agent_id)
        self._seq = 0
        self._lock = asyncio.Lock()
        self._cond = asyncio.Condition(self._lock)
        self._snapshot_lock = threading.RLock()
        self._slot_keys_by_task: Dict[str, List[str]] = {}
        def _snapshot_inner() -> Dict[str, Any]:
            cfg = get_concurrency_config()
            max_slots = max(1, int(cfg.get("max_concurrent_agents", 4)))
            active_keys = list(self._active_slots.keys())
            active_count = len(active_keys)
            queued_count = len(self._wait_queue)
            queue_preview = []
            for neg_p, _seq, _slot_key, t_id, a_id in sorted(self._wait_queue):
                queue_preview.append({"task_id": t_id, "agent_id": a_id, "priority": -neg_p})
            return {
                "active_agents": active_count,
                "max_concurrent_agents": max_slots,
                "available_slots": max(0, max_slots - active_count),
                "queued_tasks_count": queued_count,
                "queued_tasks": queue_preview[:5],
                "running_tasks": active_keys,
                "utilization_percent": round((active_count / max_slots) * 100, 1),
            }
        def _forget_inner( slot_key: str) -> None:
            info = self._active_slots.pop(slot_key, None)
            if isinstance(info, dict):
                keys = self._slot_keys_by_task.get(str(info.get("task_id") or ""), [])
                if slot_key in keys:
                    keys.remove(slot_key)
                if not keys:
                    self._slot_keys_by_task.pop(str(info.get("task_id") or ""), None)
        async def _status_async_inner() -> Dict[str, Any]:
            """Konsistenter Snapshot unter dem Producer/Consumer-Condition-Lock."""
            async with self._cond:
                with self._snapshot_lock:
                    return self._status_snapshot()
        self._status_snapshot = _snapshot_inner
        self._forget_slot = _forget_inner
        self.get_status_async = _status_async_inner
    async def acquire_slot(self, agent_id: str, task_id: str, priority: int = 2) -> str:
        """
        Versucht einen Ausführungs-Slot zu belegen. Rückgabe ist der echte
        Slot-Key (truthy) oder "" bei Timeout — bei doppelter task_id иначе
        nicht mehr unterscheidbar.
        Tasks mit höherer Priorität überholen in der Schlange.
        """
        cfg = await asyncio.to_thread(get_concurrency_config)
        max_slots = max(1, int(cfg.get("max_concurrent_agents", 4)))
        timeout = float(cfg.get("queue_timeout_seconds", 60))
        try:
            bp = await asyncio.to_thread(_cached_backpressure)
            if bp.get("backpressure_active"):
                max_slots = max(1, max_slots // 2)
        except Exception as bp_init_exc:
            _archon_exc_logger.warning(
                "[ConcurrencyThrottle] Initialer Backpressure-Check fehlgeschlagen: %s", bp_init_exc
            )
            max_slots = 1
        loop = asyncio.get_running_loop()
        start_time = loop.time()
        registered = False
        slot_key = f"{task_id}#pending"
        try:
            while True:
                cfg_now = await asyncio.to_thread(get_concurrency_config)
                max_slots = max(1, int(cfg_now.get("max_concurrent_agents", max_slots)))
                try:
                    bp_now = await asyncio.to_thread(_cached_backpressure)
                    if bp_now.get("backpressure_active"):
                        max_slots = max(1, max_slots // 2)
                except Exception as bp_exc:
                    _archon_exc_logger.warning(
                        "[ConcurrencyThrottle] Backpressure-Check fehlgeschlagen "
                        "— konservativ auf 1 Slot drosseln: %s", bp_exc
                    )
                    max_slots = 1
                async with self._cond:
                    with self._snapshot_lock:
                        if not registered:
                            self._seq += 1
                            seq = self._seq
                            slot_key = task_id if (task_id not in self._active_slots and all(x[2] != task_id for x in self._wait_queue)) else f"{task_id}#{seq}"
                            heapq.heappush(self._wait_queue, (-int(priority), seq, slot_key, task_id, agent_id))
                            registered = True
                        if len(self._active_slots) < max_slots and self._wait_queue and self._wait_queue[0][2] == slot_key:
                            heapq.heappop(self._wait_queue)
                            self._active_slots[slot_key] = {
                                "task_id": task_id,
                                "agent_id": agent_id,
                                "priority": priority,
                                "started_at": loop.time(),
                                "slot_key": slot_key,
                            }
                            self._slot_keys_by_task.setdefault(task_id, []).append(slot_key)
                            return slot_key
                        remaining = timeout - (loop.time() - start_time)
                        if remaining <= 0:
                            self._wait_queue = [item for item in self._wait_queue if item[2] != slot_key]
                            heapq.heapify(self._wait_queue)
                            return ""
                    try:
                        await asyncio.wait_for(self._cond.wait(), timeout=min(remaining, 1.0))
                    except asyncio.TimeoutError:
                        pass  # naechster Durchlauf liest Config/Backpressure neu
        except asyncio.CancelledError:
            if registered:
                async with self._cond:
                    with self._snapshot_lock:
                        self._wait_queue = [item for item in self._wait_queue if item[2] != slot_key]
                        heapq.heapify(self._wait_queue)
            raise
    async def release_slot(self, task_id: str, slot_key: Optional[str] = None):
        """Gibt genau den Slot frei. Ohne expliziten Key gilt der älteste
        noch aktive Slot dieser task_id (FIFO) — nie ein fremder Slot."""
        async with self._cond:
            with self._snapshot_lock:
                target = str(slot_key or "").strip()
                if not target:
                    keys = self._slot_keys_by_task.get(str(task_id or "")) or []
                    target = keys[0] if keys else ""
                if target and target in self._active_slots:
                    self._forget_slot(target)
                elif task_id in self._active_slots:
                    self._forget_slot(task_id)
                else:
                    for key, info in list(self._active_slots.items()):
                        if info.get("task_id") == task_id:
                            self._forget_slot(key)
                            break
            self._cond.notify_all()
    def get_status(self) -> Dict[str, Any]:
        """Sync-Kompatibilität: konsistenter Snapshot für Threadpool-Consumer."""
        with self._snapshot_lock:
            return self._status_snapshot()
concurrency_throttle = PriorityConcurrencyThrottle()
