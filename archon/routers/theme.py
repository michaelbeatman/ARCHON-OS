"""Theme, Design Themes & Live Overrides Router.

Verwaltet Custom-Themes, Live-Studio-Overrides, CSS-Baking
und Background-Uploads.
"""

import asyncio
import datetime
import json
import os
import re
import shutil
import sys
import tempfile
import time
from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Body, File, HTTPException, Request, UploadFile
from fastapi import Depends as _ArchonDepends
from pydantic import Field

from archon.core.paths import THEME_FILE, THEME_LIVE_FILE, THEMES_DIR
from archon.core.runtime import _load_json, _save_json
from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes
from archon.routers._rbac import require_admin_or_503
from archon.routers._validated_body import TypedBody, as_payload

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["theme"])

os.makedirs(THEMES_DIR, exist_ok=True)

_DEPS = {
    "require_admin": require_admin_or_503,
}


ThemeScalar = str | int | float | bool


class ThemeSettingsBody(TypedBody):
    """Theme-Datei: CSS-Studio-Theme (css) plus klassische Customizer-Felder."""

    css: Optional[str] = Field(default=None, max_length=2_000_000)
    sidebarWidth: Optional[ThemeScalar] = None
    borderRadius: Optional[ThemeScalar] = None
    cardPadding: Optional[ThemeScalar] = None
    fontSize: Optional[ThemeScalar] = None
    fontFamily: Optional[ThemeScalar] = None
    borderWidth: Optional[ThemeScalar] = None
    colorBg: Optional[ThemeScalar] = None
    colorSidebar: Optional[ThemeScalar] = None
    colorCard: Optional[ThemeScalar] = None
    colorInput: Optional[ThemeScalar] = None
    colorBorder: Optional[ThemeScalar] = None
    colorBorderStrong: Optional[ThemeScalar] = None
    colorAccent: Optional[ThemeScalar] = None
    colorTextPrimary: Optional[ThemeScalar] = None
    colorTextSecondary: Optional[ThemeScalar] = None
    colorTextMuted: Optional[ThemeScalar] = None
    colorTextLabel: Optional[ThemeScalar] = None
    tagBg: Optional[ThemeScalar] = None
    tagText: Optional[ThemeScalar] = None
    tagBorder: Optional[ThemeScalar] = None
    tagRadius: Optional[ThemeScalar] = None
    catPillBg: Optional[ThemeScalar] = None
    catPillText: Optional[ThemeScalar] = None
    catPillBorder: Optional[ThemeScalar] = None
    catPillActiveBg: Optional[ThemeScalar] = None
    catPillActiveText: Optional[ThemeScalar] = None
    catPillActiveBorder: Optional[ThemeScalar] = None
    profPanelBg: Optional[ThemeScalar] = None
    profPanelBorder: Optional[ThemeScalar] = None
    profCardBg: Optional[ThemeScalar] = None
    profCardBorder: Optional[ThemeScalar] = None
    profCardSelectedBg: Optional[ThemeScalar] = None
    profCardSelectedBorder: Optional[ThemeScalar] = None
    profSkillBg: Optional[ThemeScalar] = None
    profSkillText: Optional[ThemeScalar] = None
    profSkillBorder: Optional[ThemeScalar] = None
    profInputBg: Optional[ThemeScalar] = None
    profInputBorder: Optional[ThemeScalar] = None
    profInputText: Optional[ThemeScalar] = None
    profTitleColor: Optional[ThemeScalar] = None
    profRoleColor: Optional[ThemeScalar] = None
    profLabelColor: Optional[ThemeScalar] = None
    profDescColor: Optional[ThemeScalar] = None
    profToolActiveBg: Optional[ThemeScalar] = None
    profToolActiveBorder: Optional[ThemeScalar] = None
    profToolActiveText: Optional[ThemeScalar] = None
    profToolInactiveBg: Optional[ThemeScalar] = None
    profToolInactiveBorder: Optional[ThemeScalar] = None
    profToolInactiveText: Optional[ThemeScalar] = None
    buttonShadow: Optional[ThemeScalar] = None
    panelShadow: Optional[ThemeScalar] = None
    mmCardBg: Optional[ThemeScalar] = None
    mmBubbleBg: Optional[ThemeScalar] = None
    mmBubbleBorder: Optional[ThemeScalar] = None
    mmBubbleText: Optional[ThemeScalar] = None
    kanbanColBg: Optional[ThemeScalar] = None
    kanbanColBorder: Optional[ThemeScalar] = None
    kanbanCardBg: Optional[ThemeScalar] = None
    kanbanCardBorder: Optional[ThemeScalar] = None
    kanbanCardText: Optional[ThemeScalar] = None
    dashCardBg: Optional[ThemeScalar] = None
    dashCardBorder: Optional[ThemeScalar] = None
    dashTerminalBg: Optional[ThemeScalar] = None
    dashTerminalText: Optional[ThemeScalar] = None
    paModalBg: Optional[ThemeScalar] = None
    paModalBorder: Optional[ThemeScalar] = None
    paModalRadius: Optional[ThemeScalar] = None
    paHeaderBg: Optional[ThemeScalar] = None
    paCardBg: Optional[ThemeScalar] = None
    paCardBorder: Optional[ThemeScalar] = None
    paTitleText: Optional[ThemeScalar] = None
    paBodyText: Optional[ThemeScalar] = None
    paMutedText: Optional[ThemeScalar] = None
    paAccentColor: Optional[ThemeScalar] = None
    paBackdropOpacity: Optional[ThemeScalar] = None
    gradientEnable: Optional[ThemeScalar] = None
    gradientStart: Optional[ThemeScalar] = None
    gradientEnd: Optional[ThemeScalar] = None
    logoUrl: Optional[str] = Field(default=None, max_length=5_000_000)
    bgImageUrl: Optional[str] = Field(default=None, max_length=5_000_000)
    bgOpacity: Optional[ThemeScalar] = None
    colorTextCode: Optional[ThemeScalar] = None
    tagFontSize: Optional[ThemeScalar] = None


