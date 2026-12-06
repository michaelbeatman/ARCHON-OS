"""Legacy↔React-Abgleich pro Ansicht: fehlende Aktionen/IDs in den generierten Views."""
from pathlib import Path
import re

ROOT = Path("/app")
pairs = {
    "operations": ("static/views/operations_view.html", "ui/src/views/generated/OperationsView.tsx"),
    "master-chat": ("static/views/master_chat_view.html", "ui/src/views/generated/MasterChatView.tsx"),
    "inbox": ("static/views/inbox_view.html", "ui/src/views/generated/InboxView.tsx"),
    "agent-profiles": ("static/views/agent_profiles_view.html", "ui/src/views/generated/AgentProfilesView.tsx"),
    "addresses": ("static/views/view_addresses.html", "ui/src/views/generated/AddressesView.tsx"),
    "items": ("static/views/view_items.html", "ui/src/views/generated/ItemsView.tsx"),
    "operations-erp": ("static/views/view_operations_erp.html", "ui/src/views/generated/OperationsErpView.tsx"),
    "finance": ("static/views/view_finance.html", "ui/src/views/generated/FinanceView.tsx"),
    "guardian": ("static/views/view_guardian.html", "ui/src/views/generated/GuardianView.tsx"),
    "plugins": ("static/views/view_plugins.html", "ui/src/views/generated/PluginsView.tsx"),
    "research": ("static/views/view_research.html", "ui/src/views/generated/ResearchView.tsx"),
    "showroom": ("static/views/view_showroom.html", "ui/src/views/generated/ShowroomView.tsx"),
    "library": ("static/views/library_view.html", "ui/src/views/generated/LibraryView.tsx"),
    "log-stream": ("static/views/log_stream_view.html", "ui/src/views/generated/LogStreamView.tsx"),
    "watchdog": ("static/views/watchdog_view.html", "ui/src/views/generated/WatchdogView.tsx"),
    "approval-policies": ("static/views/view_approval_policies.html", "ui/src/views/generated/ApprovalPoliciesView.tsx"),
}

la = (ROOT / "ui/src/lib/legacyActions.ts").read_text(encoding="utf-8")
handled = set(re.findall(r"^\s{2}([A-Za-z_]\w*):\s*\(", la, re.M))
handled.update(re.findall(r"^\s{2}([A-Za-z_]\w*):\s*\{ url:", la, re.M))

def funcs(text: str, attr: str) -> set[str]:
    out = set()
    for m in re.finditer(attr + r'="([^"]+)"', text):
        expr = m.group(1)
        for f in re.finditer(r"\b([A-Za-z_$][\w$]*)\s*\(", expr):
            out.add(f.group(1).split(".")[-1])
    return out

print("| Ansicht | Legacy-Aktionen | Fehlen im React-View | Davon ohne globalen Handler |")
print("|---|---:|---:|---|")
for name, (hp, rp) in pairs.items():
    h = ROOT / hp
    r = ROOT / rp
    if not h.exists() or not r.exists():
        continue
    ht = h.read_text(encoding="utf-8", errors="ignore")
    rt = r.read_text(encoding="utf-8", errors="ignore")
    lf = funcs(ht, r"onclick")
    rf = funcs(rt, r"data-legacy-click")
    missing = lf - rf
    hard = {f for f in missing if f not in handled and not re.match(r"^(close|open|set|switch|toggle|copy|download|export|clear|reset|restore|add|insert|focus|cds|undo|dismiss|select|print|apply|create|save|submit|delete|remove|load|fetch|render|refresh|trigger|test|verify|handle|optimize|analyze|convert|jump|ops|capture|human|preview|prompt|schedule|send|auto|start|stop|run|accept|approve|reject|confirm|mark|pause|clone|generate|evict|consolidate|push|register|backup|deploy|assign|activate|filter|sort|search|collapse|expand|hide|show|insert|recruit|translate|export|import)", f, re.I)}
    print(f"| {name} | {len(lf)} | {len(missing)} | {len(hard)} |")
    if hard:
        print("   " + ", ".join(sorted(hard)))
