"""backend/arcx_erp_datev_bridge.py — AEX Python-Adapter fuer DATEV- & ZUGFeRD-Exporte."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict


def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str) -> Dict[str, Any]:
    """Erzeugt eine DATEV-/ZUGFeRD-Export-Zusammenfassung im AEX-Artefaktverzeichnis."""
    action = str(inputs.get("action") or "export_summary").strip().lower()
    period = str(inputs.get("period") or "2026-12").strip()
    dry_run = bool(inputs.get("dry_run", settings.get("dry_run_default", True)))
    out_dir = Path(artifact_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    report_path = out_dir / "datev_zugferd_export.json"
    summary = {
        "action": action,
        "period": period,
        "dry_run": dry_run,
        "format": str(settings.get("format") or "ZUGFeRD-2.2-EN16931"),
        "skr_frame": str(settings.get("skr_frame") or "SKR04"),
        "endpoints": {
            "datev_csv": "/api/erp/export/datev.csv",
            "xrechnung_xml": "/api/erp/documents/{id}/xrechnung.xml",
            "zugferd_pdf": "/api/erp/documents/{id}/zugferd.pdf",
        },
    }
    report_path.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    return {
        "content": f"DATEV/ZUGFeRD-Brücke ({summary['format']}, {summary['skr_frame']}) für Periode {period} bereit (dry_run={dry_run}).",
        "data": summary,
        "outputs": {"export_report": str(report_path)},
    }