class DesignThemesBody(TypedBody):
    active_theme_id: Optional[str] = Field(default=None, max_length=128)
    active_mode: Optional[str] = Field(default=None, max_length=16)
    themes: Optional[Dict[str, Any]] = None
    theme: Optional[Dict[str, Any]] = None
    set_active: Optional[bool] = None


class ThemeLiveOverridesBody(TypedBody):
    rawCss: Optional[str] = Field(default=None, max_length=2_000_000)
    rules: Optional[Dict[str, Any]] = None
    textOverrides: Optional[Dict[str, Any]] = None
    htmlOverrides: Optional[Dict[str, Any]] = None
    migration_version: Optional[str] = Field(default=None, max_length=128)
    updated_at: Optional[str] = Field(default=None, max_length=64)


class ThemeBakeBody(TypedBody):
    grunddesign: Optional[bool] = None
    rules: Optional[Dict[str, Any]] = None
    textOverrides: Optional[Dict[str, Any]] = None
    htmlOverrides: Optional[Dict[str, Any]] = None


class DesignTextLocateBody(TypedBody):
    needle: str = Field(default="", max_length=1000)


class DesignTextReplaceBody(TypedBody):
    needle: str = Field(default="", max_length=2000)
    replacement: str = Field(default="", max_length=100_000)
    file: str = Field(default="", max_length=500)
    replace_all: bool = False


def configure(*, require_admin=None):
    if require_admin is not None:
        _DEPS["require_admin"] = require_admin


def _check_admin(request: Request):
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "require_admin"):
        fn = getattr(main_mod, "require_admin")
        if fn is not _check_admin:
            return fn(request)
    fn = _DEPS.get("require_admin") or require_admin_or_503
    return fn(request)


def _get_theme_live_file() -> str:
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "THEME_LIVE_FILE"):
        return getattr(main_mod, "THEME_LIVE_FILE")
    return THEME_LIVE_FILE


def _get_theme_file() -> str:
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "THEME_FILE"):
        return getattr(main_mod, "THEME_FILE")
    return THEME_FILE


def _get_themes_dir() -> str:
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "THEMES_DIR"):
        return getattr(main_mod, "THEMES_DIR")
    return THEMES_DIR


def _get_design_themes_targets() -> list:
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "DESIGN_THEMES_TARGETS"):
        return getattr(main_mod, "DESIGN_THEMES_TARGETS")
    return DESIGN_THEMES_TARGETS


def _save_json_delegate(path: str, data: Any) -> None:
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_save_json"):
        fn = getattr(main_mod, "_save_json")
        if fn is not _save_json_delegate:
            return fn(path, data)
    return _save_json(path, data)


def _load_json_delegate(path: str, default: Any) -> Any:
    main_mod = sys.modules.get("main")
    if main_mod and hasattr(main_mod, "_load_json"):
        fn = getattr(main_mod, "_load_json")
        if fn is not _load_json_delegate:
            return fn(path, default)
    return _load_json(path, default)


def load_theme() -> Dict:
    return _load_json_delegate(_get_theme_file(), {})


def save_theme(theme_data: Dict):
    _save_json_delegate(_get_theme_file(), theme_data)


