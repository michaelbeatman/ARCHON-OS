# ADR-006: Hardware-gebundener Agent Authenticator (FIDO2 / WebAuthn & Dynamic Linking)

- **Status:** Akzeptiert (M66 Phase 1 umgesetzt; Phase 2 auf Roadmap)
- **Datum:** 2026-12-07
- **Komponenten:** `backend/agent_authenticator.py`, `archon/routers/auth.py`, `ui/src/views/settings/AgentAuthenticatorPanel.tsx`, `backend/audit_log.py`

## Kontext

Autonome Agenten führen Aktionen mit realen Seiteneffekten aus (Zahlungen, destruktive Befehle, Paket-Installs, Workflow-Starts, Policy-Änderungen). Ein einmaliger Session-Login reicht für Hochrisiko-Aktionen nicht aus, weil ein kompromittierter Agenten- oder Browser-Kontext bestehende Sessions missbrauchen könnte.

Gleichzeitig darf Hardware-Sicherheit für Desktop- und Self-Hosting-Nutzer (Windows, macOS, Linux) keine proprietären Treiber erfordern.

## Entscheidung

Archon OS nutzt den offenen **FIDO2 / WebAuthn (CTAP2)**-Standard als herstellerunabhängige Hardware-Schnittstelle (kompatibel mit **YubiKey 5, Nitrokey 3, SoloKeys, Token2, Feitian** über USB-A, USB-C oder NFC sowie Windows Hello / Touch ID / Android Passkeys):

1. **4 Nutzer-wählbare Schutzstufen (`profile`) in den Einstellungen:**
   - `off`: Keine aktionsgebundenen Hardware-Prompts; FIDO2 nur optional beim Login.
   - `guard` *(Standard & Empfohlen)*: Hardware-Bestätigung für Hochrisiko-Aktionen (`payments`, `destructive_actions`, `tool_install`, `budget_overrun`, `egress_override`).
   - `strict`: Alle Guard-Aktionen plus `project_start`, `workflow_start`, `mcp_tool_add`, `policy_change`, `role_change`.
   - `paranoid`: Jede schreibende/mutierende Tool-Ausführung (`is_mutation=True`) erfordert eine eigene Hardware-Signatur.
2. **Hardware-Key-Only Modus (`hardware_key_only: true`):**
   - Erzwingt im WebAuthn-Challenge `authenticatorAttachment: "cross-platform"`.
   - Externe USB- oder NFC-Keys (YubiKey / Nitrokey) werden akzeptiert; interne Plattform-Passkeys (`platform`) werden im Backend fail-closed mit `HARDWARE_KEY_REQUIRED` abgelehnt.
3. **Dynamic Linking (Action-Bound Challenge):**
   - Jede Challenge bindet kryptografisch den kanonischen SHA-256-Hash (`action_hash`) über `(agent_id, on_behalf_of, action_category, tool_name, target, payload_hash, origin, nonce)`.
   - Ein einmal signierter Challenge-Token kann weder wiederverwendet (`CHALLENGE_ALREADY_USED`) noch auf eine andere Aktion umgebogen (`ACTION_HASH_MISMATCH`), nach Ablauf genutzt (`CHALLENGE_EXPIRED`) oder von einer fremden Origin (`ORIGIN_MISMATCH`) eingereicht werden.
   - Jede bestätigte oder abgelehnte Aktion schreibt einen `agent_authenticator_verified`- bzw. `agent_authenticator_rejected`-Eintrag in die HMAC-SHA256-Audit-Chain (`backend/audit_log.py`).

## Konsequenzen & Phase 2 (Roadmap)

- **Sofortiger Nutzen (Phase 1):** Einstieg direkt im Browser auf Linux, Windows und macOS ohne Spezial-Treiber. Nutzer entscheiden in den Einstellungen selbst, wie tief die Hardware-Kontrolle greift.
- **Phase 2 (Geplant auf `docs/system/ROADMAP_2026.md`):**
  - **OpenBao Transit KMS** für automatische, hardware-gestützte Hintergrund-Signaturen zwischen menschlichen Step-Up-Freigaben (Verbund mit `M122`).
  - **Secret-freie Worker-Container:** Agenten-Worker halten keine langfristigen API- oder Signing-Keys mehr im Speicher, sondern signieren über kurzlebige Warrants (`M118`) und Transit-KMS.

## Verifikation

```bash
pytest -q tests/test_m66_agent_authenticator.py
```
