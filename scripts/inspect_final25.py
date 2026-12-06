"""Gibt die Quelltexte der restlichen Legacy-Funktionen kompakt aus."""
from pathlib import Path
import re

names = [
    "analyzeInboxDetailInChat", "autoAlignOrgHierarchy", "captureScreenForAgentChat",
    "convertCurrentInboxDetailToTask", "convertErpDocToInvoice", "convertModalInboxToTask",
    "handleDiceClick", "humanOverrideQualityReview", "jumpToMasterChatWithCurrentAgent",
    "opsQuickAction", "optimizePromptWithAI", "previewErpDocumentInStudio",
    "loadOpsTaskPreset", "loadOrgHierarchyPreset", "refreshPaperclipAndProfiles",
    "renderSettingsServices", "renderSettingsUsersTable", "saveCurrentErpItem",
    "saveErpItemFromDrawer", "submitErpBankImport", "submitErpOfferDocument",
    "submitWatchdogNewTarget", "startCurrentDetailTask", "testCadreAgentCursor",
    "triggerTaskQualityReview",
]
sources = list(Path("/app/static/js").glob("*.js")) + [Path("/app/static/index.html")]
for name in names:
    for p in sources:
        text = p.read_text(encoding="utf-8", errors="ignore")
        m = re.search(rf"(?:function\s+{name}\s*\(|window\.{name}\s*=\s*(?:async\s+)?function\s*\()", text)
        if not m:
            continue
        body = text[m.start():m.start()+900]
        urls = re.findall(r"fetch\(\s*[`\"']([^`\"']+)", body)
        calls = re.findall(r"\b([a-zA-Z_$][\w$]*)\s*\(", body)
        print(f"\n--- {name} ({p.name}) fetch={urls[:2]}")
        print(body[:450].replace("\n", " ")[:450])
        break