@router.get("/api/themes")
def api_get_themes():
    themes = []
    tdir = _get_themes_dir()
    if os.path.exists(tdir):
        for file in os.listdir(tdir):
            if file.endswith(".json"):
                themes.append(file.replace(".json", ""))
    return {"themes": themes}


def _safe_theme_path(theme_name: str) -> str:
    """Validiert Theme-Dateinamen strikt gegen Path-Traversal."""
    import re
    clean = str(theme_name or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,64}", clean):
        raise HTTPException(status_code=400, detail="Ungültiger Theme-Name (erlaubt: A-Z, 0-9, _, -).")
    return os.path.join(_get_themes_dir(), f"{clean}.json")


@router.get("/api/themes/{theme_name}")
def api_get_theme_by_name(theme_name: str):
    path = _safe_theme_path(theme_name)
    if os.path.exists(path):
        return _load_json_delegate(path, {})
    return {}


@router.post("/api/themes/{theme_name}", dependencies=[_ArchonDepends(_check_admin)])
def api_save_theme_by_name(theme_name: str, theme_data: ThemeSettingsBody = Body(...)):
    data = theme_data.model_dump(exclude_unset=True) if hasattr(theme_data, "model_dump") else dict(theme_data or {})
    path = _safe_theme_path(theme_name)
    _save_json_delegate(path, data)
    return {"status": "success", "theme_name": theme_name}


@router.delete("/api/themes/{theme_name}", dependencies=[_ArchonDepends(_check_admin)])
def api_delete_theme_by_name(theme_name: str):
    path = _safe_theme_path(theme_name)
    if os.path.exists(path):
        os.remove(path)
    return {"status": "success"}


DESIGN_THEMES_TARGETS = [
    os.path.join("config", "design_themes.json"),
    "/app/config/design_themes.json",
    os.path.join("data", "design_themes.json"),
    "/app/data/design_themes.json",
]


@router.get("/api/design/themes")
def api_get_design_themes():
    for cand in _get_design_themes_targets():
        if os.path.exists(cand):
            data = _load_json_delegate(cand, {})
            if data and "themes" in data and len(data["themes"]) > 0:
                return data
    return {"active_theme_id": "archon_current", "active_mode": "light", "themes": {}}


@router.post("/api/design/themes", dependencies=[_ArchonDepends(_check_admin)])
def api_save_design_themes(payload: DesignThemesBody = Body(...)):
    data = payload.model_dump(exclude_unset=True) if hasattr(payload, "model_dump") else dict(payload or {})
    current = api_get_design_themes()
    if "active_theme_id" in data:
        current["active_theme_id"] = data["active_theme_id"]
    if "active_mode" in data:
        current["active_mode"] = data["active_mode"]
    if "themes" in data and isinstance(data["themes"], dict):
        current["themes"] = data["themes"]
    if "theme" in data and isinstance(data["theme"], dict):
        t = data["theme"]
        tid = t.get("id") or "custom_" + str(int(time.time()))
        t["id"] = tid
        if "themes" not in current or not isinstance(current["themes"], dict):
            current["themes"] = {}
        current["themes"][tid] = t
        if data.get("set_active", True):
            current["active_theme_id"] = tid

    written, failed = [], {}
    for target in _get_design_themes_targets():
        try:
            os.makedirs(os.path.dirname(os.path.abspath(target)), exist_ok=True)
            _save_json_delegate(target, current)
            written.append(target)
        except Exception as exc:
            failed[target] = str(exc)
    if not written:
        raise HTTPException(
            status_code=500,
            detail=f"Theme konnte in keinem Ziel gespeichert werden: {failed}",
        )
    return {"status": "success", "data": current, "written_to": written, "failed": failed}


@router.delete("/api/design/themes/{theme_id}", dependencies=[_ArchonDepends(_check_admin)])
def api_delete_design_theme(theme_id: str):
    current = api_get_design_themes()
    themes = current.get("themes", {})
    if theme_id in themes and len(themes) > 1:
        del themes[theme_id]
        if current.get("active_theme_id") == theme_id:
            current["active_theme_id"] = next(iter(themes.keys()), "archon_current")
        written, failed = [], {}
        for target in _get_design_themes_targets():
            try:
                _save_json_delegate(target, current)
                written.append(target)
            except Exception as exc:
                failed[target] = str(exc)
        if not written:
            raise HTTPException(
                status_code=500,
                detail=f"Theme konnte in keinem Ziel geloescht werden: {failed}",
            )
        return {"status": "success", "data": current, "written_to": written, "failed": failed}
    return {"status": "success", "data": current}


