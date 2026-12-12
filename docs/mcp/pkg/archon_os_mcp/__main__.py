"""Console entry point for the Archon OS MCP server."""

import json
import sys

from .server import ArchonMcpServer, run_stdio_server


def main() -> int:
    argv = sys.argv[1:]

    if "--stdio" in argv:
        run_stdio_server()
        return 0

    if "--tools" in argv:
        server = ArchonMcpServer()
        print(json.dumps(server.get_tool_definitions(), indent=2, ensure_ascii=False))
        return 0

    if "--call" in argv:
        idx = argv.index("--call")
        name = argv[idx + 1] if len(argv) > idx + 1 else ""
        args = json.loads(argv[idx + 2]) if len(argv) > idx + 2 else {}
        server = ArchonMcpServer()
        print(json.dumps(server.execute_tool(name, args), indent=2, ensure_ascii=False))
        return 0

    server = ArchonMcpServer()
    tools = server.get_tool_definitions()
    print(f"Archon OS MCP Server v{server.server_version}")
    print(f"Tools ({len(tools)}):")
    for tool in tools:
        print(f"  - {tool['name']}: {tool['description']}")
    print()
    print("Run with --stdio to speak MCP over stdin/stdout.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
