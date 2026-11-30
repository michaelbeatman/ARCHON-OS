"""Router /api/routergate — ausgelagerte Routen.

Automatisch aus main.py extrahiert (Critical-Hardening / Modularisierung).
Enthaelt nur Endpunkte ohne Abhaengigkeit zu main.py-Interna; gemeinsame
Helfer kommen aus archon.core.runtime.
"""

import asyncio
from typing import Optional

from fastapi import APIRouter, Body, HTTPException, Request
from fastapi import Depends as _ArchonDepends
from pydantic import BaseModel, ConfigDict, Field

import core_dispatcher  # noqa: F401
from archon.core.runtime import (  # noqa: F401
    DATA_DIR,
    MEMORY_DIR,
    OBSIDIAN_VAULT_DIR,
    SETTINGS_FILE,
    WORKSPACE_DIR,
    _load_json,
    _save_json,
    add_ticker,
    atomic_write_json,
    broadcast_event,
    ticker_entries,
)
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)])


class _RouterGateRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")


class ModelBenchmarkRequest(_RouterGateRequest):
    prompt: str = "Erstelle eine strukturierte Zusammenfassung der DSGVO-Kernpflichten."
    model_a: str = "deepseek/deepseek-chat"
    model_b: str = "anthropic/claude-3-5-sonnet"
    role: str = "Senior Analyst"


class EstimateCostRequest(_RouterGateRequest):
    prompt: str = ""
    model: str = "deepseek/deepseek-chat"
    expected_output_tokens: int = Field(default=1000, ge=0)
    task_budget_usd: float = Field(default=0.25, ge=0)


class HedgedCompletionRequest(_RouterGateRequest):
    prompt: str = "Test-Anfrage"
    primary_model: str = "openai/gpt-4o"
    fallback_model: Optional[str] = None
    hedge_delay_seconds: Optional[float] = None
    simulate_primary_latency_sec: Optional[float] = None
    simulate_fallback_latency_sec: float = 0.05
    # Nur explizit angeforderte Demo-Laeufe erzeugen synthetische Antworten.
    demo: bool = False


class BanditOutcomeRequest(_RouterGateRequest):
    model_id: str = "deepseek/deepseek-chat"
    success: bool = True
    latency_ms: float = Field(default=500.0, ge=0)
    # 01-07/A9: ein Outcome muss an einen echten Aufruf gebunden sein. Ohne
    # call_id ist ein success=True nicht belegbar und darf die Modellwahl nicht
    # verzerren.
    call_id: str = ""


@router.post("/api/router/benchmark")
async def api_run_model_benchmark(payload: ModelBenchmarkRequest = Body(...)):
    data = payload.model_dump()
    from backend.model_benchmarker import run_model_benchmark
    return await run_model_benchmark(
        prompt=data.get("prompt", "Erstelle eine strukturierte Zusammenfassung der DSGVO-Kernpflichten."),
        model_a=data.get("model_a", "deepseek/deepseek-chat"),
        model_b=data.get("model_b", "anthropic/claude-3-5-sonnet"),
        role=data.get("role", "Senior Analyst")
    )


@router.post("/api/router/estimate-cost")
def api_estimate_cost(request: Request, payload: EstimateCostRequest = Body(...)):
    require_admin_or_503(request)  # RBAC: Audit v3 Befund 2.2
    data = payload.model_dump()
    from backend.cost_estimator import estimate_prompt_cost
    return estimate_prompt_cost(
        prompt=data.get("prompt", ""),
        model_name=data.get("model", "deepseek/deepseek-chat"),
        expected_output_tokens=int(data.get("expected_output_tokens", 1000)),
        task_budget_usd=float(data.get("task_budget_usd", 0.25))
    )


@router.get("/api/router/benchmark/history")
def api_get_benchmark_history(limit: int = 25):
    from backend.model_benchmarker import get_benchmark_history
    return {"status": "success", "benchmarks": get_benchmark_history(limit=limit)}