@router.get("/api/theme")
def api_get_theme():
    return load_theme()


@router.post("/api/theme", dependencies=[_ArchonDepends(_check_admin)])
def api_save_theme(theme_data: ThemeSettingsBody = Body(...)):
    data = theme_data.model_dump(exclude_unset=True) if hasattr(theme_data, "model_dump") else dict(theme_data or {})
    save_theme(data)
    return {"status": "success"}


# Einmalige Bereinigung (24.12.2026): Diese zwei Höhen aus dem CSS-Studio haben Inhalte
# verdeckt (Gegenstück: cleanStoredHeights in ui/src/lib/elementRules.ts).
_HIDING_HEIGHTS = (
    ".os-card",
    "div.flex.min-h-0 > div.flex-1.min-h-0 > div.min-h-0.flex-1 > div.min-w-0",
)
_HEIGHT_FIX_MARK = "fix_hoehen_20261224"


def _drop_rule_prop(path: str, data: Any, selectors, prop: str, prefix: str, mark: str, suffix: str) -> Any:
    """Entfernt einmalig eine Eigenschaft (mit diesem Anfang) aus den genannten Regeln."""
    rules = data.get("rules") if isinstance(data, dict) else None
    # Das Einbrennen leert die Datei samt Merker; die Sicherung daneben bleibt als Beleg.
    if not isinstance(rules, dict) or data.get(mark) or os.path.exists(path + suffix):
        return data
    hits = [
        key
        for key, props in rules.items()
        if re.sub(r"^@(desktop|tablet|mobile)\|", "", key.strip()) in selectors
        and isinstance(props, dict)
        and prop in props
        and str(props[prop]).startswith(prefix)
    ]
    if not hits:
        return data
    shutil.copyfile(path, path + suffix)
    for key in hits:
        del rules[key][prop]
        if not rules[key]:
            del rules[key]
    data[mark] = True
    _save_json_delegate(path, data)
    return data


def _drop_hiding_heights(path: str, data: Any) -> Any:
    return _drop_rule_prop(path, data, _HIDING_HEIGHTS, "height", "", _HEIGHT_FIX_MARK, ".vor-hoehen-fix.json")


# Zweite Bereinigung (24.12.2026, von Michael bestätigt): 30 % Breite auf jeder Karte.
def _drop_card_width(path: str, data: Any) -> Any:
    return _drop_rule_prop(
        path, data, (".os-card",), "width", "30%", "fix_kartenbreite_20261224", ".vor-breiten-fix.json"
    )


@router.get("/api/theme/live-overrides")
def api_get_theme_live_overrides():
    path = _get_theme_live_file()
    data = _load_json_delegate(path, {"rules": {}, "rawCss": "", "textOverrides": {}, "htmlOverrides": {}})
    return _drop_card_width(path, _drop_hiding_heights(path, data))


@router.post("/api/theme/live-overrides", dependencies=[_ArchonDepends(_check_admin)])
def api_save_theme_live_overrides(payload: ThemeLiveOverridesBody = Body(...)):
    data = payload.model_dump(exclude_unset=True) if hasattr(payload, "model_dump") else dict(payload or {})
    target_file = _get_theme_live_file()
    existing = _load_json_delegate(target_file, {"rules": {}, "rawCss": "", "textOverrides": {}, "htmlOverrides": {}})
    merged = dict(existing) if isinstance(existing, dict) else {}

    if "rawCss" in data:
        merged["rawCss"] = data["rawCss"]

    for field in ("rules", "textOverrides", "htmlOverrides"):
        if field in data:
            new_val = data[field]
            if isinstance(new_val, dict):
                if new_val:
                    if not isinstance(merged.get(field), dict):
                        merged[field] = {}
                    merged[field].update(new_val)
            else:
                merged[field] = new_val

    for meta_key in ("migration_version", "updated_at"):
        if meta_key in data:
            merged[meta_key] = data[meta_key]

    # Clear any prior bake/reset_all marker once new live overrides are saved
    merged.pop("reset_all", None)

    _save_json_delegate(target_file, merged)
    return {"status": "success"}


class BrowserLookBody(TypedBody):
    tokens: Dict[str, str] = Field(default_factory=dict, max_length=300)
    theme: Literal["light", "dark", "system"]


def _browser_look_file() -> str:
    return os.path.join(os.path.dirname(_get_theme_live_file()), "theme_browser_look.json")


@router.get("/api/theme/browser-look")
def api_get_browser_look():
    """Farb-Tokens und Hell/Dunkel, die sonst nur im jeweiligen Browser lägen."""
    return _load_json_delegate(_browser_look_file(), {})


