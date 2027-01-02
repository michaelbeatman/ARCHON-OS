# Archon OS als MCP-Server (Model Context Protocol)

## Überblick
Über MCP kann ein KI-Client wie Claude, Cursor oder VS Code Archon lesen und steuern. Es gibt einen Endpunkt und eine Brücke:
- **`POST /mcp`** (`archon/routers/mcp_gateway.py`, `backend/mcp_gateway.py`): spricht MCP `2026-07-28` (zustandslos) und für ältere Clients `2025-11-25`, `2025-06-18`, `2025-03-26` und `2024-11-05`.
- **stdio-Brücke** (`scripts/archon_mcp_server.py --stdio`): für Clients, die nur lokale Befehle starten. Sie reicht jeden Aufruf an `POST /mcp` weiter und führt selbst nichts aus.

`GET /mcp/info` liefert fertige Konfigurationen zum Kopieren.

---

## 1. Zugang

1. In Archon unter **API-KEYS & ACCESS** einen Schlüssel anlegen. Der Klartext erscheint nur einmal.
2. Die Stufe bestimmt, was der Client darf. Jede Stufe enthält die davor:

| Stufe | Erlaubt |
|---|---|
| `read_only` | Lesen |
| `kanban_rw` | dazu Aufgaben anlegen, verschieben, kommentieren |
| `agent_execute` | dazu Agenten und Läufe starten, jeweils mit Freigabe |
| `admin_full` | dazu Aufgaben abbrechen sowie Status und Modell von Agenten ändern |

**Ablaufdatum:** Beim Anlegen lässt sich festlegen, wie viele Tage der Schlüssel gilt (`0` = ohne Ablauf). Danach wird er abgelehnt.

**Ausschalter:** In den Einstellungen unter „Modelle & Zugänge“, „Zugang für andere Programme“ schaltet ein Admin die ganze MCP-Schnittstelle ab. `/mcp` antwortet dann mit 503. Über MCP selbst lässt sie sich nicht wieder einschalten. `ARCHON_MCP_DISABLED=1` schaltet unabhängig davon fest ab.

**Nur lokal:** `/mcp` nimmt nur Anfragen an, deren `Host` und `Origin` dieser Rechner sind. Weitere Namen erlaubt `ARCHON_MCP_ALLOWED_HOSTS` (kommagetrennt), zum Beispiel für einen Server hinter HTTPS.

---

## 2. Freigaben

MCP nutzt dieselbe Freigabe-Engine wie der Rest von Archon:

1. Der Client ruft ein Werkzeug mit `hitlRequired` auf. Er erhält `pending_hitl_approval` und eine `request_id`.
2. Der Antrag erscheint mit Werkzeug und Angaben in der Freigabeliste und in „Braucht mich“. Telegram meldet ihn, entschieden wird in Archon.
3. Nach der Freigabe ruft der Client dasselbe Werkzeug mit denselben Angaben und `hitl_approval_id` erneut auf.

Eine Freigabe gilt genau einmal, für genau diesen Schlüssel und genau diese Angaben. Anträge der Domain `system` entscheiden nur Admins.

Es gibt bewusst kein Werkzeug, das Freigaben erteilt, Schlüssel oder Benutzer verwaltet, veröffentlicht, löscht oder Container-Befehle ausführt. Aufgaben, die auf eine menschliche Entscheidung warten, kann MCP weder starten noch verschieben noch abbrechen.

---

## 3. Werkzeuge

