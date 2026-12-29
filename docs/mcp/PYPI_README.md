<!-- mcp-name: io.github.michaelbeatman/archon-os -->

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
      "args": ["--stdio"],
      "env": { "ARCHON_MCP_API_KEY": "archon_live_..." }
    }
  }
}
```

Cursor (`.cursor/mcp.json`) — same shape.

## Connection

The bridge forwards every call to the MCP gateway of a running Archon OS, where scopes and human approvals apply.
It never touches Archon's data itself.

- `ARCHON_MCP_API_KEY`: API key created in Archon under API keys & access. Its scope decides what the client may do.
- `ARCHON_MCP_URL`: gateway address, default `http://127.0.0.1:8501/mcp`. Must be `https` unless it is this machine.

Without a key, `tools/list` shows the core tools and every call returns an error. With a key, the client sees the
full tool list of your Archon version.

## Scope

This package is the **MCP bridge only**. It does not ship the Archon OS application, the web UI, the
orchestrator or the agent runtime — those live in the
[main repository](https://github.com/michaelbeatman/ARCHON-OS) and install via Docker or `install.sh`.
Run Archon OS first; point this bridge at its gateway.

## License

MIT — see [LICENSE](LICENSE).

Upstream: <https://github.com/michaelbeatman/ARCHON-OS> · Site: <https://michaelbeatman.github.io/ARCHON-OS/>
