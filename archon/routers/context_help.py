from fastapi import Depends as _ArchonDepends
from pydantic import Field

from archon.routers._rbac import forbid_viewer_writes as _forbid_viewer_writes

"""
Archon OS Router fuer Kontext-Hilfe und UI-Assistenz.
Extrahiert aus main.py zur Modularisierung und Entschlackung des Monolithen.
"""
import asyncio
import json as _json
import logging
import os as _os

logger = logging.getLogger("archon.routers.context_help")

from typing import Any, Dict

from fastapi import APIRouter, Body, HTTPException

from archon.routers._validated_body import TypedBody, as_payload

router = APIRouter(dependencies=[_ArchonDepends(_forbid_viewer_writes)], tags=["context-help"])


class HelpAskBody(TypedBody):
    view_id: str = Field(default="operations", max_length=128)
    question: str = Field(default="", max_length=20_000)

HELP_CONTEXT_DATA = {
    "operations": {
        "title": "Operations",
        "subtitle": "Echtzeit-Leitstand, Playbooks, Kalender & EU AI Act / GoBD Compliance",
        "purpose": "Hier steuerst du den operativen Betrieb aller 70 Spezialisten, wechselst oben rechts per Multi-Mandanten-Switcher (Holding / GmbH / SPV) die aktive Gesellschaft (physisch isolierte SQLite-DBs) und exportierst mit einem Klick die prüferfertige GoBD- & EU-AI-Act-Verfahrensdokumentation als PDF.",
        "top_actions": [
            "Nutze die Kachel 'AI Act / GoBD', um das 70er-Risikoregister, Art.-4-Kompetenznachweise und den 1-Klick-PDF-Export der Verfahrensdokumentation zu öffnen.",
            "Starte fertige Mehr-Schritt-Prozesse über 'Playbooks' oder prüfe Fristen im 'Operations-Kalender'.",
            "Wechsle über den Mandanten-Umschalter in der Topbar zwischen Holding, operativer GmbH und SPV (inkl. getrennter Nummernkreise & DBs)."
        ],
        "starter_prompt": "Erkläre mir, wie ich im Operations-Dashboard die GoBD- und EU-AI-Act-Verfahrensdokumentation für meinen aktiven Mandanten als PDF exportiere."
    },
    "inbox": {
        "title": "Eingang & Triage (Intake)",
        "subtitle": "Operative Triage: HITL-Freigaben, E-Mails & Telegram",
        "purpose": "Zentrale Schleuse für alle eingehenden Signale. Hier genehmigst du Aktionen (Human-in-the-Loop), sichtest E-Mails und verarbeitest Nachrichten.",
        "top_actions": [
            "Filtere nach HITL-Freigaben, um blockierte Schreib-Aktionen der Agenten zu bestätigen.",
            "Synchronisiere das E-Mail-Postfach oder binde neue E-Mails direkt an Kontakte an.",
            "Übergib Nachrichten per Klick an einen spezialisierten Agenten zur automatischen Beantwortung."
        ],
        "starter_prompt": "Wie funktioniert der HITL-Freigabeprozess im Posteingang und wie kann ich eine E-Mail direkt von einem Agenten beantworten lassen?"
    },
    "org": {
        "title": "Organigramm & Teams",
        "subtitle": "Interaktiver 2D-Organisationsbaum aller 56 Agenten",
        "purpose": "Visualisiert die hierarchischen Beziehungen, Berichtswege und Rollen aller Agenten im Unternehmen. Ermöglicht das Umhängen von Vorgesetzten und Neukonfigurieren.",
        "top_actions": [
            "Klicke auf einen Agentenknoten, um das Eigenschaftsfenster zu öffnen und Name, Vorgesetzten oder Modell anzupassen.",
            "Nutze das Mausrad zum Zoomen und die linke Maustaste zum Verschieben der Arbeitsfläche.",
            "Beobachte die Status-Badges (Online / Busy / Idle) für jeden Agenten in Echtzeit."
        ],
        "starter_prompt": "Wie ändere ich den Vorgesetzten eines Agenten im Organigramm und wie wird das Modell für eine Rolle hinterlegt?"
    },
    "kader": {
        "title": "Agenten-Kader",
        "subtitle": "Vollständiges Verzeichnis aller 56 Rollen & Profile",
        "purpose": "Katalog aller aktivierten Agenten-Profile mit Aufgabenprofil, System-Prompts, Zuständigkeiten und Werkzeugberechtigungen.",
        "top_actions": [
            "Suche oder filtere nach Fachabteilungen (Geschäftsführung, IT, Marketing, Recht, Finanzen).",
            "Klicke auf eine Karte, um System-Prompts und operative Anweisungen zu bearbeiten.",
            "Weise dem Agenten direkt eine autonome Aufgabe zu."
        ],
        "starter_prompt": "Welcher Agent im Kader ist für rechtliche Prüfungen zuständig und welche Werkzeuge stehen ihm zur Verfügung?"
    },
    "crm": {
        "title": "CRM & Kundenbeziehungen",
        "subtitle": "Vollintegriertes Kunden- und Kontaktmanagement",
        "purpose": "Verwaltung von Leads, Kontakten, Kundenhistorien, Sprachnotizen und automatischer Dokumenten-Verknüpfung.",
        "top_actions": [
            "Erstelle neue Kontakte oder importiere bestehende Datenbestände.",
            "Nutze die Diktatfunktion im Kontakt-Drawer für schnelle Sprachmemos.",
            "Verknüpfe E-Mail-Verläufe und Rechnungen direkt mit Kundenkonten."
        ],
        "starter_prompt": "Wie lege ich einen neuen Kontakt an und verknüpfe ein Angebot damit?"
    },
    "erp": {
        "title": "ERP & Finanzen",
        "subtitle": "Angebote, Rechnungen, Mahnwesen & GoBD-Archivierung",
        "purpose": "Lückenlose kaufmännische Abwicklung: Generierung von Angeboten, Ausgangsrechnungen, Mahnläufen und GoBD-konformen Revisionsprotokollen.",
        "top_actions": [
            "Erzeuge aus einem genehmigten Angebot mit einem Klick eine Rechnung.",
            "Überprüfe fällige Forderungen in der Dunning Engine.",
            "Exportiere revisionssichere Buchungsdaten für Steuerberater oder DATEV."
        ],
        "starter_prompt": "Wie erstelle ich eine Ausgangsrechnung und starte einen Mahnlauf?"
    },
    "boardroom": {
        "title": "AI Boardroom",
        "subtitle": "Multidisziplinäre Strategiedebatten des C-Level-Kaders",
        "purpose": "Strukturiertes Debattier- und Entscheidungs-Framework. Spezialisierte C-Suite-Agenten wägen komplexe Fragestellungen aus Finanz-, Rechts-, Tech- und Markt-Sicht gegeneinander ab.",
        "top_actions": [
            "Formuliere eine strategische Frage oder Entscheidungsvorlage.",
            "Wähle das passende Framework (z. B. Pre-Mortem, Devil's Advocate, Delphi).",
            "Lass das Protokoll mit Dissens und Beschluss direkt im Obsidian-Vault archivieren."
        ],
        "starter_prompt": "Wie starte ich eine Boardroom-Debatte für eine strategische Investitionsentscheidung?"
    },
    "skills": {
        "title": "Skill- & Werkzeugmarkt",
        "subtitle": "Autonom erweiterbare Funktionsmodule nach Antigravity-Standard",
        "purpose": "Zentrales Verzeichnis aller installierten und synthetisierten Fähigkeiten. Agenten können zur Laufzeit neue Skills erlernen, testen und aktivieren.",
        "top_actions": [
            "Durchsuche vorhandene Skills nach Kategorien oder Schlüsselwörtern.",
            "Prüfe Quellcode und Sicherheitsfreigaben einzelner Fähigkeiten.",
            "Aktiviere neue Skills per Knopfdruck für bestimmte Agenten."
        ],
        "starter_prompt": "Wie installiere ich einen neuen Skill und weise ihn einem Agenten zu?"
    },
    "watchdog": {
        "title": "Internet-Watchdog · Radar",
        "subtitle": "Kontinuierliches Markt-, Wettbewerbs- & Bedrohungs-Monitoring",
        "purpose": "Autonomes Radar, das Web-Quellen, Nachrichten, Marktbegleiter und Sicherheits-Feeds scannt und relevante Signale direkt in den Posteingang triagiert.",
        "top_actions": [
            "Trage Suchbegriffe, URLs oder RSS-Feeds für das Dauermonitoring ein.",
            "Definiere Alarm-Schwellenwerte für automatische Benachrichtigungen.",
            "Lass Zusammenfassungen neuer Marktbewegungen durch den Research-Agenten erstellen."
        ],
        "starter_prompt": "Wie richte ich einen neuen Radar-Watcher für Wettbewerber-Aktivitäten ein?"
    },
    "design_system": {
        "title": "Design System Lab",
        "subtitle": "UI-Tokens, Komponenten & interaktive Schnittstellen-Vorschau",
        "purpose": "Entwicklungsumgebung für UI-Tokens, Farbpaletten, Typografie und standardisierte Tailwind-Komponenten des Archon-Design-Systems.",
        "top_actions": [
            "Prüfe Farbkontraste und Dark-Mode-Verhalten aller Kern-Komponenten.",
            "Kopiere vorgefertigte HTML- und Tailwind-Codeblöcke für neue Ansichten.",
            "Teste Buttons, Modals, Tabellen und Badges interaktiv im Sandkasten."
        ],
        "starter_prompt": "Wie übernehme ich eine Komponente aus dem Design System Lab in eine neue Ansicht?"
    },
    "css_studio": {
        "title": "Archon CSS Live Studio",
        "subtitle": "Echtzeit-Stilinspektor, Visual-Editor & Style-Override-Manager",
        "purpose": "Erlaubt das direkte Anpassen, Vermessen und persistente Speichern von CSS-Regeln und Layout-Größen auf der Live-Oberfläche.",
        "top_actions": [
            "Klicke auf den Inspektieren-Modus, um ein UI-Element direkt auf dem Bildschirm anzuwählen.",
            "Passe Abstände, Farben und Schriftarten im visuellen Inspector an.",
            "Speichere Regeln temporär oder übernehme sie dauerhaft in das Theme."
        ],
        "starter_prompt": "Wie nutze ich den CSS Studio Inspector, um Abstände eines Elements live anzupassen?"
    },
    "log_stream": {
        "title": "Telemetrie, Logs & GoBD-Revisions-Kette",
        "subtitle": "Echtzeit-Telemetrie, SHA-256 Audit-Log & LLM-Dispatch-Nachweise",
        "purpose": "Zentraler Stream aller Kernel-Ereignisse sowie das unveränderliche GoBD/ISO-27001 Audit-Log. Jeder ausgeführte oder durch Zero-Egress geblockte LLM-Call ist unter 'LLM-Dispatches' mit realem Ziel-Endpunkt, Provider, Modell, Ziel-Host und SHA-256-Hashkette prüfbar.",
        "top_actions": [
            "Wähle im Reiter 'GoBD / Revisions-Log' den Filter 'LLM-Dispatches', um Provider, Modell und Ziel-Host jedes KI-Aufrufs einzusehen.",
            "Prüfe die mathematische Unversehrtheit aller Blöcke per Klick auf 'Kette verifizieren' oder exportiere den Prüferbericht als CSV/JSON.",
            "Filtere im Live-Stream nach Loglevel (DEBUG, INFO, WARNING, ERROR) oder Agenten-ID."
        ],
        "starter_prompt": "Wie prüfe ich im GoBD-Audit-Log, an welchen Ziel-Host und Provider ein LLM-Dispatch gesendet wurde?"
    },
    "system_settings": {
        "title": "System Control Center (Einstellungen)",
        "subtitle": "Zentrale Steuerung für Hermes Core, Router & Guardrails, Zero-Egress & RBAC",
        "purpose": "Verwaltet alle Laufzeit-, Sicherheits- und Datenschutz-Richtlinien. Über 'ROUTER & GUARDRAILS' sowie 'PROVIDER & GATEWAY' steuerst du PreDecision, Memory, Injection Guard, Quality Gate, Token-Budgets, Zero-Egress und das isolierte Worker-Netzwerk.",
        "top_actions": [
            "Drücke '/' für die globale Schnellsuche (z. B. 'Zero-Egress', 'Hard-Block', 'Worker', 'SHA-256') und springe direkt zur Karte.",
            "Prüfe per Klick auf 'Posture prüfen' live die Zero-Egress-Konfiguration, das Worker-Netz (Internal=true) und die SHA-256-Hashkette.",
            "Nutze 'Live-Dock' oben rechts, um das Einstellungsfenster seitlich anzudocken."
        ],
        "starter_prompt": "Welche Einstellungen gibt es für Zero-Egress, den Privacy-Router Hard-Block und das isolierte Worker-Netzwerk?"
    },
    "approvals": {
        "title": "Approval-Policies & Freigaberegeln",
        "subtitle": "Schwellenwerte, 4-Augen-Prinzip, Eskalation & Urlaubsmodus",
        "purpose": "Steuert, welche finanziellen, vertraglichen oder operativen Aktionen Agenten eigenständig ausführen dürfen und ab welchem Betrag bzw. Risiko eine menschliche Freigabe (HITL) oder ein 4-Augen-Check greift.",
        "top_actions": [
            "Auto-Freigabe-Höchstgrenze & 4-Augen-Schwellenwert anpassen und speichern.",
            "Eskalation & Urlaubsmodus konfigurieren: Lege fest, an welche Vertretung offene Freigaben bei Abwesenheit oder Zeitüberschreitung automatisch weitergeleitet werden.",
            "Offene Freigabe-Anfragen rechts direkt genehmigen, ablehnen oder prüfen."
        ],
        "starter_prompt": "Wie funktioniert der Urlaubsmodus bei den Approval-Policies und wie richte ich eine Vertretung ein?",
        "faq": {
            "urlaub": "Der **Urlaubsmodus** (Vertretungs- & Eskalationsregel) verhindert, dass Freigaben liegen bleiben, wenn der primäre Entscheider abwesend ist: Ist der Modus aktiv oder läuft die konfigurierte Eskalationsfrist (Stunden) ab, werden offene HITL- und 4-Augen-Freigaben automatisch an die hinterlegte Vertretung bzw. den Fallback-Eskalationspfad weitergeleitet (oder nach Policy sicher blockiert)."
        }
    },
    "mission_control": {
        "title": "Dashboard / Mission Control",
        "subtitle": "Echtzeit-Telemetrie, Flottenlast & HITL-Freigaben",
        "purpose": "Zentrales Cockpit über Systemauslastung, aktive Agenten, Token-Verbrauch, laufende Tasks und offene Freigaben.",
        "top_actions": [
            "Nutze die KPI-Karten oben, um direkt in Tasks, Freigaben oder Token-Analysen zu springen.",
            "Synchronisiere die Live-Daten jederzeit über das Sync-Icon rechts oben."
        ],
        "starter_prompt": "Welche Kennzahlen zeigt das Mission Control Dashboard in Echtzeit an?"
    },
    "plugins": {
        "title": "Erweiterungen & Modul-Zentrale",
        "subtitle": "Alle Plugin-Gruppen & 36 Autonomie-Subsysteme",
        "purpose": "Zentrale Steuerung aller Hermes-Plugins nach Fachbereichen sowie der 36 Autonomie-, Resilienz- und Enterprise-Module.",
        "top_actions": [
            "Wechsle oben zwischen 'Plugin-Katalog' und 'Autonomie-Module (36)'.",
            "Filtere im Katalog über die Fachbereichs-Pills oder aktiviere/konfiguriere einzelne Module."
        ],
        "starter_prompt": "Was ist der Unterschied zwischen dem Plugin-Katalog und den 36 Autonomie-Modulen?"
    },
    "guardian": {
        "title": "Token Guard",
        "subtitle": "Raten-, Kosten- & Budgetwächter",
        "purpose": "Überwacht Tages- und Task-Budgets, Kontextlängen und Ratenlimits über alle Modelle hinweg.",
        "top_actions": [
            "Prüfe aktive Budgets und Drosselungen pro Modell.",
            "Passe Tageslimits oder Task-Obergrenzen direkt an."
        ],
        "starter_prompt": "Wie greift der Token Guard, wenn ein Agent sein Tagesbudget erreicht?"
    }
}