@router.post("/api/theme/browser-look", dependencies=[_ArchonDepends(_check_admin)])
def api_save_browser_look(payload: BrowserLookBody):
    clean = {
        name: value.strip()
        for name, value in payload.tokens.items()
        if re.fullmatch(r"--ds-[a-z0-9-]{1,60}", name)
        and 0 < len(value.strip()) <= 200 and not re.search(r"[;{}<>]", value)
    }
    look = {"tokens": clean, "theme": payload.theme, "version": str(time.time_ns())}
    _save_json_delegate(_browser_look_file(), look)
    return look


# Eingebrannte Regeln gelten nie für das Fenster des CSS-Live-Studios selbst
# (Gegenstück: scopeOutsideStudio in ui/src/lib/elementRules.ts).
_OUTSIDE_STUDIO = ":not(:where([data-studio-panel], [data-studio-panel] *))"


def _scope_outside_studio(selector: str) -> str:
    parts = re.split(r",(?![^()]*\))", selector)
    return ", ".join(re.sub(r"(::[a-zA-Z-]+)?$", lambda m: _OUTSIDE_STUDIO + m.group(0), p.strip(), count=1) for p in parts)


# Grau, Weiß und Schwarz aus dem Studio sind Anpassungen der hellen Ansicht
# (Gegenstück: studioRuleCss in ui/src/lib/elementRules.ts). Die Datei selbst
# bleibt unverändert, nur die Auslieferung trennt hell und dunkel.
_LIGHT_ONLY = ":where(:root:not(.dark), :root:not(.dark) *)"
_COLOR_PROP = re.compile(r"(color|fill|stroke|background(-color|-image)?|(border|outline)(-(top|right|bottom|left))?(-color)?)")
_COLOR_VALUE = re.compile(r"#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b", re.I)


def _is_neutral_color(value: str) -> bool:
    colors = _COLOR_VALUE.findall(value)
    for color in colors:
        low = color.lower()
        if low in ("white", "black"):
            continue
        if low.startswith("#"):
            hex_part = "".join(c * 2 for c in low[1:4]) if len(low) < 7 else low[1:7]
            parts = [float(int(hex_part[i:i + 2], 16)) for i in (0, 2, 4)]
        else:
            nums = [float(n) for n in re.findall(r"[\d.]+", low)]
            if len(nums) < 3 or (len(nums) > 3 and nums[3] == 0):
                return False
            parts = nums[:3]
        if max(parts) - min(parts) > 32:
            return False
    return bool(colors)


def _light_only_neutrals(css: str) -> str:
    def split(match):
        selector = match.group(1).strip()
        keep: list[str] = []
        light: list[str] = []
        for decl in match.group(2).split(";"):
            if not decl.strip():
                continue
            prop, _, value = decl.partition(":")
            is_light = _COLOR_PROP.fullmatch(prop.strip()) and _is_neutral_color(value)
            (light if is_light else keep).append(decl.strip())
        if not light:
            return match.group(0)
        light_selector = ", ".join(
            re.sub(r"(::[a-zA-Z-]+)?$", lambda m: _LIGHT_ONLY + m.group(0), p.strip(), count=1)
            for p in re.split(r",(?![^()]*\))", selector)
        )
        blocks = [f"{sel} {{ {'; '.join(d)}; }}" for sel, d in ((selector, keep), (light_selector, light)) if d]
        return "\n" + "\n".join(blocks)

    return re.sub(r"([^{}]+)\{([^{}]+)\}", split, re.sub(r"/\*.*?\*/", "", css, flags=re.S))


# Grunddesign: liegt unter Versionsverwaltung und kommt deshalb über GitHub auf jede
# Installation. Eigene eingebrannte Regeln (custom_studio.css im Datenordner) gelten darüber.
GRUNDDESIGN_FILE = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "config", "grunddesign.css"
)


def _baked_css_path() -> str:
    return os.path.join(os.path.dirname(_get_theme_live_file()), "custom_studio.css")


def _read_baked_rules(path: str) -> dict:
    """Liest eine eingebrannte CSS-Datei zurück in Regeln je Selektor."""
    rules: dict = {}
    if not os.path.isfile(path):
        return rules
    with open(path, "r", encoding="utf-8") as handle:
        css = re.sub(r"/\*.*?\*/", "", handle.read(), flags=re.S)
    for block in re.finditer(r"([^{}]+)\{([^{}]+)\}", css):
        key = block.group(1).replace(_OUTSIDE_STUDIO, "").strip()
        if not key:
            continue
        props = rules.setdefault(key, {})
        for decl in block.group(2).split(";"):
            name, sep, value = decl.partition(":")
            value = value.replace("!important", "").strip()
            if sep and name.strip() and value:
                props[name.strip()] = value
    return rules


