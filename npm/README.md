# archon-operating-system

npm launcher for the [Archon OS](https://github.com/michaelbeatman/ARCHON-OS) MCP server.

This package does **not** reimplement anything. It finds a Python 3 interpreter and runs the
`archon-operating-system` PyPI package (`python -m archon_os_mcp --stdio`), installing it into a private
virtualenv at `~/.archon-mcp/venv` on first run.

## Use

```bash
npx archon-operating-system
```

Or in a client config:

```json
{
  "mcpServers": {
    "archon": {
      "command": "npx",
      "args": ["-y", "archon-operating-system"]
    }
  }
}
```

## Requirements

- Node 18+
- Python 3.10+ on `PATH`

Set `ARCHON_MCP_PYTHON` to point at a specific interpreter. Set `ARCHON_MCP_NO_INSTALL=1` to forbid the
automatic `pip install` (useful in locked-down environments — then install
[`archon-operating-system`](https://pypi.org/project/archon-operating-system/) yourself).

## Tools

Ten tools, covering Kanban, CRM search, inbox triage, the AI Boardroom, system metrics and the workflow
engine. Run `npx archon-operating-system --tools` to see the full schemas.

## License

MIT. Upstream: <https://github.com/michaelbeatman/ARCHON-OS>
