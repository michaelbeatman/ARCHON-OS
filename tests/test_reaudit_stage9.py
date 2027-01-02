"""Re-Audit Etappe 9 — D12: keine Fake-Fakten, echte Kosten, leere SSE als Fehler."""
from __future__ import annotations

from pathlib import Path

from quelltext import bereich_text

ROOT = Path(__file__).resolve().parents[1]


def test_d12_notebook_no_fabricated_analysis():
    src = (ROOT / "utils" / "notebook_engine.py").read_text(encoding="utf-8")
    assert "### 📊 Fundierte Analyse & Antwort:" not in src
    assert "Die hinterlegten Dokumente bestaetigen" not in src
    block = src.split("except ZeroEgressBlockedError:", 1)[1].split("except Exception", 1)[0]
    assert "raise" in block
    assert "LLM_NOT_AVAILABLE" in src
    assert '"status": "blocked"' in src


def test_d12_receipt_no_invented_financial_facts():
    import backend.receipt_ocr_engine as roe

    engine = roe.ReceiptOCREngine.__new__(roe.ReceiptOCREngine)
    setattr(
        engine,
        "extract_metadata_from_vision",
        lambda *a, **kw: (_ for _ in ()).throw(RuntimeError("VISION_EXTRACTION_FAILED")),
    )
    result = engine.process_receipt(b"fake-image-bytes", filename="r.jpg")
    assert result["status"] == "needs_manual_review"
    assert result["amount_gross"] is None
    assert result["date"] is None
    assert "erfunden" in result["note"]


def test_d12_stream_cost_is_estimated():
    src = bereich_text("backend/agent_router.py")
    assert "cost_usd=0.0" not in src
    assert "estimate_model_cost_usd(m_try, _p_toks, _c_toks" in src
    assert "Stream-Kostenberechnung fehlgeschlagen" in src


def test_d12_empty_sse_is_an_error():
    router = bereich_text("backend/agent_router.py")
    kernel = (ROOT / "backend" / "llm_kernel.py").read_text(encoding="utf-8")
    assert "received_payload_chunks" in router
    assert "Leere LLM-Antwort (HTTP 200 ohne Nutzlast)" in router
    assert 'any(str(c).startswith("ERROR:")' in kernel


def test_d12_flightlog_trace_fallback():
    src = bereich_text("backend/agent_router.py")
    block = src.split("def _detect_chat_silent_failure", 1)[1].split("\nclass ", 1)[0]
    assert "current_trace_id" in block


def test_d12_dag_cost_not_zero_on_error(monkeypatch, caplog):
    import logging

    import backend.llm_kernel as llm_kernel
    from backend.dag_execution import _compute_node_cost
    from backend.dag_node_results import _build_node_output

    def _pricing_boom(*args, **kwargs):
        raise RuntimeError("pricing down")

    monkeypatch.setattr(llm_kernel, "estimate_model_cost_usd", _pricing_boom)
    with caplog.at_level(logging.ERROR, logger="archon.workflow_dag"):
        cost_usd, cost_unverified = _compute_node_cost(
            res={"input_tokens": 10, "output_tokens": 5},
            model="deepseek/deepseek-chat",
            _esc_model="",
            _repair_in=0,
            _repair_out=0,
            _esc_in=0,
            _esc_out=0,
            _repair_model_used="",
        )
    assert cost_usd is None
    assert cost_unverified is True
    assert "Kostenberechnung fehlgeschlagen" in caplog.text

    out = _build_node_output(
        node={"id": "n1"},
        agent_id="a",
        model="m",
        res={"status": "success"},
        content="ok",
        is_error=False,
        kanban_task_id=None,
        _cost_usd=cost_usd,
        _cost_unverified=cost_unverified,
        quality_report=None,
        revisions_used=0,
        deliverable_path="",
        tool_trace=[],
        parsed_output=None,
    )
    assert out["cost_usd"] is None
    assert out["cost_unverified"] is True

    # Erfolgsfall bleibt eine echte, verifizierte Kostenberechnung.
    monkeypatch.setattr(
        llm_kernel, "estimate_model_cost_usd", lambda model, i, o: 0.012345
    )
    ok_cost, ok_unverified = _compute_node_cost(
        res={"input_tokens": 10, "output_tokens": 5},
        model="m",
        _esc_model="",
        _repair_in=0,
        _repair_out=0,
        _esc_in=0,
        _esc_out=0,
        _repair_model_used="",
    )
    assert ok_cost == 0.012345
    assert ok_unverified is False
