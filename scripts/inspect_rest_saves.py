"""Zeigt fetch-Ziele und umgebende Body-Keys für die restlichen save*-Funktionen."""
from pathlib import Path
import re

names = [
    "saveCurrentErpItem", "saveErpItemFromDrawer", "submitErpOfferDocument",
    "submitErpBankImport", "saveOperatorNotes", "saveMoAConfig",
    "saveToolConfigFromModal", "saveCustomDesignPreset", "saveCurrentPluginConfig",
    "saveOpsTaskPreset", "saveOrgHierarchyPreset", "saveSkillDetailsFromModal",
    "saveAndCloseWatchdogSettingsModal", "submitWatchdogNewTarget",
]
for p in list(Path("/app/static/js").glob("*.js")) + [Path("/app/static/index.html")]:
    text = p.read_text(encoding="utf-8", errors="ignore")
    for name in names:
        patterns = [
            rf"function\s+{name}\s*\(",
            rf"window\.{name}\s*=\s*(?:async\s+)?function\s*\(",
            rf"{name}\s*[:=]\s*(?:async\s+)?function\s*\(",
        ]
        hits = []
        for pat in patterns:
            hits += list(re.finditer(pat, text))
        if not hits:
            continue
        for h in hits[:1]:
            end = min([x.start() for x in re.finditer(r"\n\s*(?:function|window\.[A-Za-z_$][\w$]*\s*=)", text[h.start()+10:])] or [len(text)])
            body = text[h.start():h.start()+end]
            urls = re.findall(r"fetch\(\s*[`\"']([^`\"']+)", body)
            keys = sorted(set(re.findall(r"\b([a-z_][a-z0-9_]*)\s*:", body)))
            print(f"{name:36s} {p.name:28s} {urls[:2]} keys={keys[:12]}")
