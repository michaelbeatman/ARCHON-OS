"""
HTML -> TSX Konverter (einmalig, für die Migration der klassischen Ansichten).

Ziel: echtes JSX, keine Einbettung. Struktur, Klassen, Inline-Styles und
SVG-Attribute bleiben unverändert -> identisches Rendering bei identischem CSS.
Inline-Handler (onclick=...) werden zu data-legacy-* (Dokumentation der noch zu
verdrahtenden Aktionen), damit kein eval und kein globales Legacy-JS nötig ist.
"""
import re
import sys
from pathlib import Path

SELF_CLOSING = {
    "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
    "meta", "param", "source", "track", "wbr", "path", "circle", "rect",
    "line", "polyline", "polygon", "ellipse", "stop", "use", "image",
    "animate", "animateTransform", "feGaussianBlur", "feOffset", "feBlend",
    "feColorMatrix", "feMerge", "feMergeNode", "feFlood", "feComposite",
}

ATTR_MAP = {
    "class": "className",
    "for": "htmlFor",
    "tabindex": "tabIndex",
    "readonly": "readOnly",
    "maxlength": "maxLength",
    "minlength": "minLength",
    "colspan": "colSpan",
    "rowspan": "rowSpan",
    "autocomplete": "autoComplete",
    "autofocus": "autoFocus",
    "enctype": "encType",
    "novalidate": "noValidate",
    "contenteditable": "contentEditable",
    "accesskey": "accessKey",
    "spellcheck": "spellCheck",
    "crossorigin": "crossOrigin",
    "usemap": "useMap",
    "srclang": "srcLang",
    "datetime": "dateTime",
    "srcset": "srcSet",
    "allowfullscreen": "allowFullScreen",
    "frameborder": "frameBorder",
    "formaction": "formAction",
    "formmethod": "formMethod",
    "inputmode": "inputMode",
    "autoplay": "autoPlay",
    "playsinline": "playsInline",
    "datetime": "dateTime",
    "cellpadding": "cellPadding",
    "cellspacing": "cellSpacing",
    "charset": "charSet",
    "http-equiv": "httpEquiv",
    "accept-charset": "acceptCharset",
}

NUMERIC_PROPS = {"width", "height", "size", "maxLength", "minLength", "colSpan",
                 "rowSpan", "tabIndex", "start", "rows", "cols", "span", "border",
                 "cellPadding", "cellSpacing"}

BOOLEAN_PROPS = {"disabled", "checked", "readOnly", "required", "multiple", "hidden",
                 "selected", "autoFocus", "noValidate", "playsInline", "allowFullScreen",
                 "autoPlay", "muted", "loop", "controls", "defaultChecked", "open",
                 "contentEditable", "spellCheck"}

VOID_EVENTS = ("onclick", "oninput", "onchange", "onerror", "onkeydown",
               "onkeyup", "onkeypress", "ondragover", "ondragleave", "ondrop",
               "onpaste", "onload", "onsubmit", "ondblclick", "onblur",
               "onfocus", "onmouseenter", "onmouseleave", "onmousedown",
               "onmouseup", "onmousemove", "onscroll", "onwheel", "oncontextmenu")


def camel_style(prop: str) -> str:
    prop = prop.strip()
    if prop.startswith("--"):
        return prop
    parts = prop.split("-")
    out = parts[0]
    for p in parts[1:]:
        out += p[:1].upper() + p[1:]
    return out


def style_to_object(value: str) -> str:
    decls = []
    for chunk in value.split(";"):
        if ":" not in chunk:
            continue
        k, v = chunk.split(":", 1)
        k = camel_style(k)
        v = v.strip().replace("'", "\\'")
        if not k or not v:
            continue
        decls.append(f"{k}: '{v}'")
    return "{ " + ", ".join(decls) + " }"