def _merge_rules(target: dict, source: Any) -> None:
    """Übernimmt Regeln; ein leerer Wert hebt die Eigenschaft auf."""
    if not isinstance(source, dict):
        return
    for selector, props in source.items():
        if not isinstance(props, dict):
            continue
        current = target.setdefault(selector, {})
        for name, value in props.items():
            if value is None or str(value).strip() == "":
                current.pop(name, None)
            else:
                current[name] = value


def _compile_rules(rules: dict, title: str) -> tuple[str, int]:
    """Baut die CSS-Datei; liefert den Text und die Zahl der Eigenschaften."""
    now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    lines = [f"/* {title}: {now_str} */\n"]
    count = 0
    for selector, props in rules.items():
        clean_sel = str(selector or "").strip()
        # Keine Block-Ausbrüche oder HTML/Style-Injektion im Selektor erlauben
        if not props or not clean_sel or any(bad in clean_sel for bad in ("{", "}", ";", "</", "<script")):
            continue
        decls = []
        for name, value in props.items():
            clean_prop = str(name or "").strip()
            clean_val = re.sub(r"[{};]", "", str(value).replace("!important", "")).strip()
            if re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", clean_prop) and clean_val:
                decls.append(f"  {clean_prop}: {clean_val} !important;")
        if decls:
            count += len(decls)
            lines += [f"{_scope_outside_studio(clean_sel)} {{", *decls, "}\n"]
    return "\n".join(lines), count


def _write_css(path: str, css: str) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".custom_studio_", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(css)
        os.chmod(tmp_path, 0o644)
        os.replace(tmp_path, path)
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


@router.post("/api/theme/bake-into-main-design", dependencies=[_ArchonDepends(_check_admin)])
def api_bake_theme_into_main_design(payload: ThemeBakeBody | None = Body(None)):
    """Schreibt alle Live-Studio-Regeln fest und leert danach die temporären Overrides.

    Ohne `grunddesign` gelten sie nur in dieser Installation (Datenordner). Mit
    `grunddesign: true` wandern sie samt den bisher eingebrannten Regeln nach
    config/grunddesign.css und kommen nach dem Hochladen auf GitHub überall an.
    """
    if payload is None:
        body: Dict[str, Any] = {}
    elif isinstance(payload, dict):
        body = payload
    else:
        body = payload.model_dump(exclude_unset=True)
    target_file = _get_theme_live_file()
    live_data = _load_json_delegate(target_file, {})
    into_base = body.get("grunddesign") is True
    baked_path = _baked_css_path()

    try:
        rules = _read_baked_rules(GRUNDDESIGN_FILE) if into_base else {}
        _merge_rules(rules, _read_baked_rules(baked_path))
        _merge_rules(rules, live_data.get("rules"))
        _merge_rules(rules, body.get("rules"))
        css, prop_count = _compile_rules(rules, "Archon Grunddesign" if into_base else "Im CSS-Studio eingebrannt")
        _write_css(GRUNDDESIGN_FILE if into_base else baked_path, css)
        if into_base and os.path.isfile(baked_path):
            # Sonst verdeckte die eigene Kopie spätere Änderungen am Grunddesign.
            os.replace(baked_path, os.path.join(os.path.dirname(baked_path), "custom_studio.vor-grunddesign.css"))
    except Exception as e:
        # D01/HIGH: kein Erfolg ohne Schreibvorgang. Die Live-Overrides
        # dürfen erst nach erfolgreichem os.replace gelöscht werden.
        raise HTTPException(
            status_code=500,
            detail={
                "code": "theme_bake_write_failed",
                "message": f"CSS konnte nicht geschrieben werden: {e}",
            },
        )

    data = body or live_data
    reset_data = {
        "rules": {},
        "rawCss": "",
        "textOverrides": data.get("textOverrides", {}),
        "htmlOverrides": data.get("htmlOverrides", {}),
        "migration_version": f"baked_{int(time.time())}",
        "reset_all": True,
        "updated_at": datetime.datetime.now().isoformat(timespec="seconds"),
    }
    _save_json_delegate(target_file, reset_data)

    return {
        "status": "success",
        "baked_rules_count": prop_count,
        "selectors_count": len(rules),
        "version": reset_data["migration_version"],
        "message": f"{prop_count} Regeln erfolgreich ins permanente Hauptdesign eingebrannt.",
    }