@router.get("/api/help/context/{view_id}")
def api_get_help_context(view_id: str):
    normalized = (view_id or "").strip().lower().replace("-", "_")
    ctx = HELP_CONTEXT_DATA.get(view_id) or HELP_CONTEXT_DATA.get(normalized)
    if not ctx:
        ctx = {
            "title": f"Ansicht: {view_id}",
            "subtitle": "Bereich im Archon Agentic OS",
            "purpose": "Dieser Bereich dient der operativen Steuerung und Interaktion mit dem Agenten-Ökosystem.",
            "top_actions": [
                "Nutze die Aktionen und Buttons im Kopfbereich der Ansicht.",
                "Stelle unten eine konkrete Frage an den System-Assistenten."
            ],
            "starter_prompt": f"Was kann ich im Bereich '{view_id}' tun und wie ist dieser aufgebaut?"
        }
    return ctx


def _load_support_profile_sync(profile_id: str) -> Dict[str, Any]:
    """D08-MED: Profilauflösung aus der SSOT (sync, nur via to_thread)."""
    for prof_path in ("agent_profiles.json", "data/agent_profiles.json"):
        if not _os.path.exists(prof_path):
            continue
        try:
            with open(prof_path, "r", encoding="utf-8") as pf:
                raw = _json.load(pf)
            items = raw.get("profiles", raw) if isinstance(raw, dict) else raw
            if isinstance(items, list):
                found = next(
                    (p for p in items if isinstance(p, dict) and p.get("id") == profile_id), {}
                )
            elif isinstance(items, dict):
                found = items.get(profile_id, {}) or {}
            else:
                found = {}
            if found:
                return dict(found)
        except Exception as exc:
            logger.debug("Support-Profil %s nicht ladbar aus %s: %s", profile_id, prof_path, exc)
    return {}


