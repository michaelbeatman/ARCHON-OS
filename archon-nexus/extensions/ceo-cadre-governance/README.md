# CEO Cadre & Model Governance (HITL)

ARCX v1.1 Governance-Extension für den CEO-Agenten (**Jenson**, `executive_decision_architect`).

## Sicherheitsmodell (Zero-Trust / HITL)

- **Stufe 1 schaltet Profile direkt:** Profile auf Stufe 1 im Organigramm aktivieren und deaktivieren andere Profile ohne Freigabe. Jede Änderung wird im Chat quittiert und im Audit-Log festgehalten. Stufe-1-Profile und Profile mit laufendem Auftrag lassen sich nicht deaktivieren.
- **Modelle nur mit Freigabe:** Kein Agent darf eigenmächtig LLM-Modelle umstellen. Unterhalb von Stufe 1 gilt das auch für den Status.
- **Vorschlags-Protokoll:** Jenson gibt im Chat oder Missions-Modus einen `cadre_proposal`-JSON-Block aus (oder ruft dieses ARCX-Tool auf).
- **1-Klick-Freigabe:** Archon OS legt automatisch eine Entscheidung vom Typ `cadre_model_change` mit Vorher/Nachher-Übersicht unter **Autonomie & Freigaben** an.
- **Atomare Ausführung & GoBD-Audit:** Erst nach menschlicher Freigabe werden `profile.yaml` und der Profil-Cache aktualisiert und ein SHA-256-verketteter Audit-Eintrag geschrieben.

## Standard-Modell-Richtlinie

- **Standard:** `openrouter` / `mistralai/mistral-5-flash`
- **Parallele Workloads:** `z-ai/glm-5.3-flash` und `deepseek/deepseek-v4.1-flash`