@router.get("/static/css/custom_studio.css")
def api_get_baked_custom_studio_css():
    """Grunddesign, darüber die eigenen eingebrannten Regeln dieser Installation."""
    from fastapi.responses import Response
    css = ""
    for path in (GRUNDDESIGN_FILE, _baked_css_path()):
        if os.path.isfile(path):
            with open(path, "r", encoding="utf-8") as handle:
                css += _light_only_neutrals(handle.read()) + "\n"
    return Response(content=css, media_type="text/css", headers={"Cache-Control": "no-cache"})


@router.delete("/api/theme/live-overrides", dependencies=[_ArchonDepends(_check_admin)])
def api_delete_theme_live_overrides():
    _save_json_delegate(_get_theme_live_file(), {
        "rules": {}, "rawCss": "", "textOverrides": {}, "htmlOverrides": {},
        "migration_version": "2026_10_27_baked_1793101139", "reset_all": True,
        "updated_at": datetime.datetime.now().isoformat(timespec="seconds"),
    })
    return {"status": "success"}


@router.post("/api/theme/upload-background")
async def api_upload_theme_background(request: Request, file: UploadFile = File(...)):
    _check_admin(request)  # RBAC: Upload ist Admin-Sache
    allowed_ext = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
                   ".webp": "image/webp", ".gif": "image/gif"}
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in allowed_ext:
        raise HTTPException(
            status_code=400,
            detail=f"Dateityp '{ext}' nicht erlaubt (jpg, jpeg, png, webp, gif).",
        )
    content = await file.read(8 * 1024 * 1024 + 1)
    if len(content) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail={"code": "theme_image_too_large", "params": {}})
    root_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    uploads_dir = os.path.join(root_dir, "static", "uploads")
    os.makedirs(uploads_dir, exist_ok=True)
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", file.filename or "background.png")
    fname = f"bg_{int(time.time())}_{safe_name}"
    dest = os.path.join(uploads_dir, fname)
    def _write_bg(path: str, data: bytes) -> None:
        with open(path, "wb") as f:
            f.write(data)
    await asyncio.to_thread(_write_bg, dest, content)
    return {"status": "success", "url": f"/static/uploads/{fname}"}


# =========================================================================
# M4 2026-12-03 — TEXT-EDIT-IN-CODE (Design-Standard: kein Override, echte Datei)
# Locate: Wo lebt ein Text? (Views, index.html, Locales de/en)
# Replace: Gezielte Ersetzung in EINER gejailten Datei (Backup + atomar).
# =========================================================================

_TEXT_EDIT_ROOTS = ("static",)
_TEXT_EDIT_VIEWS_DIR = os.path.join("static", "views")
_TEXT_EDIT_LOCALES = {os.path.join("static", "locales", f) for f in ("de.json", "en.json")}


def _text_edit_jailed_path(rel_path: str) -> Optional[str]:
    """Nur static/index.html, static/views/*.html und die beiden Locale-Dateien."""
    clean = str(rel_path or "").replace("\\", "/").lstrip("/").lstrip("./")
    root_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    candidate = os.path.normpath(os.path.join(root_dir, clean))
    ok = (
        candidate == os.path.join(root_dir, "static", "index.html")
        or os.path.dirname(candidate) == os.path.join(root_dir, "static", "views")
        or candidate in {os.path.normpath(os.path.join(root_dir, p)) for p in _TEXT_EDIT_LOCALES}
    )
    if not ok:
        return None
    if not os.path.isfile(candidate):
        return None
    return candidate


@router.post("/api/design/text-locate", dependencies=[_ArchonDepends(_check_admin)])
def api_design_text_locate(payload: DesignTextLocateBody = Body(...)):
    body = as_payload(payload)
    needle = str(body.get("needle") or "").strip()
    if len(needle) < 2:
        raise HTTPException(status_code=400, detail={"code": "text_needle_too_short", "params": {}})
    root_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    results = []

    def _scan_file(rel_path: str, kind: str) -> None:
        path = os.path.join(root_dir, rel_path)
        if not os.path.isfile(path):
            return
        try:
            text = open(path, "r", encoding="utf-8").read()
        except OSError:
            return
        count = text.count(needle)
        if count <= 0:
            return
        entry = {"file": rel_path.replace("\\", "/"), "kind": kind, "count": count}
        if kind == "locale":
            try:
                data = json.loads(text)
                keys = [k for k, v in data.items() if isinstance(v, str) and needle in v]
                entry["keys"] = keys[:5]
            except ValueError:
                pass
        results.append(entry)

    def _run_scan() -> None:
        idx_path = os.path.join(root_dir, "static", "index.html")
        if os.path.isfile(idx_path) and needle in open(idx_path, "r", encoding="utf-8").read():
            results.append({"file": "static/index.html", "kind": "view", "count": 1})
        views_dir = os.path.join(root_dir, "static", "views")
        if os.path.isdir(views_dir):
            for name in sorted(os.listdir(views_dir)):
                if name.endswith(".html"):
                    _scan_file(f"static/views/{name}", "view")
        for rel in ("static/locales/de.json", "static/locales/en.json"):
            _scan_file(rel, "locale")

    _run_scan()
    return {"matches": results, "needle": needle}


