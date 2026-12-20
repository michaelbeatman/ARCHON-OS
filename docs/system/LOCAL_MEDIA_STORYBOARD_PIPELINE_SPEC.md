# Archon OS — Lokale Media-Pipeline & Storyboard-HITL-Gate (Block 3B Spec)

**Status:** Architektur-Spezifikation · **Datum:** 20.12.2026  
**Bezug:** `backend/content_machine.py`, `backend/workflow_nodes/media_nodes.py`, `archon/routers/kanban.py`, `.agents/skills/kinocut/`

---

## 1. Zielbild

Archon OS produziert Audio-, Chart- und Video-Assets **lokal und Zero-Egress-fähig**, ohne dass ein einzelner Render-Lauf ohne menschliche Sichtprüfung Ressourcen verbrennt oder unlizenzierte Stimmen/Inhalte veröffentlicht.

**Standard-Ablauf (Blotato-Storyboard-Muster + Kanban-HITL):**

```
Briefing / Transkript (Cicada / Obsidian)
        │
        ▼
[1. Script & Storyboard Node]  ──►  storyboard.json (Szene für Szene: Text, Visual, Audio, Dauer)
        │
        ▼
[2. Lizenz- & Policy-Gate]     ──►  Prüft kommerzielle Modell-Lizenz (blockt z. B. Non-Commercial Voice-Defaults)
        │
        ▼
[3. Kanban-HITL-Freigabe]      ──►  Mensch prüft/ändert Szenen vor dem Render (POST /api/operations/kanban/tasks/{id}/hitl)
        │
        ▼
[4. Lokale Render-Adapter]     ──►  HyperFrames / Animation Skills / Manim / OmniVoice / ACE-Step / ComfyUI / Kinocut
        │
        ▼
[5. Deliverable & Audit-Chain] ──►  01_PROJEKTE/<id>/03_Endprodukte/ + Provenance-Hash (EU AI Act Art. 50)
```

---

## 2. Storyboard-Vertrag (`storyboard.json`)

Jeder Media-Workflow erzeugt vor dem ersten Render-Call ein strukturiertes Artefakt:

```json
{
  "storyboard_id": "sb-2026-12-20-001",
  "project_id": "archon-launch",
  "commercial_use": true,
  "hitl_status": "pending_review",
  "scenes": [
    {
      "index": 1,
      "duration_sec": 6,
      "narration": "Warum 1 von 3 KI-Projekten an fehlender Nachvollziehbarkeit scheitert.",
      "visual_adapter": "claude_animation_skills",
      "visual_prompt": "Animiertes Balkendiagramm: 33% Scheiterquote, sauberer Archon-Stil",
      "audio_adapter": "omnivoice",
      "voice_model": "commercial-de-male-01",
      "music_adapter": "ace_step_1_5"
    }
  ]
}
```

- **Harte Sperre:** `execute_media_render()` darf **nur** laufen, wenn `hitl_status == "approved"` und eine gültige Kanban-HITL-Freigabe vorliegt.

---

## 3. Lizenz-Gate (Commercial Safety)

Inspiriert durch die VoiceStudio-Lizenzfalle (`20.12. #30` — AGPL-3.0, Default-Modell ist `non-commercial`):

- Jedes lokale Media-Modell trägt ein Metadatum `license_tier: "commercial" | "non_commercial" | "agpl_service"`.
- Ist `commercial_use == true` (Standard bei Kunden- und Marketing-Projekten), blockiert das Policy-Gate jedes `non_commercial`-Modell **vor** dem Render und schlägt automatisch eine freigegebene Alternative vor.

---

## 4. Lokale Render-Adapter (2 Ausbaustufen)

| Stufe | Baustein | Aufgabe | Einsatz in Archon |
| ----- | -------- | ------- | ----------------- |
| **Phase 1 (sofort hoher Hebel)** | **HyperFrames** (`heygen-com/hyperframes`) | HTML/CSS-Templates → gerendertes Video | Produkt-Demos, UI-Walkthroughs, Boardroom-Recaps |
| **Phase 1** | **Claude Animation Skills** + **Manim** | Zahlen/KPIs → animierte Charts & Erklärgrafiken | KPI-Berichte (M100), Social-Clips |
| **Phase 1** | **OmniVoice** (`k2-fsa/OmniVoice`) | Lokales Voice-Cloning & TTS (ersetzt ElevenLabs/Edge-TTS) | Zero-Egress-Voiceover ohne Cloud-Abfluss |
| **Phase 1** | **Kinocut MCP** (bereits in `.mcp.json`) | Lokaler FFmpeg-Schnitt, Untertitel, Repurposing | Direkt in `media_nodes.py` einbinden |
| **Phase 2 (optional, GPU)** | **ACE-Step 1.5** (MIT) | Lokale Musik-/Jingle-Generierung ohne Abo | Hintergrundmusik für Reels/Videos |
| **Phase 2 (optional, GPU)** | **ComfyUI** + **Duix-Avatar** | Lokale Bild-Pipelines & Talking-Head-Avatare | Ersetzt Midjourney / HeyGen lokal im Docker-Profil `media-gpu` |

---

## 5. Docker-Compose-Einbindung (Optionales Profil `media-local`)

Alle Media-Container laufen unter `profiles: ["media-local"]` im internen Netz `archon-worker-zero-egress_net` (`internal: true`), damit kein Media-Worker ungefragt Daten nach außen senden kann.
