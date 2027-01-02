"""Verzeichnis aller Archon-Schnittstellen fuer die drei allgemeinen MCP-Werkzeuge.

Gebaut aus der OpenAPI-Beschreibung der laufenden App, damit neue Funktionen ohne
Zutun erscheinen. Was ``mcp_rights`` sperrt, taucht hier gar nicht erst auf.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Mapping, NamedTuple, Optional, Tuple
from urllib.parse import quote

from backend.mcp_rights import AREAS, Access, allows, classify, parse_function

_METHODS = ("get", "post", "put", "patch", "delete")
_PARAM = re.compile(r"\{([^}:]+)(:path)?\}")
_MAX_SCHEMA_DEPTH = 6


class Operation(NamedTuple):
    method: str
    path: str
    access: Access
    spec: Dict[str, Any]
    usable: bool

    @property
    def name(self) -> str:
        return f"{self.method} {self.path}"

    @property
    def summary(self) -> str:
        text = str(self.spec.get("description") or self.spec.get("summary") or "")
        return " ".join(text.split("\n\n")[0].split())


class Call(NamedTuple):
    """Fertig geprueft: genau diese Anfrage geht an die App."""

    operation: Operation
    path: str


def _regex(path: str) -> re.Pattern[str]:
    out, last = "", 0
    for match in _PARAM.finditer(path):
        out += re.escape(path[last:match.start()]) + (".+" if match[2] else "[^/]+")
        last = match.end()
    return re.compile(out + re.escape(path[last:]))


def _words(text: str) -> List[str]:
    text = text.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    return re.findall(r"[a-z0-9]+", text)


class Catalog:
    def __init__(self, openapi: Mapping[str, Any]) -> None:
        self._schemas: Dict[str, Any] = (openapi.get("components") or {}).get("schemas") or {}
        # Reihenfolge der App: Der erste passende Pfad bekommt die Anfrage.
        self._ordered: List[Tuple[re.Pattern[str], Operation]] = []
        self._by_name: Dict[str, Operation] = {}
        for path, entry in (openapi.get("paths") or {}).items():
            methods = [m for m in _METHODS if m in entry]
            for method in methods:
                spec = entry[method]
                content = (spec.get("requestBody") or {}).get("content") or {}
                operation = Operation(
                    method.upper(), path, classify(method, path), spec,
                    # Durchreichen an fremde Dienste (alle Methoden) und Datei-Uploads gehen nicht.
                    usable=len(methods) < 4 and (not content or "application/json" in content),
                )
                self._ordered.append((_regex(path), operation))
                self._by_name[operation.name] = operation

    def get(self, function: Any) -> Optional[Operation]:
        operation = self._by_name.get(" ".join(parse_function(function)))
        return operation if operation and operation.usable and not operation.access.locked else None

    def search(self, query: str, rights: Mapping[str, str], area: str = "", limit: int = 20) -> Dict[str, Any]:
        words = _words(query)
        hits: List[Tuple[int, str, Operation]] = []
        for operation in self._by_name.values():
            access = operation.access
            if access.locked or not operation.usable or (area and access.area != area):
                continue
            if not allows(rights, access.area, access.write):
                continue
            path, text = " ".join(_words(operation.path)), " ".join(_words(operation.summary))
            title = " ".join(_words(f"{operation.spec.get('summary') or ''} {AREAS[access.area]}"))
            score = sum(3 * (w in path) + 2 * (w in title) + (w in text) for w in words)
            if score or not words:
                hits.append((-score, operation.path, operation))
        hits.sort(key=lambda hit: (hit[0], len(hit[1]), hit[1]))
        return {
            "count": len(hits),
            "functions": [
                {"function": op.name, "summary": op.summary[:160], "area": op.access.area,
                 **({"needs_approval": True} if op.access.sensitive else {})}
                for _score, _path, op in hits[:limit]
            ],
        }

    def _resolve(self, schema: Any, depth: int = 0) -> Any:
        if depth > _MAX_SCHEMA_DEPTH:
            return {}
        if isinstance(schema, list):
            return [self._resolve(item, depth) for item in schema]
        if not isinstance(schema, dict):
            return schema
        if "$ref" in schema:
            return self._resolve(self._schemas.get(str(schema["$ref"]).rsplit("/", 1)[-1]) or {}, depth + 1)
        return {k: self._resolve(v, depth + (k == "properties"))
                for k, v in schema.items() if k != "title" or isinstance(v, dict)}

    def describe(self, operation: Operation) -> Dict[str, Any]:
        def parameters(place: str) -> Dict[str, Any]:
            return {
                p["name"]: {**self._resolve(p.get("schema") or {}), "required": bool(p.get("required"))}
                for p in operation.spec.get("parameters") or [] if p.get("in") == place
            }

        body = (operation.spec.get("requestBody") or {}).get("content", {}).get("application/json", {})
        described = {
            "function": operation.name,
            "description": str(operation.spec.get("description") or operation.summary)[:1500],
            "area": operation.access.area,
            "changes_data": operation.access.write,
            "needs_approval": operation.access.sensitive,
            "path_params": parameters("path"),
            "query": parameters("query"),
            "body": self._resolve(body.get("schema") or {}),
        }
        return {k: v for k, v in described.items() if v not in ({}, None)}

    def prepare(self, args: Mapping[str, Any]) -> Tuple[Optional[Call], str]:
        """Setzt die Pfadangaben ein und prueft, dass genau die genannte Funktion antwortet."""
        operation = self.get(args.get("function"))
        if operation is None:
            return None, "Diese Funktion gibt es über MCP nicht. Passende Namen liefert archon__find_function."
        values = args.get("path_params") or {}
        missing = [m[1] for m in _PARAM.finditer(operation.path) if str(values.get(m[1], "")) == ""]
        if missing:
            return None, f"Pfadangabe fehlt: {', '.join(missing)}."
        for match in _PARAM.finditer(operation.path):
            value = str(values[match[1]])
            parts = value.split("/") if match[2] else [value]
            if any(p in ("", ".", "..") or re.search(r"[\x00-\x1f\\/?#%]", p) for p in parts):
                return None, f"Ungültiger Wert für '{match[1]}'."
        plain = _PARAM.sub(lambda m: str(values[m[1]]), operation.path)
        target = next((op for rule, op in self._ordered if op.method == operation.method and rule.fullmatch(plain)), None)
        if target is not operation or classify(operation.method, plain).locked:
            return None, "Mit diesen Pfadangaben antwortet eine andere Funktion. Bitte die Werte prüfen."
        return Call(operation, quote(plain, safe="/")), ""
