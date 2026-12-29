"""
backend/compliance_engine.py
============================
M49 — EU AI Act Compliance-Engine, Art.-4-KI-Kompetenzregister & GoBD-Verfahrensdokumentations-Aggregator.

Bündelt:
1. Art. 4 EU AI Act KI-Kompetenznachweis-Register (`ai_act_literacy_register.json`) mit
   SHA-256 Nachweis-Hash und automatischer Verkettung im GoBD-Audit-Log (`chained_audit_log`).
2. Pflicht-Guardrail-Prüfung (`evaluate_guardrails` & `check_activation_allowed`) vor
   Aktivierung von Anhang-III-Hochrisiko-Spezialisten.
3. Vollständige Laufzeit-Datenerhebung (`collect_verfahrensdokumentation_snapshot`) aus
   echtem Systemzustand: aktiver Mandant (M43), physische SQLite-DB-Isolation, Nummernkreise,
   GoBD-Merkle-Hashketten-Beweis (M21), Datenschutz-/Zero-Egress-Routing (M22) und
   70er-Spezialisten-Inventar inkl. SOUL-SHA-256-Prüfsummen.
"""

from __future__ import annotations

import datetime
import hashlib
import json
import logging
import os
import sys
import threading
import uuid
from typing import Any, Dict, List, Optional

from archon.core.runtime import WORKSPACE_DIR

logger = logging.getLogger(__name__)


def _audit_strict() -> bool:
    raw = str(os.environ.get("ARCHON_AUDIT_STRICT", "1") or "1").strip().lower()
    return raw not in {"0", "false", "no", "off", "none"}


DEFAULT_LITERACY_FILE = os.path.join(WORKSPACE_DIR, "data", "ai_act_literacy_register.json")
# D15-H2: dieselbe Prompt-SSOT wie im Inventar, damit Pin und Live-Hash
# bitgleich verglichen werden koennen. WICHTIG: archon.core.runtime.WORKSPACE_DIR
# ist der Agent-Workspace (./agent_workspace), NICHT der Repo-Root — die
# Profile liegen am Repo-Root. Frueher griff _canonical_soul_sha256() direkt
# auf souls/<id>/SOUL.md zu und hat diesen Unterschied nie sichtbar gemacht.
_REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROFILES_FILE = os.path.join(_REPO_ROOT, "agent_profiles.json")


