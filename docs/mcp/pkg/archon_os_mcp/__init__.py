"""Archon OS MCP server — Model Context Protocol bridge to Archon OS core tools.

Upstream: https://github.com/michaelbeatman/ARCHON-OS
"""

__version__ = "0.0.0"

from .server import ArchonMcpServer, run_stdio_server  # noqa: F401

__all__ = ["ArchonMcpServer", "run_stdio_server", "__version__"]
