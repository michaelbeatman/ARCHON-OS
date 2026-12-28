"""ARCX-Baustein: E-Rechnung und DATEV-Buchungsstapel aus Archons eigener Buchhaltung als Datei. Ohne Netzzugriff."""
from __future__ import annotations

import calendar
import re
from datetime import date
from pathlib import Path
from typing import Any, Dict, Mapping, Tuple

_ACTIONS = ("datev_csv", "zugferd_pdf", "xrechnung_xml")


def _month(raw: str) -> Tuple[str, str]:
    found = re.fullmatch(r"(\d{4})-(0[1-9]|1[0-2])", raw or date.today().strftime("%Y-%m"))
    if not found:
        raise ValueError("Der Zeitraum muss so aussehen: 2026-12.")
    year, month = int(found[1]), int(found[2])
    return f"{year}-{month:02d}-01", f"{year}-{month:02d}-{calendar.monthrange(year, month)[1]:02d}"


def _document_id(manager: Any, wanted: str, company: str) -> str:
    """Nimmt die Belegnummer (RE-2026-001) oder die interne ID."""
    if not wanted:
        raise ValueError("Bitte unter document die Belegnummer angeben.")
    documents = manager.list_documents(company_id=company).get("items") or []
    return next((str(d["id"]) for d in documents if d.get("doc_number") == wanted), wanted)


def _export(action: str, inputs: Dict[str, Any], run_tenant: str) -> Tuple[str, str, bytes]:
    from backend.erp_manager import erp_manager
    from backend.tenant_context import tenant_context

    # Wie im Router: nur der aktive Mandant, nie eine Angabe aus dem Workflow.
    company = (tenant_context.get_active_tenant_id() or "default").strip()
    if run_tenant and run_tenant != company:
        raise ValueError("Der Workflow gehört zu einer anderen Firma als der gerade aktiven. Es wurde nichts exportiert.")
    if action == "datev_csv":
        start, end = _month(str(inputs.get("period") or "").strip())
        text = erp_manager.export_datev_extf_csv(company_id=company, date_from=start, date_to=end)
        count = len(text.splitlines()) - 2
        if count < 1:
            raise ValueError(f"Für {start[:7]} gibt es keine Buchungen. Es wurde keine Datei erstellt.")
        return f"DATEV-Buchungsstapel {start[:7]} mit {count} Buchungen erstellt (SKR03).", f"EXTF_Buchungsstapel_{start[:7]}.csv", b"\xef\xbb\xbf" + text.encode("utf-8")
    document = _document_id(erp_manager, str(inputs.get("document") or "").strip(), company)
    if action == "zugferd_pdf":
        number, data = erp_manager.export_zugferd_pdf(doc_id=document, company_id=company)
        kind, ending = "ZUGFeRD-Rechnung", "zugferd.pdf"
    else:
        number, xml = erp_manager.export_xrechnung_xml(doc_id=document, company_id=company)
        kind, ending, data = "XRechnung", "xrechnung.xml", xml.encode("utf-8")
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", number or document).strip("._") or "beleg"
    return f"{kind} {number} erstellt.", f"{safe}_{ending}", data


def run_aex(inputs: Dict[str, Any], settings: Dict[str, Any], artifact_dir: str, *, node: Mapping[str, Any]) -> Dict[str, Any]:
    action = str(inputs.get("action") or "datev_csv").strip()
    try:
        if action not in _ACTIONS:
            raise ValueError(f"Unbekannte Aktion „{action}“. Möglich sind: {', '.join(_ACTIONS)}.")
        summary, name, data = _export(action, inputs, str(node.get("_dag_tenant_id") or ""))
    except ValueError as exc:
        return {"status": "error", "error_code": "EXPORT_FAILED", "error": str(exc), "content": "", "needs_human": True}
    if str(inputs.get("dry_run") or "").lower() in ("true", "1", "ja"):
        return {"dry_run": True, "content": f"Probelauf, keine Datei gespeichert. {summary}"}
    target = Path(artifact_dir) / name
    target.write_bytes(data)
    return {"content": summary, "file_path": str(target)}