| Werkzeug | Zweck | Stufe | Freigabe |
|---|---|---|---|
| `archon__get_overview` | Was läuft, was wartet auf einen Menschen | `read_only` | nein |
| `archon__list_tasks`, `archon__get_task` | Aufgaben im Board, eine Aufgabe mit Ergebnis und Verlauf | `read_only` | nein |
| `archon__list_agents` | Agenten mit Status und Modell | `read_only` | nein |
| `archon__list_workflow_templates`, `archon__list_workflow_runs`, `archon__get_workflow_run` | Vorlagen und Läufe | `read_only` | nein |
| `archon__list_topics` | Themenvorschläge | `read_only` | nein |
| `archon__list_task_outputs`, `archon__get_task_output` | Textdateien aus dem Projektordner einer Aufgabe, lange Dateien in Teilen | `read_only` | nein |
| `archon__run_program` | Claude Code, OpenCode oder Codex an einer Ordnerkopie arbeiten lassen | `agent_execute` | im Lauf, vor dem Programmstart. Steht dann in `archon__list_my_approvals` |
| `archon__get_program_changes` | Änderungen eines solchen Laufs, übernommen wird nur in Archon | `read_only` | nein |
| `archon__list_my_approvals`, `archon__get_job` | Eigene Anträge, Ergebnis langer Aufrufe | `read_only` | nein |
| `archon__create_task` | Aufgabe anlegen, ohne sie zu starten | `kanban_rw` | nein |
| `archon__update_task_status`, `archon__add_task_comment` | Aufgabe verschieben, kommentieren | `kanban_rw` | nein |
| `archon__start_task` | Aufgabe vom Agenten bearbeiten lassen | `agent_execute` | ja |
| `archon__chat_with_agent` | Einen Agenten etwas fragen | `agent_execute` | ja |
| `archon__resume_workflow_run`, `archon__refresh_topics` | Lauf fortsetzen, Themensuche starten | `agent_execute` | ja |
| `archon__trigger_boardroom_debate` | Debatte im Boardroom | `agent_execute` | ja |
| `archon__cancel_task` | Aufgabe abbrechen | `admin_full` | nein |
| `archon__set_agent_status`, `archon__set_agent_model` | Agent aktivieren oder Modell wechseln | `admin_full` | ja (Admin) |

Dazu kommen die Werkzeuge für CRM, Posteingang, Metriken, Vault, Spezialisten und Workflow-Vorlagen. Die vollständige Liste liefert `tools/list`.

Dauert ein Aufruf länger als 45 Sekunden (`ARCHON_MCP_JOB_WAIT_SECONDS`), kommt eine `job_id` zurück. `archon__get_job` holt das Ergebnis bis zu einer Stunde lang ab.

**Aufträge (Tasks):** Meldet der Client die Erweiterung `io.modelcontextprotocol/tasks`, bekommt er für gestartete Aufgaben, Workflow-Läufe und lange Agentenantworten eine `taskId`. `tasks/get` liefert Status und am Ende das Ergebnis. Steht eine Freigabe aus, sagt das die Statusmeldung. Die `taskId` gilt nur für den Schlüssel, der den Aufruf gemacht hat, für Aufgaben und Läufe 7 Tage. `tasks/cancel` bricht Aufgaben nur mit `admin_full` ab. Archon schickt von sich aus keine Meldungen, der Client fragt nach.

---

## 4. Einbindung

Claude Code:

```bash
claude mcp add --transport http archon-os http://127.0.0.1:8501/mcp --header "Authorization: Bearer archon_live_..."
```

Claude Desktop (`claude_desktop_config.json`), mit Python auf demselben Rechner:

```json
{
  "mcpServers": {
    "archon-os": {
      "command": "python",
      "args": ["/pfad/zu/archon-os/scripts/archon_mcp_server.py", "--stdio"],
      "env": {
        "ARCHON_MCP_API_KEY": "archon_live_...",
        "ARCHON_MCP_URL": "http://127.0.0.1:8501/mcp"
      }
    }
  }
}
```

`ARCHON_MCP_URL` muss auf diesen Rechner zeigen oder `https` sein, sonst startet die Brücke nicht.

---

## 5. Testen im Terminal

```bash
# Werkzeugliste, auch ohne laufendes Archon
python scripts/archon_mcp_server.py --tools

# Ein Werkzeug über das Gateway aufrufen (ARCHON_MCP_API_KEY gesetzt)
python scripts/archon_mcp_server.py --call archon__get_overview
```

---

## 6. REST-Aufruf für Admins

Angemeldete Admins können die Basis-Werkzeuge auch ohne MCP aufrufen: `GET /api/operations/mcp/tools` und `POST /api/operations/mcp/call` mit `{"name": "...", "arguments": {...}}`.
