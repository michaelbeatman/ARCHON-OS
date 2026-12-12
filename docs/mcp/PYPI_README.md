# archon-operating-system

MCP server for [Archon OS](https://github.com/michaelbeatman/ARCHON-OS) — exposes Archon's core operations as
[Model Context Protocol](https://modelcontextprotocol.io) tools, so Claude Desktop, Cursor, Antigravity, Hermes and
any other MCP client can drive a self-hosted Archon instance directly.

**Zero dependencies.** Standard library only, single file, Python 3.10+.

## Tools

| Tool | What it does |
| --- | --- |
| `archon__create_task` | Create a task on the Operations Kanban board |
| `archon__list_tasks` | List tasks, filtered by status |
| `archon__update_task_status` | Move a task to a new status |
| `archon__search_crm_contacts` | Search the PocketBase CRM by name, company or email |
| `archon__get_inbox_messages` | Read the triage inbox (email, Telegram, system) |
| `archon__trigger_boardroom_debate` | Start a structured debate in the AI Boardroom |
| `archon__get_system_metrics` | Queue depth, LLM cost, error rate, health |
| `archon__list_workflow_node_plugins` | List available workflow nodes and their param schemas |
| `archon__create_workflow_template` | Create and optionally run a workflow DAG template |
| `archon__run_workflow_template` | Run a saved workflow template |

## Install

```bash
pip install archon-operating-system
```

## Run

```bash
# speak MCP over stdin/stdout (what clients use)
archon-mcp --stdio

# or via module
python -m archon_os_mcp --stdio
```

Inspect what is available without a client:

```bash
archon-mcp              # version + tool list
archon-mcp --tools      # full JSON schemas
```

## Client configuration

Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "archon": {
      "command": "archon-mcp",
      "args": ["--stdio"]
    }
  }
}
```

Cursor (`.cursor/mcp.json`) — same shape.

## Data paths

The server looks for the Archon data directory in this order, falling back to creating it:

1. `/opt/data` (the Docker container layout)
2. `<workspace>/data` (a source checkout)
3. `~/.hermes`

## Scope

This package is the **MCP bridge only**. It does not ship the Archon OS application, the web UI, the
orchestrator or the agent runtime — those live in the
[main repository](https://github.com/michaelbeatman/ARCHON-OS) and install via Docker or `install.sh`.
Run Archon OS first; point this server at its data directory.

## License

MIT — see [LICENSE](LICENSE).

Upstream: <https://github.com/michaelbeatman/ARCHON-OS> · Site: <https://michaelbeatman.github.io/ARCHON-OS/>
