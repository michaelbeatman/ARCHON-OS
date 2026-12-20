"""
backend/module_registry.py
==========================
M123: Zentrale Modul- & Feature-Flag-Registry für Archon OS.

Trennt sauber zwischen:
  - ``core``  : Archon 1.0 Open-Source-Kern (Orchestrierung, Governance, Second Brain/RAG,
                Operations inkl. Kalender, MCP/n8n) — immer aktiv, nicht abschaltbar.
  - ``addon`` : Optionale / spätere Premium-Module (AI-Boardroom, Prompt Studio,
                Visual CSS Studio, Full-SOUL-Tier, .archonpack Squad-Packs).
  - ``alpha`` : Post-1.0 Alpha-Module (``erp_alpha``: CRM, ERP, DATEV, ZUGFeRF, Treasury).

Steuerung:
  - ``ARCHON_CORE_ONLY=1`` schaltet alle ``addon``- und ``alpha``-Module ab (reiner 1.0-Core-Start).
  - ``ARCHON_DISABLED_MODULES=erp_alpha,css_live_studio`` deaktiviert gezielt Module.
  - ``ARCHON_ENABLED_MODULES=...`` aktiviert gezielt Module.
  - Persistente Laufzeit-Schalter in ``settings.json["modules"]``.
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List, Optional

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SETTINGS_PATH = os.path.join(WORKSPACE_DIR, "settings.json")


MODULE_CATALOG: Dict[str, Dict[str, Any]] = {
    "orchestration_kernel": {
        "name": "Orchestration Kernel & Task Engine",
        "tier": "core",
        "default_enabled": True,
        "can_disable": False,
        "description": "Multi-Agenten-Kernel, Delegation, Effect-Ledger, Leases, Time-Travel & JEV-Router.",
        "routers": ["execution", "operations", "swarm", "resilience"],
    },
    "governance_security": {
        "name": "Governance & Zero-Egress Security",
        "tier": "core",
        "default_enabled": True,
        "can_disable": False,
        "description": "Zero-Egress-Firewall, BudgetBank, signierte Tool-Warrants, Passkey-HITL & HMAC-Audit.",
        "routers": ["security", "governance", "guardian", "contracts"],
    },
    "second_brain_rag": {
        "name": "Second Brain, Obsidian & Corrective RAG",
        "tier": "core",
        "default_enabled": True,
        "can_disable": False,
        "description": "Obsidian-Vault-Sync, AnythingLLM/Chroma RAG, CRAG, Citation-Pinner & Epistemic Hygiene.",
        "routers": ["memory", "vault", "epistemic_hygiene", "rag"],
    },
    "operations_calendar": {
        "name": "Operations & Kampagnen-Kalender",
        "tier": "core",
        "default_enabled": True,
        "can_disable": False,
        "description": "Kanban (4-Augen-Gate), Operations-Kalender, Inbox/Triage & Notification-Hub.",
        "routers": ["kanban", "calendar", "inbox_tools"],
    },
    "mcp_n8n_mesh": {
        "name": "MCP & n8n Tool-Mesh",
        "tier": "core",
        "default_enabled": True,
        "can_disable": False,
        "description": "Model Context Protocol, n8n Automation-Mesh, A2A-Agent-Card & Event-Bus.",
        "routers": ["mesh", "routergate", "plugins"],
    },
    "ai_boardroom": {
        "name": "AI Mastermind Boardroom & War-Room",
        "tier": "addon",
        "default_enabled": True,
        "can_disable": True,
        "description": "80 Entscheidungs-Frameworks, Multi-Perspektiven-Debatten & War-Room-Stresstest.",
        "routers": ["boardroom"],
    },
    "prompt_studio": {
        "name": "Archon Prompt Studio (832 Templates)",
        "tier": "addon",
        "default_enabled": True,
        "can_disable": True,
        "description": "832 Prompt-Vorlagen, Fabric-SOPs & Canary-Registry.",
        "routers": ["prompts"],
    },
    "css_live_studio": {
        "name": "Visual CSS Live Studio & Design Lab",
        "tier": "addon",
        "default_enabled": True,
        "can_disable": True,
        "description": "In-Place DOM-Transform-Gizmo (Alt+S) & 15-Komponenten-Design-Studio.",
        "routers": [],
    },
    "full_soul_tier": {
        "name": "Full-SOUL.md Deep Personas",
        "tier": "addon",
        "default_enabled": True,
        "can_disable": True,
        "description": "Erweiterte Full-SOUL-Persona-Stufe zusätzlich zu Compact/Pro.",
        "routers": [],
    },
    "squad_packs": {
        "name": ".archonpack Squad-Blueprints",
        "tier": "addon",
        "default_enabled": True,
        "can_disable": True,
        "description": "Signierter, Zip-Slip-geprüfter Export und Import kompletter Agenten-Squads.",
        "routers": ["squad_packs", "marketplace"],
    },
    "content_media_studio": {
        "name": "Content, PR & Media Studio",
        "tier": "addon",
        "default_enabled": True,
        "can_disable": True,
        "description": "Content-Maschine, Storyboard-HITL-Gate, lokale Media-Adapter & GEO-/PR-Distribution-Loops.",
        "routers": ["content_machine", "oracle_seo"],
    },
    "trading_desk": {
        "name": "Trading Desk & Market Intelligence",
        "tier": "addon",
        "default_enabled": True,
        "can_disable": True,
        "description": "6-Sitze-Trading-Desk mit Paper-Schema-Guard, Skeptiker-Veto & Read-only-Marktdaten.",
        "routers": ["trading_desk"],
    },
    "erp_alpha": {
        "name": "ERP, CRM, DATEV & ZUGFeRF (Alpha)",
        "tier": "alpha",
        "default_enabled": True,
        "can_disable": True,
        "description": "Post-1.0 Alpha-Suite: Adressen/CRM, Artikel, Angebote/Rechnungen, Deals, HR, DATEV, ZUGFeRF & Treasury.",
        "routers": ["crm", "erp", "deals", "hr"],
    },
}


def _load_settings_modules(settings_path: Optional[str] = None) -> Dict[str, bool]:
    path = settings_path or SETTINGS_PATH
    if not os.path.exists(path):
        return {}
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        raw = data.get("modules") if isinstance(data, dict) else {}
        if not isinstance(raw, dict):
            return {}
        return {str(k): bool(v) for k, v in raw.items()}
    except Exception:
        return {}


def is_module_enabled(module_id: str, settings_path: Optional[str] = None) -> bool:
    meta = MODULE_CATALOG.get(module_id)
    if not meta:
        return False
    if meta["tier"] == "core" or not meta.get("can_disable", True):
        return True

    env_disabled = {
        x.strip() for x in os.environ.get("ARCHON_DISABLED_MODULES", "").split(",") if x.strip()
    }
    env_enabled = {
        x.strip() for x in os.environ.get("ARCHON_ENABLED_MODULES", "").split(",") if x.strip()
    }

    if module_id in env_disabled:
        return False
    if module_id in env_enabled:
        return True
    if os.environ.get("ARCHON_CORE_ONLY", "").strip().lower() in ("1", "true", "yes"):
        return False

    overrides = _load_settings_modules(settings_path=settings_path)
    if module_id in overrides:
        return bool(overrides[module_id])
    return bool(meta.get("default_enabled", True))


def list_modules(settings_path: Optional[str] = None) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    for mod_id, meta in MODULE_CATALOG.items():
        items.append({
            "id": mod_id,
            "name": meta["name"],
            "tier": meta["tier"],
            "can_disable": bool(meta.get("can_disable", True)),
            "enabled": is_module_enabled(mod_id, settings_path=settings_path),
            "description": meta["description"],
            "routers": list(meta.get("routers") or []),
        })
    return items


def set_module_enabled(
    module_id: str, enabled: bool, settings_path: Optional[str] = None
) -> Dict[str, Any]:
    path = settings_path or SETTINGS_PATH
    meta = MODULE_CATALOG.get(module_id)
    if not meta:
        raise KeyError(f"Unbekanntes Modul: {module_id}")
    if not enabled and (meta["tier"] == "core" or not meta.get("can_disable", True)):
        raise ValueError(f"Core-Modul '{module_id}' kann nicht deaktiviert werden.")

    data: Dict[str, Any] = {}
    if os.path.exists(path):
        try:
            with open(path, "r", encoding="utf-8") as fh:
                loaded = json.load(fh)
            if isinstance(loaded, dict):
                data = loaded
        except Exception:
            data = {}

    modules_cfg = data.get("modules")
    if not isinstance(modules_cfg, dict):
        modules_cfg = {}
    modules_cfg[module_id] = bool(enabled)
    data["modules"] = modules_cfg

    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp_path = f"{path}.tmp"
    with open(tmp_path, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(data, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    os.replace(tmp_path, path)

    return {
        "id": module_id,
        "tier": meta["tier"],
        "enabled": bool(enabled),
        "can_disable": bool(meta.get("can_disable", True)),
    }
