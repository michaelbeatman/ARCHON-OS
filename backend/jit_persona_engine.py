# -*- coding: utf-8 -*-
"""
backend/jit_persona_engine.py
=============================
Just-in-Time (JIT) Persona Induction Engine:
Ermöglicht Archon OS, hochspezialisierte Fachagenten-Profile bei Bedarf
vollkommen autonom und flüchtig in Millisekunden aus dem Nichts zu erzeugen
(z. B. für Nischenrecht, exotische APIs, historische Datenformate), die Aufgabe
isoliert auszuführen, das Ergebnis abzuliefern und die Instanz danach sauber
aus dem Speicher zu entfernen – oder auf Wunsch dauerhaft in den Kader aufzunehmen.
"""

import datetime
import json
import os
import re
import secrets
import sqlite3
from typing import Any, Dict, List, Optional

WORKSPACE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROFILES_FILE = os.path.join(WORKSPACE_DIR, "agent_profiles.json")


class JITPersonaEngine:
    def __init__(self):
        self._active_ephemeral_personas: Dict[str, Dict[str, Any]] = {}

    def analyze_and_induct_persona(self, task_prompt: str, domain_hint: Optional[str] = None) -> Dict[str, Any]:
        """
        Analysiert die Fragestellung und generiert eine maßgeschneiderte, flüchtige Persona.
        """
        uid = secrets.token_hex(4)
        
        # Domain & Titel Heuristik
        title = "Ad-hoc Fachexperte"
        role = "Spezialisierter Problemlöser"
        category = "7. Tech, Software & Data"
        model = "omniroute/deepseek/deepseek-v4.1-flash-1017"

        p_lower = task_prompt.lower()
        if any(w in p_lower for w in ["recht", "vertrag", "paragraph", "bgb", "dsgvo", "eu-richtlinie", "arbeitsrecht"]):
            category = "3. Recht, Steuern & Audit"
            title = f"Ad-hoc Jurist ({domain_hint or 'Spezialrecht'})"
            role = "Senior Legal & Regulatory Analyst"
            model = "mistral/mistral-large"
        elif any(w in p_lower for w in ["aktie", "dcf", "bilanz", "dividende", "steuern", "kpi", "ebitda"]):
            category = "2. Finanzen, M&A & Controlling"
            title = f"Ad-hoc Finanzanalyst ({domain_hint or 'Corporate Finance'})"
            role = "Quantitative Financial Specialist"
            model = "omniroute/deepseek/deepseek-v4.1-flash-1017"
        elif any(w in p_lower for w in ["code", "refactor", "bug", "sql", "datenbank", "docker", "python"]):
            category = "7. Tech, Software & Data"
            title = f"Ad-hoc Softwarearchitekt ({domain_hint or 'Systems'})"
            role = "Specialized Systems Engineer"
            model = "omniroute/deepseek/deepseek-v4.1-flash-1017"
        elif any(w in p_lower for w in ["bewerbung", "kandidat", "headhunter", "gehalt", "recruiting"]):
            category = "1. Strategie, Führung & Lebensplanung"
            title = f"Ad-hoc Talent Scout ({domain_hint or 'Executive Search'})"
            role = "Senior Talent & Recruiting Advisor"
            model = "omniroute/auto/best-free"

        persona_id = f"jit_{re.sub(r'[^a-z0-9]', '_', title.lower())}_{uid}"

        system_soul = f"""# JIT SPEZIALISTEN-PROFIL: {title}
Rolle: {role}
Fachdomäne: {category}
Modus: Flüchtige Just-in-Time Instanz (Archon OS Ephemeral Execution)

## DEINE MISSION
Du wurdest ad-hoc für folgende spezifische Fragestellung instanziiert:
"{task_prompt}"

## LEITPLANKEN & QUALITÄTSSTANDARDS
1. Tiefgehende fachliche Präzision ohne Allgemeinplätze oder Füllwörter.
2. Zitiere exakte Bestimmungen, Dateipfade, Zeilennummern oder mathematische Herleitungen.
3. Liefere am Ende ein klares, direkt umsetzbares Ergebnis für den Leitstand.
"""

        persona = {
            "id": persona_id,
            "name": title,
            "role": role,
            "category": category,
            "model": model,
            "is_ephemeral": True,
            "created_at": datetime.datetime.now().isoformat(),
            "soul_prompt": system_soul,
            "tools": ["local_memory", "core_dispatcher", "file_reader"]
        }

        # Im flüchtigen RAM-Register halten
        self._active_ephemeral_personas[persona_id] = persona

        return {
            "status": "persona_spawned",
            "persona_id": persona_id,
            "name": title,
            "role": role,
            "category": category,
            "model": model,
            "is_ephemeral": True,
            "message": f"Flüchtige Persona '{title}' erfolgreich für die Spezialaufgabe erzeugt."
        }

    def execute_with_persona(
        self, persona_id: str, prompt: str, *, executor: Optional[Any] = None
    ) -> Dict[str, Any]:
        """Führt eine Aufgabe mit der flüchtigen Persona aus.

        ``executor`` ist der einzige Erbringungsnachweis: ohne ihn (oder ohne
        verifizierbaren Effekt) ist das Ergebnis ``error`` mit leerem Result.
        """
        persona = self._active_ephemeral_personas.get(persona_id)
        if not persona:
            return {"status": "error", "message": f"Flüchtige Persona {persona_id} existiert nicht oder wurde bereits bereinigt."}

        # F10-3: ``completed`` ist ausschliesslich einem nachgewiesenen Effekt
        # vorbehalten. Ein Executor muss einen nichtleeren Resultattraeger PLUS
        # einen Verifikationsnachweis liefern. Ohne Backend oder ohne Nachweis
        # ist die Ausführung ein Fehler mit leerem Ergebnis — nie ein
        # vorformulierter Erfolg und kein Simulations-Erfolg.
        empty = {
            "status": "error",
            "persona_id": persona_id,
            "actor": persona["name"],
            "model_used": persona["model"],
            "executed_at": datetime.datetime.now().isoformat(),
            "result": "",
            "reason": "EXECUTION_NOT_VERIFIED",
        }
        if executor is None:
            return dict(empty)

        try:
            outcome = executor(persona, prompt)
        except Exception as exc:
            return dict(empty, status="error", reason=f"EXECUTION_BACKEND_FAILED: {exc}")

        verified = False
        result = ""
        evidence = None
        if isinstance(outcome, dict):
            status = str(outcome.get("status") or "").strip().lower()
            candidate = outcome.get("result", outcome.get("output", outcome.get("content", "")))
            if isinstance(candidate, str):
                result = candidate.strip()
            elif isinstance(candidate, (list, dict)):
                result = json.dumps(candidate, ensure_ascii=False, sort_keys=True)
            evidence = outcome.get("effect_verified", outcome.get("verification", outcome.get("evidence")))
            if isinstance(evidence, dict):
                inner = str(evidence.get("status") or evidence.get("verification") or "").strip().lower()
                verified = inner in ("verified", "success", "completed", "ok")
            elif isinstance(evidence, (list, dict)) and evidence:
                verified = True
            else:
                verified = bool(evidence)
            verified = (
                verified and status in ("success", "ok", "completed")
                and bool(result)
            )
        if not verified:
            return empty

        return {
            "status": "completed",
            "simulated": False,
            "persona_id": persona_id,
            "actor": persona["name"],
            "model_used": persona["model"],
            "executed_at": datetime.datetime.now().isoformat(),
            "result": result,
            "effect_verified": True,
            "evidence": evidence,
        }

    def purge_persona(self, persona_id: str) -> bool:
        """Entfernt die Persona nach Aufgabenerledigung restlos aus dem flüchtigen Speicher."""
        if persona_id in self._active_ephemeral_personas:
            del self._active_ephemeral_personas[persona_id]
            return True
        return False

    def list_active_ephemeral_personas(self) -> List[Dict[str, Any]]:
        """Gibt alle aktuell aktiven flüchtigen Spezialisten-Personas zurück."""
        return list(self._active_ephemeral_personas.values())

    def graduate_to_permanent_cadre(self, persona_id: str) -> Dict[str, Any]:
        """Befördert eine flüchtige Persona dauerhaft in den Agentenkader (agent_profiles.json)."""
        persona = self._active_ephemeral_personas.get(persona_id)
        if not persona:
            return {"status": "error", "message": f"Persona {persona_id} nicht gefunden."}

        # Lade agent_profiles.json
        profiles = []
        if os.path.exists(PROFILES_FILE):
            with open(PROFILES_FILE, "r", encoding="utf-8") as f:
                profiles = json.load(f)

        # Prüfe ob bereits existiert
        if any(p.get("id") == persona["id"] for p in profiles):
            return {"status": "already_exists", "message": "Persona existiert bereits im permanenten Kader."}

        new_profile = {
            "id": persona["id"],
            "name": persona["name"],
            "role": persona["role"],
            "category": persona["category"],
            "model": persona["model"],
            "avatar": "/static/avatars/avatar_001.jpg",
            "prompt": persona["soul_prompt"],
            "graduated_from_jit": True,
            "graduated_at": datetime.datetime.now().isoformat()
        }
        profiles.append(new_profile)

        with open(PROFILES_FILE, "w", encoding="utf-8") as f:
            json.dump(profiles, f, indent=2, ensure_ascii=False)

        # Aus Ephemeral-Register austragen
        del self._active_ephemeral_personas[persona_id]

        return {
            "status": "graduated",
            "persona_id": persona["id"],
            "name": persona["name"],
            "message": f"Persona '{persona['name']}' wurde erfolgreich dauerhaft in den Kader übernommen!"
        }


# Singleton
_jit_persona_engine = None

def get_jit_persona_engine() -> JITPersonaEngine:
    global _jit_persona_engine
    if _jit_persona_engine is None:
        _jit_persona_engine = JITPersonaEngine()
    return _jit_persona_engine
