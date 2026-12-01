"""M121 (Phase 1): DAG-Spec-Tools als eigener Sub-Router.

Eigenes Modul, weil ``archon/routers/operations_dag.py`` LOC-ratchet-geschuetzt
ist (158 Zeilen, nur sinkend). Gleiches Prefix und gleiche Dependency wie der
Elternrouter — die Routen haengen 1:1 unter ``/api/operations`` und erben
``forbid_viewer_writes`` zusaetzlich zum eigenen ``require_admin_or_503``.

Rein lesend: keine Route hier startet, aendert oder loescht einen Run.
"""

from typing import Any, Dict

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel

from archon.routers._rbac import forbid_viewer_writes, require_admin_or_503

router = APIRouter(dependencies=[Depends(forbid_viewer_writes)])


class DagSpecRequest(BaseModel):
    """M121: kanonische DAG-Spec als JSON-Dokument.

    ``spec`` ist bewusst ``Dict[str, Any]`` und kein Pydantic-Feldmodell: die
    strikte Pruefung samt JSON-Pointer-Fehlern ist der Zweck dieser Routen — ein
    Modell wuerde unbekannte Felder vorher stillschweigend wegwerfen und damit
    genau die Diagnose zerstoeren, die gemeldet werden soll. Der Body selbst
    bleibt ein typisierter Request (kein rohes Dict-Passthrough).
    """

    spec: Dict[str, Any]


@router.get("/workflows/dag/schema")
def api_get_dag_json_schema(request: Request) -> Dict[str, Any]:
    """Liefert das kanonische JSON Schema (Draft 2020-12) fuer Workflow-DAG-Specs."""
    require_admin_or_503(request)
    from backend.dag_spec_tools import build_dag_json_schema

    return {"status": "ok", "schema": build_dag_json_schema()}


@router.post("/workflows/dag/validate")
def api_validate_dag_spec(req: DagSpecRequest, request: Request) -> Dict[str, Any]:
    """Strikte Pruefung: unbekannte Felder/Typen/Zyklen mit RFC-6901-Pointern."""
    require_admin_or_503(request)
    from backend.dag_spec_tools import validate_dag_strict

    report = validate_dag_strict(req.spec)
    return {"status": "ok" if report["valid"] else "invalid", **report}


@router.post("/workflows/dag/mermaid")
def api_export_dag_mermaid(req: DagSpecRequest, request: Request) -> Dict[str, Any]:
    """Mermaid-Export — nur fuer gueltige Specs, sonst Fehlerliste ohne Diagramm."""
    require_admin_or_503(request)
    from backend.dag_spec_mermaid import export_dag_mermaid
    from backend.dag_spec_tools import validate_dag_strict

    report = validate_dag_strict(req.spec)
    if not report["valid"]:
        return {"status": "invalid", "mermaid": None, **report}
    return {"status": "ok", "mermaid": export_dag_mermaid(req.spec), **report}