@router.post("/api/router/hedged-completion")
async def api_hedged_completion(payload: HedgedCompletionRequest = Body(...)):
    """Produktivpfad fuer Latenz-Hedging (H-01-2/F042).

    Primär- und Fallback-Call sind echte Dispatcher-Coroutines; der Gewinner
    wird gegen deren echte Antworten verifiziert. ``demo: true`` erzeugt
    ausschliesslich einen explizit gekennzeichneten Simulationslauf.
    """
    data = payload.model_dump()
    from backend.speculative_hedger import make_dispatcher_coro, speculative_hedger

    prompt = str(data.get("prompt") or "Test-Anfrage")
    primary_model = str(data.get("primary_model") or "openai/gpt-4o")
    try:
        from backend.autonomy_settings import get_module_config
        _hedge_cfg = get_module_config("speculative_hedger")
    except Exception:
        _hedge_cfg = {}
    fallback_model = str(
        data.get("fallback_model") or _hedge_cfg.get("fallback_model") or "deepseek/deepseek-chat"
    )
    demo = bool(data.get("demo", False))
    primary_coro_fn = None if demo else make_dispatcher_coro(prompt, primary_model)
    fallback_coro_fn = None if demo else make_dispatcher_coro(prompt, fallback_model)

    try:
        result = await speculative_hedger.execute_hedged_call(
            prompt=prompt,
            primary_model=primary_model,
            fallback_model_override=fallback_model,
            hedge_delay_override=data.get("hedge_delay_seconds"),
            simulate_primary_latency_sec=data.get("simulate_primary_latency_sec"),
            simulate_fallback_latency_sec=float(data.get("simulate_fallback_latency_sec", 0.05)),
            primary_coro_fn=primary_coro_fn,
            fallback_coro_fn=fallback_coro_fn,
        )
    except asyncio.CancelledError:
        raise
    except Exception as hedge_exc:
        # R3-07-01: kein ungefilterter dispatcher_blocked-Traceback als 500.
        raise HTTPException(
            status_code=502,
            detail=f"hedged_completion_upstream_error: {type(hedge_exc).__name__}: {hedge_exc}",
        ) from hedge_exc
    # demo_only stammt jetzt aus der echten Verdrahtung (Coroutines vorhanden
    # oder nicht) und wird nicht mehr vom Endpoint ueberschrieben.
    result["demo_only"] = bool(demo or result.get("demo_only", False))
    if str(result.get("status") or "") != "success":
        error_code = str(result.get("error_code") or "")
        detail = str(result.get("error") or "")
        upstream = f"{error_code} {detail}"
        status_code = (
            503 if "dispatcher_blocked" in upstream or "TIMEOUT" in upstream or "UNAVAILABLE" in upstream
            else 502
        )
        raise HTTPException(
            status_code=status_code,
            detail={"error_code": error_code or "HEDGE_FAILED", "error": detail, "call_id": result.get("call_id")},
        )
    return result


@router.get("/api/router/hedged-stats")
def api_hedged_stats(request: Request):
    require_admin_or_503(request)  # RBAC: Audit v3 Befund 2.2
    from backend.speculative_hedger import speculative_hedger
    return speculative_hedger.get_stats()


@router.post("/api/router/bandit-outcome")
def api_bandit_record_outcome(payload: BanditOutcomeRequest = Body(...)):
    data = payload.model_dump()
    call_id = str(data.get("call_id") or "").strip()
    # 01-07/A9: ohne korrelierende call_id ist success=True nicht verifizierbar.
    # Ein leerer/manipulierter Body darf die Statistik (und damit selected_model)
    # nicht veraendern.
    if not call_id:
        raise HTTPException(status_code=422, detail="bandit_call_id_required")
    from backend.bandit_model_router import bandit_model_router
    return bandit_model_router.record_outcome(
        model_id=data.get("model_id", "deepseek/deepseek-chat"),
        success=bool(data.get("success", True)),
        latency_ms=float(data.get("latency_ms", 500.0)),
        call_id=call_id,
    )


@router.get("/api/router/bandit-select")
def api_bandit_select_best():
    from backend.bandit_model_router import bandit_model_router
    return bandit_model_router.select_best_model()