async def _load_support_profile_async(profile_id: str) -> Dict[str, Any]:
    """D08-MED: kein ``open`` im Event-Loop."""
    return await asyncio.to_thread(_load_support_profile_sync, profile_id)


@router.post("/api/help/ask")
async def api_ask_help_assistant(payload: HelpAskBody = Body(...)):
    payload = as_payload(payload)  # type: ignore[assignment]
    view_id = payload.get("view_id", "operations")  # type: ignore[attr-defined]
    question = payload.get("question", "").strip()  # type: ignore[attr-defined]
    if not question:
        raise HTTPException(status_code=400, detail="Keine Frage übermittelt.")

    normalized = (view_id or "").strip().lower().replace("-", "_")
    ctx = HELP_CONTEXT_DATA.get(view_id) or HELP_CONTEXT_DATA.get(normalized) or {}
    view_title = ctx.get("title", view_id)  # type: ignore[attr-defined]
    view_purpose = ctx.get("purpose", "Bereich im Archon Agentic OS.")  # type: ignore[attr-defined]
    top_actions = ctx.get("top_actions", [])  # type: ignore[attr-defined]

    system_prompt = (
        f"Du bist der hochkompetente, präzise Archon OS System-Assistent.\n"
        f"Der Nutzer befindet sich gerade in der Ansicht '{view_title}'.\n"
        f"Zweck dieser Ansicht: {view_purpose}\n"
        f"Zentrale Aktionen: {'; '.join(top_actions)}\n"
        f"Beantworte die Frage des Nutzers direkt, konkret und hilfreich auf Deutsch. "
        f"Verzichte auf Floskeln, Begrüßungen und Füllwörter. Gib praxisnahe Schritt-für-Schritt-Anleitungen."
    )

    import json as _json
    import os as _os

    import api_provider
    from backend.agent_router import router_instance
    # D08/MED: ~70 Profil-.env-Dateien beim TTL-Miss nicht im Event-Loop lesen.
    all_keys = await asyncio.to_thread(api_provider.collect_keys)
    reply_text = ""
    provider_errors: list[str] = []
    used_fallback = False

    # Konfiguriertes Support-/Hilfe-Profil aus model_routing & agent_profiles laden
    support_profile_id = "default"
    try:
        from backend.model_routing import load_config as _load_mr
        support_profile_id = (_load_mr() or {}).get("support_profile_id") or "default"
    except Exception as exc:
        logger.debug(f"model_routing-Konfiguration nicht ladbar, nutze Default-Support-Profil: {exc}")

    profile_cfg = {}
    # A4/D02: Root `agent_profiles.json` ist die SSOT; `data/agent_profiles.json`
    # ist ein veralteter Runtime-Cache (enthält z. B. noch 'micha', dafür kein
    # 'aggregation_lisa'). SSOT zuerst laden, damit sie gewinnt.
    profile_cfg = await _load_support_profile_async(support_profile_id)

    prof_prompt = str(profile_cfg.get("system_prompt") or "").strip()
    if prof_prompt:
        system_prompt = f"{prof_prompt}\n\n---\n{system_prompt}"

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": question}
    ]

    # Geordnete Provider-Kaskade: erst das konfigurierte Support-Profil, dann lokales Ollama/Gateway, dann Cloud-Keys
    candidates = []
    prof_prov = str(profile_cfg.get("provider") or "").strip().lower()
    prof_mod = str(profile_cfg.get("model") or "").strip()
    if prof_prov and prof_mod:
        candidates.append((prof_prov, prof_mod, True))

    candidates.extend([
        ("ollama", "qwen2.5:7b", True),
        ("omniroute", "auto", bool(all_keys.get("OMNIROUTE_API_KEY"))),
        ("openrouter", "google/gemma-4-31b-it:free", bool(all_keys.get("OPENROUTER_API_KEY"))),
        ("groq", "llama-3.3-70b-versatile", bool(all_keys.get("GROQ_API_KEY"))),
        ("openai", "gpt-4o-mini", bool(all_keys.get("OPENAI_API_KEY"))),
    ])
    for prov, mod, enabled in candidates:
        if not enabled or reply_text:
            continue
        try:
            res = await router_instance.chat_completion(messages, prov, mod, all_keys, max_tokens=500)
            if isinstance(res, str) and res.strip():
                reply_text = res.strip()
        except Exception as exc:
            provider_errors.append(f"{prov}/{mod}: {exc}")
            logger.error(f"Help-Assistant-Chat an {prov}/{mod} fehlgeschlagen: {exc}")

    # Fallback: Keyword-basierte / kontextspezifische Offline-Antwort
    if not reply_text:
        used_fallback = True
        q_low = question.lower()
        faq = ctx.get("faq", {})  # type: ignore[attr-defined]
        matched_faq = next((ans for kw, ans in faq.items() if kw in q_low), None)
        actions_txt = "\n- ".join(top_actions) if top_actions else "Siehe Bedienelemente im Kopfbereich der Ansicht."
        fallback_note = (
            "\n\n*(Keine KI-Antwort — Offline-Hilfe. Keiner der konfigurierten "
            "KI-Provider war erreichbar; bitte Ollama oder einen gültigen API-Key "
            "in den Einstellungen prüfen.)*"
        )
        if matched_faq:
            reply_text = f"{matched_faq}\n\n**Weitere Aktionen in {view_title}:**\n- {actions_txt}{fallback_note}"
        else:
            reply_text = (
                f"**{view_title}**\n\n"
                f"{view_purpose}\n\n"
                f"**Wichtigste Aktionen in diesem Bereich:**\n- {actions_txt}"
                f"{fallback_note}"
            )

    result = {
        "status": "degraded" if used_fallback else "success",
        "source": "heuristic" if used_fallback else "llm",
        "view_id": view_id,
        "question": question,
        "answer": reply_text,
    }
    if used_fallback:
        # D12/114: Fallback ist maschinenlesbar, kein `status: success`.
        result["fallback_reason"] = "ALL_PROVIDERS_UNAVAILABLE"
        result["provider_errors"] = provider_errors
    return result
