# Archon OS — Boardroom-Upgrade & Distribution-/GEO-Loops (Block 2 Spec & Doku)

**Status:** Implementiert (Boardroom-Guardrails 2A) + Workflow-Spec (Distribution 2B) · **Datum:** 20.12.2026  
**Betroffene Module:** `archon/core/dispatch_boardroom_guards.py`, `distribution-intern/artefakte/pr/pitch_bank_haro_sos.md`

---

## 1. Boardroom-Upgrade: Skeptiker-Vetorecht & Kunden-Panel

### 1.1 Institutionalisierter Skeptiker / Inspector (`evaluate_skeptic_veto`)
Inspiriert durch das Trading-Desk-Skeptiker-Muster (`12.12. #61`), den Inspector-Agenten (`12.12. #46`) und REM-Evidenzpflicht (`12.12. #90`):
- Implementiert in `archon/core/dispatch_boardroom_guards.py`: `evaluate_skeptic_veto(inspector_text, sources, require_evidence=True)`.
- Löst ein formales `vetoed: true` + `requires_hitl: true` aus, sobald:
  1. der Inspector ein explizites Veto-Signal (`VETO:`, `[VETO]`, `BLOCK:`, `UNBELEGTE BEHAUPTUNG`) setzt, **oder**
  2. `require_evidence=True` aktiv ist und keine verifizierbaren Quellen/Belege mitgeliefert wurden.

### 1.2 Neues Framework `customer_panel_audit` (`build_customer_panel_prompt_pack`)
Inspiriert durch das Founder-Skill-Kundenpanel (`20.12. #33`):
- Testet Produkt-, Pricing- und Feature-Entscheidungen nicht nur aus interner Experten-Sicht, sondern gegen **4 reale Zielkunden-Segmente** (*KMU-Geschäftsführer*, *Budget-Controller*, *Datenschutzbeauftragter*, *Operativer Team-Lead*) plus eine Liste echter **Wettbewerber-Beschwerden (`competitor_pains`)**.
- Erzwingt 5 strukturierte Outputs: `top_objections_by_segment`, `willingness_to_pay_signal`, `competitor_pain_fit`, `skeptic_evidence_check`, `go_no_go_verdict`.

---

## 2. Vier wiederkehrende Distribution- & GEO-Loops (mit HITL & § 7 UWG-Schutz)

Alle 4 Loops arbeiten strikt nach dem Prinzip **„Entwurf + Beleglink in Audit-Chain → Kanban-HITL-Freigabe“** (kein ungeprüfter Autopilot-Versand).

| # | Loop | Datenquelle | Ablauf im Growth-/PR-Agent | Rechts-/Governance-Gate |
| - | ---- | ----------- | -------------------------- | ----------------------- |
| 1 | **HARO / Source of Sources PR-Triage** *(20.12. #7)* | Eingehende Journalisten-Mails | Scannt tägliche Anfragen, matcht gegen `distribution-intern/artefakte/pr/pitch_bank_haro_sos.md`, erstellt Antwort-Entwurf | Kanban-HITL vor Versand |
| 2 | **GSC Seite-2-Hebel (Pos. 11–20)** *(20.12. #12)* + Kaufabsichts-Regex *(12.12. #54)* | Google Search Console | Filtert Keywords auf Position 11–20 mit hohen Impressionen + High-Intent-Regex (`vs\|alternative\|better than`), vergleicht eigene Seite gegen Top-3-Konkurrenten | Content-Update als PR/Draft mit HITL |
| 3 | **Google Forums Tab (GEO)** *(20.12. #24)* | Google-Suche → Tab „Foren“ | Prüft 10–20 Ziel-Prompts, findet relevante Threads mit Wettbewerber-Nennung, erstellt sachliche, nicht-werbliche Antwort-Entwürfe | Kanban-HITL (authentische Teilnahme, kein Spam) |
| 4 | **ChatGPT-Netzwerk-JSON-Audit + REM** *(15.12. #15, 12.12. #90)* | Exportiertes `/c/`-Response-JSON & Wettbewerber-URLs | Extrahiert Fan-out-Queries, zitierte vs. verworfene Quellen und priorisierte Maßnahmenliste — **jede Aussage mit Beleg-URL** | Audit-Chain-Logging (Evidenzpflicht) |

**Rechtliche Abgrenzung (Sellbird-Muster, `20.12. #32`):**
- Signal-Recherche (z. B. Website-Checks auf fehlende Features) ist als Research-Input zulässig; **unaufgeforderte Cold-E-Mails ohne Einwilligung sind in DE/EU nach § 7 UWG gesperrt** und dürfen niemals auf Autopilot gestellt werden.