TAG_RE = re.compile(r"<(/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>\"']|\"[^\"]*\"|'[^']*')*?)(/?)>", re.S)
ATTR_RE = re.compile(r"([a-zA-Z_:@\-][a-zA-Z0-9_:@\-.]*)(?:\s*=\s*(\"([^\"]*)\"|'([^']*)'|([^\s\"'>]+)))?", re.S)


def convert_attrs(raw: str, tag: str) -> str:
    out = []
    for m in ATTR_RE.finditer(raw):
        name = m.group(1)
        val = m.group(3) if m.group(3) is not None else m.group(4) if m.group(4) is not None else m.group(5)
        low = name.lower()

        if low in VOID_EVENTS:
            if val:
                out.append(f'data-legacy-{low[2:]}="{val.replace(chr(34), "&quot;")}"')
            continue

        if low == "style" and val is not None:
            out.append(f"style={{{style_to_object(val)}}}")
            continue

        jsx_name = ATTR_MAP.get(low, name)

        if val is None:
            out.append(jsx_name)
            continue

        if jsx_name in NUMERIC_PROPS and re.fullmatch(r"-?\d+", val.strip()):
            out.append(f"{jsx_name}={{{val.strip()}}}")
            continue
        if jsx_name in BOOLEAN_PROPS:
            raw = val.strip().lower()
            if raw in ("", jsx_name.lower(), "true"):
                out.append(jsx_name)
            else:
                flag = "true" if raw == "true" else "false"
                out.append(f"{jsx_name}={{{flag}}}")
            continue

        escaped = val.replace('"', "&quot;")
        out.append(f'{jsx_name}="{escaped}"')

    return (" " + " ".join(out)) if out else ""


def convert(html: str, component: str) -> str:
    html = re.sub(r"<!--.*?-->", "", html, flags=re.S)
    # Schließende Tags von Elementen entfernen, die als selbstschließend gerendert werden
    sc = "|".join(sorted(SELF_CLOSING))
    html = re.sub(r"</(?:" + sc + r")\s*>", "", html, flags=re.I)
    html = html.replace("\r\n", "\n")

    # Zeilenumbrüche im Markup sind irrelevant, Text bleibt erhalten.
    def repl(m: re.Match) -> str:
        closing, tag, attrs, selfclose = m.group(1), m.group(2), m.group(3), m.group(4)
        if closing:
            return f"</{tag}>"
        attrs_jsx = convert_attrs(attrs, tag)
        if tag in SELF_CLOSING or selfclose:
            return f"<{tag}{attrs_jsx} />"
        return f"<{tag}{attrs_jsx}>"

    body = TAG_RE.sub(repl, html)

    # Textknoten: geschweifte Klammern maskieren (JSX-Sonderzeichen)
    parts = re.split(r"(<[^>]*>)", body)
    for i, p in enumerate(parts):
        if p.startswith("<"):
            continue
        if "{" in p or "}" in p:
            parts[i] = p.replace("{", "&#123;").replace("}", "&#125;")
    body = "".join(parts)
    body = re.sub(r"\n\s*\n+", "\n", body)

    return (
        "// Automatisch konvertiert aus dem klassischen Markup (static/index.html).\n"
        "// Struktur, Klassen und Inline-Styles sind unverändert -> identisches Rendering.\n"
        "// Noch nicht verdrahtete Aktionen stehen als data-legacy-* am Element.\n"
        f"export function {component}() {{\n"
        "  return (\n"
        "    <>\n"
        f"{body}\n"
        "    </>\n"
        "  );\n"
        "}\n"
    )


def main() -> None:
    src_dir = Path(sys.argv[1])
    out_dir = Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    produced = []
    for f in sorted(src_dir.glob("*.html")):
        name = f.stem
        comp = "".join(p.capitalize() for p in re.split(r"[-_]", name)) + "View"
        tsx = convert(f.read_text(encoding="utf-8"), comp)
        (out_dir / f"{comp}.tsx").write_text(tsx, encoding="utf-8", newline="")
        produced.append((comp, len(tsx)))
    for c, n in produced:
        print(f"{c:28s} {n:>8d} Zeichen")


if __name__ == "__main__":
    main()