class ComplianceEngine:
    """Zentrale Engine für EU AI Act Art. 4 / Anhang III Governance & GoBD-Verfahrensdokumentation."""

    def __init__(
        self,
        literacy_file: str = DEFAULT_LITERACY_FILE,
        inventory_mgr: Any = None,
        tenant_mgr: Any = None,
        audit_logger: Any = None,
    ) -> None:
        self.literacy_file = literacy_file
        self._inventory_mgr = inventory_mgr
        self._tenant_mgr = tenant_mgr
        self._audit_logger = audit_logger
        self._lock = threading.RLock()
        os.makedirs(os.path.dirname(os.path.abspath(self.literacy_file)), exist_ok=True)

    def _get_inventory_mgr(self):
        if self._inventory_mgr is not None:
            return self._inventory_mgr
        from backend.eu_ai_act_inventory import eu_ai_act_inventory_manager
        return eu_ai_act_inventory_manager

    def _get_tenant_mgr(self):
        if self._tenant_mgr is not None:
            return self._tenant_mgr
        from backend.tenant_context import tenant_context
        return tenant_context

    def _get_audit_log(self):
        if self._audit_logger is not None:
            return self._audit_logger
        from backend.audit_log import chained_audit_log
        return chained_audit_log

    def record_blocked_proof(
        self,
        *,
        agent_id: str,
        reason: str,
        error_code: str = "COMPLIANCE_BLOCKED",
        provider: str = "",
        model: str = "",
        target_endpoint: str = "egress-firewall://proof.local",
    ) -> Dict[str, Any]:
        """F1b/HIGH: signierter llm_dispatch-Proof fuer jeden EU-AI-Act-Block.

        Der Block bleibt in jedem Fall aktiv. Ein Schreibfehler wird bei
        ARCHON_AUDIT_STRICT=1 (Default) als harter Fehler weitergegeben —
        kein scheinbarer Block ohne Beweiskette.
        """
        from backend.llm_egress_guard import _record_blocked_proof

        try:
            return _record_blocked_proof(
                alog=self._get_audit_log(),
                agent_id=agent_id or "system",
                provider=provider or "egress-firewall",
                model=model or "egress-proof",
                target_endpoint=target_endpoint,
                action="llm_dispatch_blocked_compliance",
                error_code=error_code,
                reason=reason,
                data_category="compliance",
                extra={"gate": "eu_ai_act"},
            )
        except Exception as exc:
            logger.error("[Compliance] Block-Proof %s nicht schreibbar: %s", error_code, exc)
            if _audit_strict():
                raise RuntimeError("audit_write_failed") from exc
            return {"error": str(exc), "error_code": "AUDIT_PROOF_WRITE_FAILED"}

    # ------------------------------------------------------------------
    # Art. 4 EU AI Act — KI-Kompetenznachweis-Register
    # ------------------------------------------------------------------

    def _default_seed_entries(self) -> List[Dict[str, Any]]:
        today = datetime.date.today().isoformat()
        next_year = (datetime.date.today() + datetime.timedelta(days=365)).isoformat()
        raw = f"Administrator|System- & HITL-Governance Einweisung|{today}"
        cert_hash = hashlib.sha256(raw.encode("utf-8")).hexdigest()
        return [
            {
                "id": "lit-archon-001",
                "person_name": "Geschäftsführung / System-Administrator",
                "role": "Admin & HITL-Freigabeverantwortlicher",
                "training_module": "EU AI Act Art. 4 & Anhang III Aufsicht, Prompt-Injection-Abwehr & Zero-Egress-Betrieb",
                "scope_tiers": ["HIGH_RISK", "SPECIFIC_TRANSPARENCY", "MINIMAL_RISK"],
                "completed_at": today,
                "valid_until": next_year,
                "status": "ACTIVE",
                "certificate_sha256": cert_hash,
                "recorded_by": "system_bootstrap",
            }
        ]

    def list_literacy_entries(self) -> List[Dict[str, Any]]:
        with self._lock:
            if os.path.isfile(self.literacy_file):
                try:
                    with open(self.literacy_file, "r", encoding="utf-8") as fh:
                        data = json.load(fh)
                    if isinstance(data, list):
                        return data
                except Exception as exc:
                    print(f"[Compliance] KI-Kompetenzregister konnte nicht geladen werden ({self.literacy_file}), Seed-Entries werden verwendet: {exc}", file=sys.stderr)
            # KRITISCH: diese "Seed"-Eintraege fabrizieren einen
            # KI-Kompetenznachweis (Art. 4 EU AI Act) inklusive selbst
            # signiertem certificate_sha256. Das ist ein Schein-Nachweis.
            # Nur im expliziten Demo-Modus erlaubt, sonst leere Liste.
            try:
                from backend.demo_mode import is_demo_mode
                demo = bool(is_demo_mode())
            except Exception:
                demo = False
            if demo:
                seeded = self._default_seed_entries()
                self._save_literacy_entries(seeded)
                return seeded
            print(
                "[Compliance] Kein KI-Kompetenzregister vorhanden — "
                "es werden KEINE Nachweise erfunden (Art. 4).",
                file=sys.stderr,
            )
            return []

    def _save_literacy_entries(self, entries: List[Dict[str, Any]]) -> None:
        tmp = f"{self.literacy_file}.tmp.{os.getpid()}"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump(entries, fh, ensure_ascii=False, indent=2)
        os.replace(tmp, self.literacy_file)

    def add_literacy_entry(self, payload: Dict[str, Any], actor: str = "admin") -> Dict[str, Any]:
        person_name = str(payload.get("person_name") or "").strip()
        if not person_name:
            raise ValueError("Feld 'person_name' ist erforderlich.")
        role = str(payload.get("role") or "Operator").strip()
        training_module = str(
            payload.get("training_module")
            or "Art. 4 EU AI Act KI-Kompetenz & HITL-Freigabeprotokoll"
        ).strip()
        completed_at = str(payload.get("completed_at") or datetime.date.today().isoformat()).strip()
        valid_until = str(
            payload.get("valid_until")
            or (datetime.date.today() + datetime.timedelta(days=365)).isoformat()
        ).strip()
        scope_tiers = payload.get("scope_tiers") or ["HIGH_RISK", "SPECIFIC_TRANSPARENCY", "MINIMAL_RISK"]
        if isinstance(scope_tiers, str):
            scope_tiers = [s.strip() for s in scope_tiers.split(",") if s.strip()]

        entry_id = str(payload.get("id") or f"lit-{uuid.uuid4().hex[:8]}")
        cert_raw = f"{entry_id}|{person_name}|{role}|{training_module}|{completed_at}|{valid_until}"
        cert_hash = hashlib.sha256(cert_raw.encode("utf-8")).hexdigest()

        entry = {
            "id": entry_id,
            "person_name": person_name,
            "role": role,
            "training_module": training_module,
            "scope_tiers": scope_tiers,
            "completed_at": completed_at,
            "valid_until": valid_until,
            "status": "ACTIVE",
            "certificate_sha256": cert_hash,
            "recorded_by": actor,
        }

        with self._lock:
            entries = self.list_literacy_entries()
            replaced = False
            for idx, existing in enumerate(entries):
                if existing.get("id") == entry_id:
                    entries[idx] = entry
                    replaced = True
                    break
            if not replaced:
                entries.insert(0, entry)
            self._save_literacy_entries(entries)

        try:
            # B3/D05: die signierte Kette ist append-only und darf keine
            # Klartext-PII enthalten. Nur der pseudonyme SHA-256-Identifikator
            # wird protokolliert; der Name bleibt im fachlichen Register.
            self._get_audit_log().record_event(
                category="governance",
                action="ai_act_literacy_recorded",
                agent_id=actor,
                payload={
                    "entry_id": entry_id,
                    "person_name_sha256": hashlib.sha256(
                        person_name.encode("utf-8")
                    ).hexdigest(),
                    "role": role,
                    "certificate_sha256": cert_hash,
                },
            )
        except Exception as exc:
            # D05/MED: Audit-Schreibfehler nie verschlucken. Unter Strict darf
            # die Kompetenzänderung ohne signierten Nachweis nicht als
            # durchgeführt gelten (fail-closed).
            logger.error("[Compliance] Audit-Log AI-Act-Literacy-Add fehlgeschlagen: %s", exc)
            if _audit_strict():
                raise RuntimeError("audit_write_failed") from exc

        return entry

    def delete_literacy_entry(self, entry_id: str, actor: str = "admin") -> bool:
        with self._lock:
            entries = self.list_literacy_entries()
            filtered = [e for e in entries if e.get("id") != entry_id]
            if len(filtered) == len(entries):
                return False
            self._save_literacy_entries(filtered)

        try:
            self._get_audit_log().record_event(
                category="governance",
                action="ai_act_literacy_deleted",
                agent_id=actor,
                payload={"entry_id": entry_id},
            )
        except Exception as exc:
            logger.error("[Compliance] Audit-Log AI-Act-Literacy-Delete fehlgeschlagen: %s", exc)
            if _audit_strict():
                raise RuntimeError("audit_write_failed") from exc
        return True

    # ------------------------------------------------------------------
    # Pflicht-Guardrail-Prüfung (Anhang III / Art. 50)
    # ------------------------------------------------------------------

    # D15-H4: Bootstrap-/Seed-Erzeuger sind keine fachlich verantwortlichen
    # Aktoren. Ein "Nachweis" aus diesen Quellen ist ein Schein-Nachweis.
    _UNSIGNED_LITERACY_ACTORS = frozenset({
        "system_bootstrap",
        "fix_a8_roles_bootstrap",
        "bootstrap",
        "seed",
        "system",
    })

    @staticmethod
    def _is_valid_literacy_entry(entry: Dict[str, Any], today_iso: str) -> bool:
        """Art.-4-Nachweis NUR mit gueltigem, herkunftssigniertem SHA-256-Zertifikat.

        Der Hash wird von ``add_literacy_entry()`` aus den Entry-Feldern
        berechnet und dort zusammen mit dem verantwortlichen Actor im
        GoBD-Audit-Log verankert. Ein ``null``-Hash oder ein Bootstrap-Actor
        ist damit kein Nachweis und darf HIGH_RISK nie freischalten.
        """
        if entry.get("status") != "ACTIVE":
            return False
        valid_until = str(entry.get("valid_until") or "").strip()[:10]
        if valid_until and valid_until < today_iso:
            return False
        cert = str(entry.get("certificate_sha256") or "").strip().lower()
        if len(cert) != 64 or any(c not in "0123456789abcdef" for c in cert):
            return False
        actor = str(entry.get("recorded_by") or "").strip()
        if not actor or actor in ComplianceEngine._UNSIGNED_LITERACY_ACTORS:
            return False
        completed_at = str(entry.get("completed_at") or "").strip()[:10]
        if not completed_at:
            return False
        # Herkunfts-/Integritaetscheck: der Certificate-Hash muss exakt der
        # von add_literacy_entry() erzeugten Signatur ueber den Entry-Feldern
        # entsprechen. Ein beliebiger 64-Zeichen-String reicht nicht.
        raw = "|".join(
            str(entry.get(field) or "").strip()
            for field in ("id", "person_name", "role", "training_module", "completed_at", "valid_until")
        )
        expected = hashlib.sha256(raw.encode("utf-8")).hexdigest()
        return cert == expected

    def evaluate_guardrails(self) -> Dict[str, Any]:
        inv_mgr = self._get_inventory_mgr()
        inventory = inv_mgr.get_inventory()
        audit_status = self._safe_verify_audit_chain()
        literacy = self.list_literacy_entries()
        today_iso = datetime.date.today().isoformat()
        active_high_risk_operators = [
            e for e in literacy
            if self._is_valid_literacy_entry(e, today_iso) and "HIGH_RISK" in (e.get("scope_tiers") or [])
        ]

        violations: List[Dict[str, Any]] = []
        for item in inventory:
            aid = item.get("agent_id")
            tier = item.get("risk_tier")
            oversight = str(item.get("human_oversight_measure") or "")
            c_status = str(item.get("compliance_status") or "")

            if tier == "PROHIBITED" or c_status == "BLOCKED_PROHIBITED":
                violations.append({
                    "agent_id": aid,
                    "risk_tier": "PROHIBITED",
                    "reason": "Art. 5 EU AI Act: Verbotene KI-Praktik darf nicht betrieben werden.",
                })
                continue

            # D15-M1: Drift in der Prompt-SSOT ist fuer JEDEN Tier sichtbar —
            # previously wurde nur HIGH_RISK geprueft und Nicht-HIGH_RISK
            # pauschal als "verifiziert" markiert.
            pinned = str(item.get("soul_sha256") or "").strip()
            if pinned:
                from backend.eu_ai_act_inventory import compute_live_soul_sha256
                live = compute_live_soul_sha256(str(aid or ""))
                if live and live != pinned:
                    violations.append({
                        "agent_id": aid,
                        "risk_tier": tier,
                        "reason": "SOUL-SHA256-Mismatch: Prompt-SSOT weicht vom Inventar-Pin ab (D15-M1).",
                    })

            if tier == "HIGH_RISK":
                if "HITL" not in oversight and "4-Augen" not in oversight:
                    violations.append({
                        "agent_id": aid,
                        "risk_tier": tier,
                        "reason": "Anhang-III-Hochrisiko ohne dokumentiertes 4-Augen-HITL-Gate.",
                    })
                if c_status == "NON_COMPLIANT":
                    violations.append({
                        "agent_id": aid,
                        "risk_tier": tier,
                        "reason": "Agent ist als NON_COMPLIANT eingestuft.",
                    })
                if not item.get("soul_sha256"):
                    violations.append({
                        "agent_id": aid,
                        "risk_tier": tier,
                        "reason": "Kein gepinnter SOUL-SHA-256-Systemprompt-Hash vorhanden.",
                    })

        if not active_high_risk_operators:
            violations.append({
                "agent_id": "SYSTEM",
                "risk_tier": "HIGH_RISK",
                "reason": "Kein aktiver Bediener mit Art.-4-Kompetenznachweis für HIGH_RISK hinterlegt.",
            })

        if not audit_status.get("valid", False):
            violations.append({
                "agent_id": "AUDIT_LOG",
                "risk_tier": "CRITICAL",
                "reason": "GoBD SHA-256 Audit-Hashkette meldet Integritätsfehler.",
            })

        return {
            "all_guardrails_passed": len(violations) == 0,
            "checked_agents": len(inventory),
            "high_risk_operators_count": len(active_high_risk_operators),
            "audit_chain_valid": bool(audit_status.get("valid", False)),
            "violations": violations,
        }

    @staticmethod
    def _canonical_soul_sha256(agent_id: str) -> Optional[str]:
        """Live-Hash der EINEN Prompt-SSOT (D15-H2).

        Frueher wurde ausschliesslich ``souls/<id>/SOUL.md`` gehasht, waehrend
        der Dispatch den abweichenden Prompt aus ``agent_profiles.json``
        ausfuehrte. Jetzt kommt der Live-Hash aus exakt derselben Quelle wie
        der Inventar-Pin (``compute_live_soul_sha256``). Der uebergebene
        ``system_prompt`` bleibt bewusst unberuecksichtigt: er ist eine
        Kopie und koennte die Pruefung umgehen. Fehlt die SSOT-Quelle, wird
        ``None`` geliefert (fail-closed).
        """
        from backend.eu_ai_act_inventory import compute_live_soul_sha256

        return compute_live_soul_sha256(agent_id, profiles_file=PROFILES_FILE)

    def _record_soul_drift_audit(
        self, agent_id: str, risk_tier: str, pinned_hash: str, live_hash: str
    ) -> None:
        """D15-M1: SOUL-Drift ist auditierbar — auch ausserhalb von HIGH_RISK."""
        try:
            self._get_audit_log().record_event(
                category="compliance",
                action="soul_sha256_drift_detected",
                agent_id=agent_id,
                payload={
                    "risk_tier": risk_tier,
                    "pinned_sha256": pinned_hash,
                    "live_sha256": live_hash,
                    "reclassification_required": True,
                    "hash_source": "agent_profiles.json.prompt",
                },
            )
        except Exception as exc:
            # Die Aktivierung bleibt trotzdem fail-closed blockiert; ein
            # fehlgeschlagener Audit-Schreibversuch darf nicht verschluckt
            # werden.
            logger.error("[Compliance] SOUL-Drift-Audit fehlgeschlagen: %s", exc)

    def check_activation_allowed(self, agent_id: str, system_prompt: str = "") -> Dict[str, Any]:
        """Prüft vor Aktivierung/Dispatch eines Spezialisten, ob alle EU-AI-Act-Pflicht-Guardrails erfüllt sind.

        ``system_prompt`` bleibt nur aus Kompatibilitätsgründen im Signaturen-
        Vertrag und wird bewusst NICHT gehasht (siehe ``_canonical_soul_sha256``).
        """
        inv = self._get_inventory_mgr().get_inventory()
        # Historische Handles (z. B. 'hermes-orchestrator') auf echte
        # Kader-IDs übersetzen — sonst würden legitime Spezialisten als
        # "unbekannt" fail-closed blockiert (Audit 23.11.2026).
        known_ids = {str(x.get("agent_id") or "") for x in inv}
        # D15/MED: zuerst die kanonische Alias-SSOT (org_hierarchy.json, auch
        # von Delegation und Konsens genutzt). Erst danach der Legacy-Resolver,
        # damit 'robert'/'lisa' im Compliance-Pfad nicht default-deny liefert.
        from backend.role_budget_engine import canonical_agent_id
        try:
            lookup_id = canonical_agent_id(agent_id, known_ids)
        except Exception as exc:
            logger.warning("[Compliance] Kanonischer Alias nicht verfuegbar: %s", exc)
            try:
                from backend.agent_aliases import resolve_agent_id
                lookup_id = resolve_agent_id(agent_id, known_ids)
            except Exception:
                lookup_id = agent_id
        if lookup_id not in known_ids and agent_id in known_ids:
            lookup_id = agent_id
        item = next((x for x in inv if x.get("agent_id") == lookup_id), None)
        if not item:
            # KRITISCH (Audit 23.11.2026): neu gespawnte/ephemere Agenten
            # duerfen nicht einfach alle EU-AI-Act-Guardrails umgehen.
            # Default-Deny, bis der Agent inventarisiert und klassifiziert ist.
            return {
                "allowed": False,
                "agent_id": agent_id,
                "risk_tier": "UNCLASSIFIED",
                "disclosure_required": True,
                "reason": "agent_not_in_ai_act_inventory",
            }

        if item.get("risk_tier") == "PROHIBITED" or item.get("compliance_status") == "BLOCKED_PROHIBITED":
            return {
                "allowed": False,
                "agent_id": agent_id,
                "risk_tier": "PROHIBITED",
                "reason": "Aktivierung gesperrt: Verbotene KI-Praktik nach Art. 5 EU AI Act.",
            }
        if item.get("compliance_status") == "NON_COMPLIANT":
            return {
                "allowed": False,
                "agent_id": agent_id,
                "risk_tier": item.get("risk_tier"),
                "reason": "Aktivierung gesperrt: Agent ist im EU-AI-Act-Register als NON_COMPLIANT markiert.",
            }

        # D15-M1: Hash-Verifikation fuer ALLE Tiers. Ein uebergebener Prompt
        # darf die Pruefung weder ausloesen noch umgehen — autoritativ ist
        # ausschliesslich die Prompt-SSOT (agent_profiles.json).
        pinned_hash = str(item.get("soul_sha256") or "").strip()
        live_hash = self._canonical_soul_sha256(lookup_id) or ""
        if not pinned_hash or not live_hash:
            return {
                "allowed": False,
                "agent_id": agent_id,
                "risk_tier": item.get("risk_tier"),
                "error_code": "SOUL_SHA256_NOT_VERIFIABLE",
                "reason": (
                    "Aktivierung gesperrt: SOUL-Hash der Prompt-SSOT "
                    f"(agent_profiles.json[{lookup_id}]) oder Inventar-Pin "
                    "nicht verifizierbar (fehlt, nicht lesbar oder leer)."
                ),
            }
        if live_hash != pinned_hash:
            self._record_soul_drift_audit(
                lookup_id, str(item.get("risk_tier") or ""), pinned_hash, live_hash
            )
            return {
                "allowed": False,
                "agent_id": agent_id,
                "risk_tier": item.get("risk_tier"),
                "error_code": "SOUL_SHA256_MISMATCH",
                "guardrails_verified": False,
                "reclassification_required": True,
                "reason": (
                    f"Aktivierung gesperrt: SOUL-Hash weicht vom gepinnten "
                    f"SOUL-SHA-256 ({pinned_hash[:12]}) ab (Drift in der Prompt-SSOT)."
                ),
            }

        if item.get("risk_tier") == "HIGH_RISK":
            oversight = str(item.get("human_oversight_measure") or "")
            if "HITL" not in oversight and "4-Augen" not in oversight:
                return {
                    "allowed": False,
                    "agent_id": agent_id,
                    "risk_tier": "HIGH_RISK",
                    "reason": "Aktivierung gesperrt: Anhang-III-Hochrisiko erfordert MANDATORY_HITL.",
                }
            literacy = self.list_literacy_entries()
            today_iso = datetime.date.today().isoformat()
            has_operator = any(
                self._is_valid_literacy_entry(e, today_iso) and "HIGH_RISK" in (e.get("scope_tiers") or [])
                for e in literacy
            )
            if not has_operator:
                return {
                    "allowed": False,
                    "agent_id": agent_id,
                    "risk_tier": "HIGH_RISK",
                    "reason": "Aktivierung gesperrt: Kein aktiver Bediener mit Art.-4-Kompetenznachweis für HIGH_RISK registriert.",
                }
        risk_tier = str(item.get("risk_tier") or "")
        return {
            "allowed": True,
            "agent_id": agent_id,
            "risk_tier": risk_tier,
            "soul_sha256": pinned_hash,
            "guardrails_verified": bool(item.get("guardrails_verified", True)),
            "disclosure_required": risk_tier in ("HIGH_RISK", "LIMITED_RISK", "SPECIFIC_TRANSPARENCY"),
        }

    # ------------------------------------------------------------------
    # Vollständiger Laufzeit-Snapshot für GoBD & EU AI Act Verfahrensdoku
    # ------------------------------------------------------------------

    def _safe_verify_audit_chain(self) -> Dict[str, Any]:
        try:
            audit_obj = self._get_audit_log()
            res = dict(audit_obj.verify_integrity())
            recent = audit_obj.list_events(limit=5).get("entries", []) if hasattr(audit_obj, "list_events") else []
            head_hash = res.get("latest_hash") or (recent[0].get("current_hash", "0" * 64) if recent else ("0" * 64))
            res["checked_blocks"] = res.get("total_records", 0)
            res["head_hash"] = head_hash
            res["recent_events"] = recent[:5]
            # D05/MED: reason/corrupted_id unverändert durchreichen und für
            # das PDF/den Prüfer als `error` sichtbar machen (kein Platzhalter).
            if res.get("valid") is False:
                res["reason"] = str(res.get("reason") or "Integritätsprüfung fehlgeschlagen")
                res["error"] = res["reason"]
                if res.get("corrupted_id") not in (None, ""):
                    res["error"] = f"{res['reason']} [Block/Anker: {res['corrupted_id']}]"
            return res
        except Exception as exc:
            return {"valid": False, "checked_blocks": 0, "total_records": 0, "head_hash": "ERROR", "error": str(exc), "recent_events": []}

    def _read_system_version(self) -> str:
        vfile = os.path.join(WORKSPACE_DIR, "VERSION")
        if os.path.isfile(vfile):
            try:
                with open(vfile, "r", encoding="utf-8") as fh:
                    text = fh.read().strip()
                if text:
                    return text
            except Exception as exc:
                print(f"[Compliance] VERSION-Datei nicht lesbar: {exc}", file=sys.stderr)
        try:
            with open(os.path.join(WORKSPACE_DIR, "config", "version.json"), "r", encoding="utf-8") as fh:
                return str(json.load(fh).get("version") or "unbekannt")
        except (OSError, ValueError, AttributeError) as exc:
            print(f"[Compliance] config/version.json nicht lesbar: {exc}", file=sys.stderr)
        return "unbekannt"

    def collect_verfahrensdokumentation_snapshot(self, company_id: Optional[str] = None) -> Dict[str, Any]:
        tenant_mgr = self._get_tenant_mgr()
        corp_mgr = tenant_mgr._get_corporate_manager()
        company = corp_mgr.get_company(company_id) if company_id else tenant_mgr.get_active_company()
        if not company:
            company = tenant_mgr.get_active_company()

        tid = tenant_mgr.get_active_tenant_id() if not company_id else str(company.get("id") or company_id)
        isolation = tenant_mgr.get_isolation_status(tid)
        number_ranges = tenant_mgr.get_number_ranges(tid)

        try:
            from backend.llm_egress_guard import inspect_worker_network_isolation
            from backend.privacy_router import get_privacy_config
            privacy_cfg = get_privacy_config()
            worker_net = inspect_worker_network_isolation(
                privacy_cfg.get("worker_isolation_network", "archon-worker-zero-egress_net")
            )
            # Keine API-Keys im Snapshot exponieren
            privacy_summary = {
                "zero_egress_strict": bool(privacy_cfg.get("zero_egress_strict", False)),
                "sensitive_local_routing": bool(privacy_cfg.get("sensitive_local_routing", True)),
                "hard_block_on_local_offline": bool(privacy_cfg.get("hard_block_on_local_offline", True)),
                "block_crm_erp_prefetch_on_cloud": bool(privacy_cfg.get("block_crm_erp_prefetch_on_cloud", True)),
                "local_llm_url": privacy_cfg.get("local_llm_url", ""),
                "local_llm_model": privacy_cfg.get("local_llm_model", ""),
                "fallback_to_eu": bool(privacy_cfg.get("fallback_to_eu", False)),
                "eu_mistral_configured": bool(privacy_cfg.get("mistral_api_key")),
                "sensitive_categories": privacy_cfg.get("sensitive_categories", []),
                "worker_network_name": worker_net.get("network_name", "archon-worker-zero-egress_net"),
                "worker_network_internal": bool(worker_net.get("internal_no_internet_route", False)),
            }
        except Exception:
            privacy_summary = {
                "zero_egress_strict": False,
                "sensitive_local_routing": True,
                "hard_block_on_local_offline": True,
                "block_crm_erp_prefetch_on_cloud": True,
                "local_llm_url": "http://127.0.0.1:11434/v1",
                "local_llm_model": "llama3.2",
                "fallback_to_eu": False,
                "eu_mistral_configured": False,
                "sensitive_categories": ["finance", "receipts", "contracts", "crm", "gdpr", "hr"],
                "worker_network_name": "archon-worker-zero-egress_net",
                "worker_network_internal": False,
            }

        inv_mgr = self._get_inventory_mgr()
        inventory = inv_mgr.get_inventory()
        ai_stats = inv_mgr.get_stats()
        literacy = self.list_literacy_entries()
        guardrails = self.evaluate_guardrails()
        audit_chain = self._safe_verify_audit_chain()

        now_iso = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        doc_seed = json.dumps(
            {
                "ts": now_iso,
                "tenant_id": tid,
                "version": self._read_system_version(),
                "audit_head": audit_chain.get("head_hash"),
                "agents": len(inventory),
            },
            sort_keys=True,
        )
        document_id = f"VD-{tid.upper()[:8]}-{datetime.datetime.now().strftime('%Y%m%d-%H%M%S')}"
        snapshot_hash = hashlib.sha256(doc_seed.encode("utf-8")).hexdigest()

        return {
            "document_id": document_id,
            "generated_at": now_iso,
            "system_version": self._read_system_version(),
            "snapshot_sha256": snapshot_hash,
            "company": company,
            "tenant_id": tid,
            "db_isolation": isolation,
            "number_ranges": number_ranges,
            "privacy_routing": privacy_summary,
            "audit_chain": audit_chain,
            "ai_act_stats": ai_stats,
            "ai_act_inventory": inventory,
            "literacy_register": literacy,
            "guardrails": guardrails,
        }


compliance_engine = ComplianceEngine()
