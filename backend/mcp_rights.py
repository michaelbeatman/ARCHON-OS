"""Rechte je Agent: welcher Schluessel darf in welchem Bereich lesen oder handeln.

Die Rechte stehen am API-Schluessel (``{"aufgaben": "write", "finanzen": "read"}``).
Ein Schluessel ohne gesetzte Rechte verhaelt sich wie bisher und erreicht die drei
allgemeinen Werkzeuge nicht. Mit Rechten laeuft der Alltag ohne Nachfrage; Geld,
Loeschen, Veroeffentlichen, Agentenaenderungen und Eingriffe in den Rechner brauchen
weiter eine Freigabe. Anmeldung, Schluessel, Passkeys, Freigaben und die
Schutzfunktionen selbst sind ueber MCP nie erreichbar.

Im Zweifel streng: Was keinem Bereich zugeordnet ist, liegt in "sonstiges" und
braucht bei jeder Aenderung eine Freigabe.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Mapping, NamedTuple, Optional, Tuple

AREAS: Dict[str, str] = {
    "aufgaben": "Aufgaben, Projekte und Ideen",
    "agenten": "Agenten, Chat und Boardroom",
    "workflows": "Workflows und Programm-Läufe",
    "inhalte": "Videos, Beiträge, Themen und Recherche",
    "wissen": "Wissen, Notizen und Dateien",
    "kommunikation": "E-Mail, Kalender und Kontakte",
    "finanzen": "Angebote, Rechnungen, Verträge und Zahlungen",
    "system": "Einstellungen, Erweiterungen und Betrieb",
    "sonstiges": "Alles Übrige",
}
LEVELS = ("read", "write")
Rights = Dict[str, str]

FIND, DESCRIBE, CALL = "archon__find_function", "archon__describe_function", "archon__call_function"
GENERIC_TOOLS = frozenset({FIND, DESCRIBE, CALL})

# Bereich je Schnittstelle, der erste Treffer gilt. Verglichen wird ohne "/api/",
# "v1/", "v2/" und "operations/".
_AREA_RULES: Tuple[Tuple[str, str], ...] = (
    (r"erp|contracts|deals|treasury|receipts|dunning|esign|portal|corporate|documents|org/budgets|"
     r"views/budgets|tasks/[^/]+/(allocate-budget|budget)|projects/[^/]+/budget|tenants|time", "finanzen"),
    (r"content-machine|seo|watchdog/(youtube|titles|summary)|voice|studio|research|needs-me|oracle|"
     r"tools/image_generate|vision|inbox-watcher|ticker", "inhalte"),
    (r"crm|calendar|channels|email-drafts|inbox|telegram|comm-feed|notifications|mobil|ceo-inbox|"
     r"settings/smtp|views/inbox", "kommunikation"),
    (r"kanban|scrum|projects|mission-control|usecases|tasks|decisions|snapshots|traces|feedback", "aufgaben"),
    (r"workflows|playbooks|arcx|execution|eval|bot-screen|browser|sandbox|run|views/showroom/run-code", "workflows"),
    (r"vault|brain|library|notebooks|memory|rag|views/(library|showroom)|wiki|fabric|context-packages|"
     r"skills/(obsidian|rag)|precedents", "wissen"),
    (r"agents|agent|hermes|chat|quickchat|boardroom|roles|hr|marketplace|squad-packs|jarvis|handoff|consensus|"
     r"swarm|simulation|prompts|prompt-studio|autonomy|org|org-chart|org-hierarchy|paperclip|help|shadow-mode|"
     r"reasoning|evolution|finetuning|skills|profiles", "agenten"),
    (r"settings|system|watchdog|theme|themes|design|container|docker|services|models|llm-providers|router|routing|"
     r"cache|plugins|modules|aex|mcp|health|healing|fleet|logs|status|telemetry|hud|metrics|backup|events|"
     r"event-ledger|event-policies|concurrency|onboarding|legal|ui|observability|kpi|config|gateway|templates|"
     r"governance|compliance|chaos|diff|preflight|demo|audit|views/theme", "system"),
)
_AREA_RE = tuple((re.compile(rf"(?:{rule})(?:/|$)"), area) for rule, area in _AREA_RULES)
_STRIP = re.compile(r"^/api/(?:v\d+/)?(?:operations/)?")

# Nie ueber MCP, weder lesend noch schreibend.
_LOCKED = re.compile(
    r"/api/(auth|debug-db|db|proxy|config|workspace|provider-keys|permission-gates|policy-gates|client-events|a2a)(/|$)"
    r"|/operations/(keys|mcp|mcp-access|gdpr|raw|backup)(/|$)|passkey|break-glass|warrants?(/|$)|oauth|raw_config"
    r"|(^|[/_-])(secrets?|credentials?|passwords?|tokens?|api-?keys?|save-key)([/_-]|$)"
    r"|webhooks?(/|$)|/portal/links/|hitl|/container/files?(/|$)|/stream$|audit-log/export|quarantine",
    re.IGNORECASE,
)
# Entscheidungen des Menschen und Schutzfunktionen: lesen ja, aendern nein.
_LOCKED_WRITE = re.compile(
    r"/(approve|reject|deny|decide|decision|decisions|resolve|override|accept|acknowledge|liability-ack)(/|$)"
    r"|/approvals(/|$)|/needs-me(/(?!topics/refresh$)|$)|/guardian(/|$)|/security/|/privacy-routing|/arcx/runs/.+/apply$"
    r"|/autonomy|takeover|/governance/|/compliance/|/audit|/gdpr|/tenants/switch|set-active|/onboarding/|/quality-review"
    r"|/inbound/|telegram/relay|/notifications/policy|/demo(/|$)|egress|/api/settings$"
    # Umwege um eine wartende Entscheidung; dafuer gibt es die geprueften festen Werkzeuge.
    r"|/api/kanban$|/kanban/tasks/[^/]+(/status)?$|/kanban/bulk|/mission-control/tasks/(move|.+/cancel)"
    r"|/workflows/.+/resume(-suspended)?$",
    re.IGNORECASE,
)
# Geld, Loeschen, Veroeffentlichen, Agentenaenderungen, Eingriffe in den Rechner.
_SENSITIVE = re.compile(
    r"delete|remove|purge|erase|anonymi[sz]e|evict|clear|reset|discard|restore|rollback|overwrite"
    r"|publish|dispatch|send|broadcast|invite|rsvp|relay|notify|/push|email|smtp|/emit|export-desktop"
    r"|budget|payment|treasury|dunning|invoice|bank|mark-paid|esign|/sign|deploy|recruit|hire|number-ranges"
    r"|hermes/|/agents?$|/roles|soul|personalakte|squad-packs|org-hierarchy|/org/|batch-status|canary|promote"
    r"|/model(s|-routing)?(/|$)|llm-providers|skills/(?!obsidian|rag)|marketplace|evolve|jit-persona|ephemeral"
    r"|exec|run-code|/run$|sandbox|docker|container|gateway|bot-screen|browser|/update|install|upgrade|restart"
    r"|shutdown|drain|optimize-db|consolidation/run|plugins?|modules?/|/aex|mcp|git/|save-full-html|text-replace|bake"
    r"|chaos|import|/heal|/services$|scan-directory|inbox-watcher/config|host-state"
    r"|/workflows/(templates|schedules|event-policies)$",
    re.IGNORECASE,
)
# Ausloeser, die nach Ausfuehrung klingen, aber zum Alltag des Bereichs gehoeren.
_ROUTINE = re.compile(
    r"/workflows/(templates/[^/]+/run|dag/run)$|/playbooks/[^/]+/run$|/research/run$|/boardroom/run$"
    r"|/eval/run$|/oracle/run$|/execution/(dry-run|idempotency/check|checkpoints/save)$|/standup/run$"
)

# Bereich und noetige Stufe der festen Werkzeuge; None = nur eigene Daten, immer erlaubt.
TOOL_AREAS: Dict[str, Optional[Tuple[str, str]]] = {
    "archon__get_overview": ("aufgaben", "read"), "archon__list_my_approvals": None, "archon__get_job": None,
    FIND: None, DESCRIBE: None, CALL: None,
    "archon__list_tasks": ("aufgaben", "read"), "archon__get_task": ("aufgaben", "read"),
    "archon__list_task_outputs": ("aufgaben", "read"), "archon__get_task_output": ("aufgaben", "read"),
    "archon__create_task": ("aufgaben", "write"), "archon__update_task_status": ("aufgaben", "write"),
    "archon__add_task_comment": ("aufgaben", "write"), "archon__cancel_task": ("aufgaben", "write"),
    "archon__start_task": ("agenten", "write"), "archon__chat_with_agent": ("agenten", "write"),
    "archon__list_agents": ("agenten", "read"), "archon__list_specialists": ("agenten", "read"),
    "archon__ask_specialist": ("agenten", "write"), "archon__compress_agent_context": ("agenten", "write"),
    "archon__set_agent_status": ("agenten", "write"), "archon__set_agent_model": ("agenten", "write"),
    "archon__trigger_boardroom_debate": ("agenten", "write"),
    "archon__list_workflow_templates": ("workflows", "read"), "archon__list_workflow_runs": ("workflows", "read"),
    "archon__get_workflow_run": ("workflows", "read"), "archon__get_program_changes": ("workflows", "read"),
    "archon__list_workflow_node_plugins": ("workflows", "read"),
    "archon__create_workflow_template": ("workflows", "write"), "archon__run_workflow_template": ("workflows", "write"),
    "archon__resume_workflow_run": ("workflows", "write"), "archon__run_program": ("workflows", "write"),
    "archon__list_topics": ("inhalte", "read"), "archon__refresh_topics": ("inhalte", "write"),
    "archon__search_vault": ("wissen", "read"),
    "archon__search_crm_contacts": ("kommunikation", "read"), "archon__get_inbox_messages": ("kommunikation", "read"),
    "archon__get_system_metrics": ("system", "read"),
}
RESOURCE_AREAS = {"archon://metrics": "system"}


class Access(NamedTuple):
    """Einordnung einer Schnittstelle."""

    area: str
    write: bool
    sensitive: bool
    locked: bool


def classify(method: str, path: str) -> Access:
    """Bereich und Schutzbedarf von ``method path``; gilt fuer Vorlage und fertigen Pfad."""
    write = method.upper() not in ("GET", "HEAD")
    short = _STRIP.sub("", path).strip("/")
    area = next((area for rule, area in _AREA_RE if rule.match(short)), "sonstiges")
    locked = not path.startswith("/api/") or bool(_LOCKED.search(path)) or (write and bool(_LOCKED_WRITE.search(path)))
    sensitive = write and not _ROUTINE.search(path) and (
        method.upper() == "DELETE" or area in ("finanzen", "sonstiges") or bool(_SENSITIVE.search(path))
    )
    return Access(area, write, sensitive, locked)


def clean_rights(value: Any) -> Optional[Rights]:
    """Prueft Rechte aus Eingaben; ``None`` bedeutet "wie bisher". Unbekanntes ist ein Fehler."""
    if value is None:
        return None
    if not isinstance(value, Mapping):
        raise ValueError("Die Rechte müssen ein Objekt aus Bereich und Stufe sein.")
    rights: Rights = {}
    for area, level in value.items():
        if area not in AREAS:
            raise ValueError(f"Unbekannter Bereich: '{area}'.")
        if level in (None, "", "none"):
            continue
        if level not in LEVELS:
            raise ValueError(f"Unbekannte Stufe für '{area}': '{level}'.")
        rights[str(area)] = str(level)
    return rights


def allows(rights: Optional[Mapping[str, str]], area: str, write: bool) -> bool:
    level = (rights or {}).get(area)
    return level == "write" or (level == "read" and not write)


def parse_function(name: Any) -> Tuple[str, str]:
    """``"GET /api/..."`` in Methode und Pfad; leere Werte bei falscher Form."""
    method, _, path = str(name or "").strip().partition(" ")
    return (method.upper(), path.strip()) if path.strip().startswith("/") else ("", "")


def problem(name: str, args: Mapping[str, Any], key_info: Mapping[str, Any]) -> str:
    """Warum dieser Schluessel das Werkzeug nicht nutzen darf; leer, wenn er darf."""
    rights = key_info.get("rights")
    if rights is None:
        if name in GENERIC_TOOLS:
            return ("Für diesen Schlüssel sind noch keine Rechte je Bereich gesetzt. Das macht der Mensch in Archon"
                    " unter Einstellungen, API-Keys.")
        return ""
    if name == CALL:
        method, path = parse_function(args.get("function"))
        access = classify(method, path)
        if access.locked:
            return "Diese Funktion ist über MCP gesperrt. Sie lässt sich nur in Archon selbst bedienen."
        need: Optional[Tuple[str, str]] = (access.area, "write" if access.write else "read")
    elif name in TOOL_AREAS:
        need = TOOL_AREAS[name]
    else:
        return f"'{name}' ist keinem Bereich zugeordnet und deshalb gesperrt."
    if need is None or allows(rights, need[0], need[1] == "write"):
        return ""
    verb = "ändern" if need[1] == "write" else "lesen"
    return f"Dieser Schlüssel darf im Bereich „{AREAS[need[0]]}“ nicht {verb}."


def effective_policy(
    name: str, policy: Mapping[str, Any], args: Mapping[str, Any], key_info: Mapping[str, Any]
) -> Dict[str, Any]:
    """Regel eines Aufrufs: noetige Stufe des Schluessels und ob ein Mensch freigeben muss."""
    if name == CALL:
        access = classify(*parse_function(args.get("function")))
    if key_info.get("rights") is not None and name == "archon__cancel_task":
        return {**policy, "hitl": True, "domain": "system"}  # Abbrechen ist endgueltig wie Loeschen
    if name == CALL:
        if not access.write:
            return {**policy, "scope": "read_only", "hitl": False}
        return {**policy, "scope": "agent_execute", "hitl": access.sensitive or access.locked, "domain": "system"}
    # Agentenlaeufe sind Alltag, sobald der Mensch dem Schluessel das Recht dafuer gegeben hat.
    need = TOOL_AREAS.get(name)
    if policy.get("domain") in ("agent_dispatch", "boardroom") and need and allows(key_info.get("rights"), need[0], True):
        return {**policy, "hitl": False}
    return dict(policy)


def area_overview(rights: Optional[Mapping[str, str]]) -> List[Dict[str, str]]:
    names = {"read": "lesen", "write": "lesen und ändern"}
    return [{"area": area, "label": label, "right": names.get(str((rights or {}).get(area)), "kein Zugriff")}
            for area, label in AREAS.items()]
