"""Dateiwerkzeuge fuer Agenten-Programme, die sonst nur ueber Shell-Befehle an Dateien kommen (Codex).

Kleiner MCP-Server ueber stdio, laeuft als eigener Prozess: ``python -I arcx_harness_files_mcp.py ORDNER``.
Nur Standardbibliothek und keine Archon-Importe, damit er ohne Umgebung startet. Er fuehrt nichts aus
und fasst nur Dateien im uebergebenen Ordner an.
"""
from __future__ import annotations

import fnmatch
import json
import os
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Tuple

MAX_READ_BYTES = 256 * 1024
MAX_WRITE_BYTES = 2 * 1024 * 1024
MAX_HITS = 200


class FileTools:
    def __init__(self, root: Path) -> None:
        self.root = root.resolve()

    def _path(self, raw: Any) -> Path:
        path = (self.root / str(raw or "")).resolve()
        if path != self.root and self.root not in path.parents:
            raise ValueError("Path is outside the working directory.")
        return path

    def _files(self) -> List[str]:
        found = []
        for current, dirs, names in os.walk(self.root, followlinks=False):
            dirs.sort()
            found += [(Path(current) / n).relative_to(self.root).as_posix() for n in sorted(names)]
        return found

    @staticmethod
    def _text(path: Path) -> str:
        if not path.is_file():
            raise ValueError("File not found.")
        if path.stat().st_size > MAX_WRITE_BYTES:
            raise ValueError("File is too large.")
        # newline="" haelt Windows-Zeilenenden, sonst waere jede Zeile im Patch geaendert.
        with path.open(encoding="utf-8", newline="") as handle:
            return handle.read()

    def _write(self, path: Path, text: str) -> None:
        if len(text.encode("utf-8")) > MAX_WRITE_BYTES:
            raise ValueError("Content is too large.")
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w", encoding="utf-8", newline="") as handle:
            handle.write(text)

    def list_files(self, pattern: str = "*") -> str:
        hits = [f for f in self._files() if fnmatch.fnmatch(f, pattern) or fnmatch.fnmatch(Path(f).name, pattern)]
        more = f"\n({len(hits) - MAX_HITS} more, use a narrower pattern)" if len(hits) > MAX_HITS else ""
        return "\n".join(hits[:MAX_HITS]) + more or "No files."

    def search_files(self, text: str, pattern: str = "*") -> str:
        if not text:
            raise ValueError("text must not be empty.")
        hits: List[str] = []
        for name in self._files():
            if not (fnmatch.fnmatch(name, pattern) or fnmatch.fnmatch(Path(name).name, pattern)):
                continue
            try:
                lines = self._text(self._path(name)).splitlines()
            except (ValueError, OSError):
                continue
            for number, line in enumerate(lines, start=1):
                if text.lower() in line.lower():
                    hits.append(f"{name}:{number}: {line.strip()[:300]}")
                    if len(hits) >= MAX_HITS:
                        return "\n".join([*hits, "(more hits, use a narrower pattern)"])
        return "\n".join(hits) or "No hits."

    def read_file(self, path: str, first_line: int = 1, last_line: int = 0) -> str:
        lines = self._text(self._path(path)).splitlines(keepends=True)
        part = "".join(lines[max(0, int(first_line) - 1): int(last_line) or None])
        if len(part.encode("utf-8")) > MAX_READ_BYTES:
            raise ValueError(f"Too much text. The file has {len(lines)} lines, read a smaller range.")
        return part

    def write_file(self, path: str, content: str) -> str:
        self._write(self._path(path), content)
        return "Written."

    def edit_file(self, path: str, old_text: str, new_text: str) -> str:
        target = self._path(path)
        text = self._text(target)
        if "\r\n" in text and "\r\n" not in old_text:
            old_text, new_text = old_text.replace("\n", "\r\n"), new_text.replace("\n", "\r\n")
        count = text.count(old_text) if old_text else 0
        if count != 1:
            raise ValueError(f"old_text must occur exactly once, found {count}.")
        self._write(target, text.replace(old_text, new_text))
        return "Edited."

    def delete_file(self, path: str) -> str:
        target = self._path(path)
        if not target.is_file():
            raise ValueError("File not found.")
        target.unlink()
        return "Deleted."


_STRING, _INT = {"type": "string"}, {"type": "integer"}
# Name -> (Beschreibung, Eingaben, Pflichteingaben)
TOOLS: Dict[str, Tuple[str, Dict[str, Any], List[str]]] = {
    "list_files": ("List files in the working directory, optionally by glob pattern.", {"pattern": _STRING}, []),
    "search_files": ("Find text (case-insensitive) in files. Returns file:line: content.",
                     {"text": _STRING, "pattern": _STRING}, ["text"]),
    "read_file": ("Read a text file, optionally only a range of lines.",
                  {"path": _STRING, "first_line": _INT, "last_line": _INT}, ["path"]),
    "write_file": ("Create or overwrite a text file.", {"path": _STRING, "content": _STRING}, ["path", "content"]),
    "edit_file": ("Replace text that occurs exactly once in a file.",
                  {"path": _STRING, "old_text": _STRING, "new_text": _STRING}, ["path", "old_text", "new_text"]),
    "delete_file": ("Delete a file.", {"path": _STRING}, ["path"]),
}


def _call(tools: FileTools, params: Dict[str, Any]) -> Dict[str, Any]:
    name, args = params.get("name"), params.get("arguments") or {}
    try:
        if name not in TOOLS:
            raise ValueError("Unknown tool.")
        method: Callable[..., str] = getattr(tools, name)
        text, failed = method(**args), False
    except (ValueError, TypeError, OSError) as exc:
        text, failed = f"Error: {exc}", True
    return {"content": [{"type": "text", "text": text}], "isError": failed}


def answer(tools: FileTools, message: Dict[str, Any]) -> Dict[str, Any] | None:
    """Antwort auf eine JSON-RPC-Nachricht, None bei Benachrichtigungen."""
    if message.get("id") is None:
        return None
    method, params = message.get("method"), message.get("params") or {}
    reply: Dict[str, Any] = {"jsonrpc": "2.0", "id": message["id"]}
    if method == "initialize":
        reply["result"] = {
            "protocolVersion": params.get("protocolVersion") or "2025-06-18",
            "capabilities": {"tools": {}}, "serverInfo": {"name": "archon-files", "version": "1.0.0"},
        }
    elif method == "tools/list":
        reply["result"] = {"tools": [
            {"name": name, "description": text, "inputSchema": {
                "type": "object", "properties": fields, "required": needed, "additionalProperties": False}}
            for name, (text, fields, needed) in TOOLS.items()]}
    elif method == "tools/call":
        reply["result"] = _call(tools, params)
    elif method == "ping":
        reply["result"] = {}
    else:
        reply["error"] = {"code": -32601, "message": "Method not found"}
    return reply


def main() -> None:
    tools = FileTools(Path(sys.argv[1]))
    for raw in sys.stdin.buffer:
        try:
            message = json.loads(raw)
        except ValueError:
            continue
        reply = answer(tools, message) if isinstance(message, dict) else None
        if reply is not None:
            sys.stdout.buffer.write(json.dumps(reply).encode("utf-8") + b"\n")
            sys.stdout.buffer.flush()


if __name__ == "__main__":
    main()
