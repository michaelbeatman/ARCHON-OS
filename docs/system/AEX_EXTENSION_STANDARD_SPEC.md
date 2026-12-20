# Archon Extension Standard (AEX v1) — Technische Spezifikation

**Status:** Design verabschiedet (M123-Grundlage) · **Datum:** 20.12.2026  
**Bezug:** `backend/workflow_node_plugins.py`, `backend/plugin_manager.py`, `backend/tool_lockfile.py`, `backend/module_registry.py`

---

## 1. Architektur-Entscheidungen (verbindlich)

1. **Einheitliches Manifest (`aex.json`):** Jede Archon-Extension (AEX) wird über genau eine deklarative `aex.json` beschrieben und kann über `expose_as` sowohl als **Workflow-Baustein (DAG-Node)** als auch als **Agent-Tool** bereitgestellt werden.
2. **Zwei Vertrauensstufen (Trust Tiers) ohne User-`docker build`:**
   - **`sandboxed` (Default):** Läuft im vorgebauten, generischen Runner-Image `archon-aex-sandbox` (enthält Python/`uv`, Node, `git`, `ffmpeg`) mit `non-root`, RAM-/CPU-Limit und `archon-worker-zero-egress_net` (`internal: true`, sofern keine explizite Egress-Allowlist freigegeben wurde).
   - **`host_verified`:** Nur nach expliziter Admin-/Passkey-Freigabe und SHA-256-Pin in `archon-tools.lock` für lokale Host-Binaries/MCPs (z. B. `ffmpeg`, `uvx kinocut`, `opencode`).
3. **Zweistufiger GitHub-Import („Inspect → Approve“):**
   - **Stufe 1 (`Inspect`, rein lesend, 0 Code-Ausführung):** Ein Inspector liest `README`, Paketdateien und Lizenz (`MIT`, `Apache-2.0`, `AGPL`, `Non-Commercial`), erkennt den Einstiegspunkt, generiert einen `aex.json`-Entwurf und zeigt eine Risiko-Ampel.
   - **Stufe 2 (`Approve`, HITL):** Erst nach menschlicher Freigabe wird der exakte Git-Commit-Hash in `archon-tools.lock` gepinnt und die AEX im `sandboxed`-Tier aktiviert.
4. **Vier Adapter-Typen:**
   - `cli` — Kommandozeilen-Tools & externe Agenten (`ffmpeg`, `opencode`, `codex`, Skripte) mit Parameter-Template, Wall-Clock-Timeout und Exit-Code-Check. Externe KI-CLI-Agenten werden über `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` auf Archons lokalen **OmniRoute-Proxy** gebogen (Zero-Egress, BudgetBank & Audit-Chain bleiben aktiv).
   - `mcp` — Model-Context-Protocol-Server (`kinocut`, `rem`, `blender-mcp`).
   - `http` — lokale oder freigegebene Webhooks/REST-Services (`n8n`, `OmniVoice`, `ComfyUI`).
   - `python_module` — interne Archon-Erweiterungsmodule (angebunden über `backend/module_registry.py`).
5. **Typisierte JSON-Ports & Projekt-Artefakt-Bus:**
   - Jede AEX deklariert `inputs` und `outputs` mit Typen (`text`, `json`, `file_path`, `media_audio`, `media_video`, `directory`).
   - Große Dateien (Video, Audio, PDFs, Repositories) laufen **nicht** durch den LLM-Kontext, sondern über gemeinsame Projekt-Pfade (`01_PROJEKTE/<id>/02_Arbeitsdaten/<run_id>/`).
6. **Offene Host-Engine (MIT):** Manifest-Standard, AEX-Loader, Sandbox-Runner und GitHub-Inspector sind Bestandteil des offenen Archon-Kerns.

---

## 2. Beispiel-Manifest (`aex.json`)

```json
{
  "aex_version": "1.0",
  "id": "ffmpeg-transcode",
  "name": "FFmpeg Media Transcoder",
  "version": "1.0.0",
  "license": "MIT",
  "trust_tier": "sandboxed",
  "expose_as": ["workflow_node", "agent_tool"],
  "adapter": {
    "type": "cli",
    "command": ["ffmpeg", "-y", "-i", "{{inputs.source_video}}", "-vf", "scale=1080:-2", "{{outputs.rendered_video}}"],
    "timeout_sec": 300,
    "network": "none",
    "omniroute_proxy": false
  },
  "inputs": {
    "source_video": { "type": "media_video", "required": true }
  },
  "outputs": {
    "rendered_video": { "type": "media_video", "filename": "output_1080p.mp4" }
  },
  "source": {
    "repo_url": "",
    "commit_sha": ""
  }
}
```

---

## 3. Geplante Umsetzungs-Schritte

1. **AEX-Schema & Loader (`backend/aex_loader.py`):** Validierung von `aex.json`, Discovery unter `plugins/aex/*/aex.json`, automatische Brücke in `workflow_node_plugins.py` (Workflow-Palette) und `tool_runtime.py` (Agent-Tool-Registry).
2. **GitHub-Inspector („Inspect → Approve“):** Read-only-Repo-Analyse (`POST /api/aex/inspect-github`), Lizenz-/Risiko-Check, generierter `aex.json`-Vorschlag + HITL-Freigabe (`POST /api/aex/approve`) mit automatischem Eintrag in `archon-tools.lock`.
3. **Generisches Sandbox-Runner-Profil (`archon-aex-sandbox`):** Ein vorgebautes Docker-Profil für alle `sandboxed`-AEX-Bausteine ohne User-`docker build`, plus Artefakt-Bus-Mount auf `/work`.
