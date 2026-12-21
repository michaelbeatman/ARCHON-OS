# Archon OS Praxis-Showcase: Vom CEO-Briefing zum fertigen 9:16-Short (Semi-Automatisiert)

> **Typ:** End-to-End Referenz-Usecase (Weg A — reine Ziel-Delegation über den CEO)  
> **Komponenten:** Master Chat (`Mission`-Modus) · CEO (`Jenson`) · Workflow-Architekt (`Uwe`) · HITL-Gate im Kanban · Persistentes 3-Spur VoiceOver-Studio (Mini-DAW) · Google Flow / Flow Music (manuell, 0 % Sperr-Risiko) · ARCX `ffmpeg-transcode` · Showroom  
> **Modell-Routing:** OpenRouter (z. B. Mistral Flash / konfigurierbar pro Station)

---

## 1. Idee & Leitprinzip

Statt selbst Agenten-IDs zu verdrahten oder risikoreiche Browser-Bots gegen externe Web-Plattformen (Google Flow, TikTok, YouTube) laufen zu lassen, delegiert der Nutzer **ein klares Geschäftsziel** an den CEO (**Jenson**).

1. **Autonome Team-Zusammenstellung:** Der CEO entscheidet selbstständig, welche Spezialisten aus dem Kader für Marktanalyse, Skripting, Compliance-Prüfung, Workflow-Bau und Upload-Pakete eingesetzt werden.
2. **Saubere Mensch-Maschine-Grenze (HITL):**
   - **Archon übernimmt ~90 % der Arbeit:** Themen-/Trend-Analyse, Teleprompter-Skript, bildstarke Copy-Paste-Prompts inkl. festem Kanal-Style-Block, Studio-Audio-Mastering (`ffmpeg`, `-14 LUFS`, Auto-Ducking), 9:16-Schnitt, Untertitel-Timeline und fertiges Upload-Paket.
   - **Der Mensch übernimmt nur 2 kurze, wertschöpfende Schritte (~3–5 Min.):** eigene Stimme im integrierten **VoiceOver-Studio** einsprechen + Clips in **Google Flow** per Copy-Paste generieren + fertiges MP4 manuell auf TikTok & YouTube Shorts veröffentlichen (kein API-Drosselungs- oder Kontosperr-Risiko).

---

## 2. Beispiel-Szenario: Themenkanal „Alte Winter-Rezepte & Kräuter-Tradition“

- **Nische:** Kulturhistorische Winter-Hausmittel, Kloster-Rezepte, Kräuter- & Küchenwissen.
- **Compliance-Leitplanke (DE / HWG / UWG):** Ausschließlich kulturhistorische, botanische und kulinarische Einordnung — **keine** Heilversprechen, **keine** medizinischen Diagnosen/Dosierungen, fester Disclaimer in Bio & Videobeschreibung.
- **Fester Kanal-Style-Block (in Archon hinterlegt, nicht in Flow):**
  > `Vertical 9:16, warm moody apothecary kitchen lighting, shallow depth of field, 35mm documentary film look, slow steady camera drift, no text, no watermark`

---

## 3. Schritt-für-Schritt-Ablauf

### Schritt 1 — Ziel-Auftrag an den CEO (Master Chat → `Jenson`, Modus `Mission`)
Der Nutzer wählt unten im Master Chat seinen gewünschten Provider & das Modell (z. B. **OpenRouter** + **Mistral**), stellt rechts auf **Mission** und übergibt nur das Ziel, die Leitplanken und die Modell-Vorgabe.

### Schritt 2 — Autonome Architektur & Workflow-Erstellung
Der CEO wählt das passende Spezialistenteam aus seinem Kader aus und beauftragt den Workflow-Architekten (**Uwe**), ein wiederverwendbares 5-Stationen-Workflow-Template unter **Operations → Workflows** anzulegen (ohne es blind zu starten):

```mermaid
flowchart LR
    S1["1. Trend- & Themen-Analyse<br/>(Spezialist vom CEO gewählt)"] --> S2["2. Teleprompter-Skript &<br/>Google-Flow-Prompts + Style-Block"]
    S2 --> G3{"3. HITL-Gate<br/>(Kanban-Freigabe)"}
    G3 -->|"VoiceOver-Studio + Flow-Clips<br/>in data/inbox/shorts/<projekt>/"| S4["4. ARCX ffmpeg-transcode<br/>9:16 Schnitt + full_mix.wav + Untertitel"]
    S4 --> S5["5. Upload-Paket (TikTok & YT Shorts)<br/>→ Showroom"]
```

### Schritt 3 — Einsprechen & Flow-Clips am HITL-Gate
Sobald ein Lauf das HITL-Gate erreicht, entsteht automatisch eine **Freigabe-Aufgabe im Kanban**:
1. Im Ticket auf **„VoiceOver-Studio“** klicken → das Teleprompter-Skript ist bereits satzweise in Takes aufgeteilt.
2. Jeden Satz einzeln per Mikrofon einsprechen (alle Takes werden sofort dauerhaft unter `data/voiceover_sessions/<session_id>/` gespeichert — sicher bei Tab-Wechsel oder F5).
3. Optional auf **Spur 2** Hintergrundmusik (z. B. aus Google Flow Music mit Auto-Ducking) und auf **Spur 3** Soundeffekte (SFX) ergänzen.
4. **„Studio-Mix berechnen“** klicken (Highpass 80 Hz, Rauschfilter, EQ, Kompressor, `-14 LUFS`) → Vorher/Nachher abhören → **„In Projekt-Inbox exportieren“** (`voice_master.wav`, `full_mix.wav`, `timeline.json` landen in `data/inbox/shorts/<projekt_slug>/`).
5. Die 5 englischen Prompts aus dem Ticket in **Google Flow** kopieren und die heruntergeladenen `.mp4`-Clips in denselben Ordner `data/inbox/shorts/<projekt_slug>/` speichern.
6. Im Kanban-Ticket auf **„Freigeben“** klicken.

### Schritt 4 — Automatische Post-Produktion & Showroom-Ausgabe
Nach der Freigabe rendert der ARCX-Baustein `ffmpeg-transcode` das fertige Hochformat-Video `final_short_9x16.mp4`, und der finale Agent erstellt `upload_package.md` (Titel-Varianten, Beschreibung, sichere Hashtags, Pinned Comment, Disclaimer) im **Showroom**. Der Nutzer postet das fertige Paket manuell auf TikTok und YouTube Shorts.

---

## 4. Sicherheits- & Governance-Eigenschaften
- **Zero-Trust:** Agenten können keine deaktivierten ARCX-Plugins eigenmächtig freischalten; neue externe Erweiterungen erfordern Nutzer-Freigabe.
- **Kein Konto-Risiko:** Keine automatisierten Browser-Logins gegen Google Flow, TikTok oder YouTube.
- **Persistenter Arbeitszustand:** Audio-Takes liegen serverseitig auf Disk; lokale UI-Entwürfe sind in den Settings ein-/ausschaltbar (niemals Passwörter/API-Keys).