@router.post("/api/design/text-replace", dependencies=[_ArchonDepends(_check_admin)])
def api_design_text_replace(payload: DesignTextReplaceBody = Body(...)):
    body = as_payload(payload)
    needle = str(body.get("needle") or "")
    replacement = str(body.get("replacement") or "")
    rel_path = str(body.get("file") or "")
    if not needle or len(replacement) > 2000:
        raise HTTPException(status_code=400, detail={"code": "text_edit_bad_payload", "params": {}})
    path = _text_edit_jailed_path(rel_path)
    if path is None:
        raise HTTPException(status_code=400, detail={"code": "text_edit_path_denied", "params": {"file": rel_path}})

    def _do_replace() -> Dict[str, Any]:
        text = open(path, "r", encoding="utf-8").read()
        count = text.count(needle)
        if count == 0:
            return {"status": "not_found", "count": 0}
        if count > 1 and not bool(body.get("replace_all")):
            return {"status": "ambiguous", "count": count}
        backup = path + ".bak_textedit"
        with open(backup, "w", encoding="utf-8") as fh:
            fh.write(text)
        new_text = text.replace(needle, replacement) if bool(body.get("replace_all")) else text.replace(needle, replacement, 1)
        tmp = path + ".tmp_textedit"
        with open(tmp, "w", encoding="utf-8") as fh:
            fh.write(new_text)
        os.replace(tmp, path)
        return {"status": "success", "file": rel_path.replace("\\", "/"), "replaced": count if bool(body.get("replace_all")) else 1}

    result = _do_replace()
    return result

@router.post("/api/design/studio-bake")
async def api_design_studio_bake(request: Request):
    """Uebernimmt ID-verankerte Live-Studio-Regeln dauerhaft in themes.css
    und leert danach den Store (Zaehler zurueck auf 0).

    Struktur-Selektoren ohne '#' werden verworfen: sie treffen nicht das
    gepickte Element, sondern jedes Element mit gleichem Aufbau — die Ursache
    fuer mitwandernde Aenderungen in fremden Ansichten.
    """
    _check_admin(request)
    try:
        payload = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="invalid json")
    rules = (payload or {}).get("rules") or {}
    if not isinstance(rules, dict):
        raise HTTPException(status_code=400, detail="rules must be an object")

    clean, skipped = {}, []
    for sel, props in rules.items():
        if not isinstance(props, dict) or not props:
            continue
        if "#" not in str(sel):
            skipped.append(sel)
            continue
        clean[sel] = props

    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    css_path = os.path.join(root, "static", "css", "themes.css")
    if not os.path.isfile(css_path):
        raise HTTPException(status_code=500, detail="themes.css not found")

    stamp = datetime.datetime.now().strftime("%Y%m%d%H%M%S")
    try:
        shutil.copy2(css_path, css_path + ".bak_bake_" + stamp)
    except Exception as exc:
        print("[studio-bake] backup failed:", exc)

    lines = ["", "/* ============================================================",
             f"   UEBERNOMMEN AUS DEM LIVE-STUDIO {stamp}",
             f"   {len(clean)} ID-verankerte Regeln.",
             "   ============================================================ */"]
    for sel, props in clean.items():
        lines.append(f"{sel} {{")
        for k, v in props.items():
            val = str(v).replace(chr(92) + chr(39), chr(39))
            lines.append(f"  {k}: {val};")
        lines.append("}")
    lines.append(f"/* === Ende Uebernahme {stamp} === */")

    with open(css_path, "a", encoding="utf-8") as fh:
        fh.write(chr(10).join(lines) + chr(10))

    _save_json_delegate(_get_theme_live_file(), {
        "rules": {}, "rawCss": "", "textOverrides": {}, "htmlOverrides": {},
        "migration_version": stamp, "reset_all": False,
        "updated_at": datetime.datetime.now().isoformat(timespec="seconds"),
    })
    return {"status": "success", "count": len(clean), "skipped": skipped,
            "backup": "themes.css.bak_bake_" + stamp, "version": stamp}
