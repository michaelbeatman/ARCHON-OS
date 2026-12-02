"""M124 + React Next-UI (ui/) Toolchain-, Hygiene- & SSOT-Vertragstests.

Ersetzt die ehemaligen Next.js-Legacy-Checks (`frontend/`, Port 3005) durch
verbindliche Verträge für die produktive React-Next-UI (`ui/`) und die
M124-CRM-Abgrenzung.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
UI_ROOT = REPO_ROOT / "ui"


def _src(relative: str) -> str:
    return (REPO_ROOT / relative).read_text(encoding="utf-8")


def test_m124_legacy_nextjs_frontend_removed() -> None:
    """M124 Phase 1: Das stillgelegte Next.js-CRM-Frontend (Port 3005) ist aus dem Repo entfernt."""
    assert not (REPO_ROOT / "frontend").exists()


def test_m124_internal_crm_router_marked_deprecated() -> None:
    """M124 Phase 1: /api/crm/* ist im OpenAPI als deprecated markiert (SSOT liegt im externen CRM via MCP)."""
    crm_src = _src("archon/routers/crm.py")
    assert "deprecated=True" in crm_src
    from archon.routers.crm import router as crm_router

    assert crm_router.deprecated is True


def test_ui_toolchain_and_strict_typescript_contract() -> None:
    """React Next-UI nutzt Vite + React 19 + striktes TypeScript + Smoke-Skript."""
    pkg = json.loads(_src("ui/package.json"))
    tsconfig = json.loads(_src("ui/tsconfig.json"))

    assert pkg["scripts"]["typecheck"] == "tsc --noEmit"
    assert "vite build" in pkg["scripts"]["build"]
    assert pkg["scripts"]["smoke"] == "node scripts/smoke-routes.mjs"
    assert tsconfig["compilerOptions"]["strict"] is True
    assert (UI_ROOT / "scripts" / "smoke-routes.mjs").is_file()


def test_ui_zero_dangerously_set_inner_html_and_inline_styles() -> None:
    """Sicherheits- und Token-Regel: 0x dangerouslySetInnerHTML und 0x style={{}} in ui/src/."""
    forbidden = re.compile(r"dangerouslySetInnerHTML|style=\{\{")
    comment_line = re.compile(r"^\s*(\*|//|/\*)")
    violations: list[str] = []

    for path in sorted((UI_ROOT / "src").rglob("*")):
        if not path.is_file() or path.suffix not in {".ts", ".tsx", ".js", ".jsx", ".css"}:
            continue
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
            if comment_line.match(line):
                continue
            if forbidden.search(line):
                violations.append(f"{path.relative_to(REPO_ROOT)}:{lineno}: {line.strip()}")

    assert violations == [], f"Verbotene JSX-Patterns gefunden: {violations}"


def test_ui_registry_exposes_all_18_lazy_views() -> None:
    """Alle 18 migrierten Kern-Views sind per React.lazy() in ui/src/views/registry.tsx registriert."""
    registry = _src("ui/src/views/registry.tsx")
    paths = re.findall(r'path:\s*"(/[^"]+)"', registry)
    assert len(paths) >= 18
    for required in ("/logs", "/chat", "/profiles", "/operations", "/calendar", "/org", "/boardroom", "/settings", "/workflows"):
        assert required in paths
    assert registry.count("lazy(") >= 18


def test_ui_api_client_uses_credentials_include_and_abort_timeout() -> None:
    """Zentraler API-Client erzwingt Cookie-Auth und AbortController-Timeout.

    08-07 hat den Transport in `ui/src/lib/api/client.ts` ausgelagert; `ui/src/lib/api.ts`
    ist nur noch Barrel. Geprueft wird deshalb beides: der Client selbst UND dass das
    Barrel ihn unveraendert re-exportiert (sonst koennte ein Refactor den Vertrag kappen).
    """
    client = _src("ui/src/lib/api/client.ts")
    assert 'credentials: "include"' in client
    assert "AbortController" in client

    barrel = _src("ui/src/lib/api.ts")
    assert 'from "./api/client"' in barrel
    assert "apiFetch" in barrel
