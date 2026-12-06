"""Entfernt die Frozen-Legacy-Master-Chat-DOM aus den generierten React-Views.

Die React-Ansicht nutzt ChatCore/MasterChatCore als echte Komponente; die alte
`#view-master-chat`-Hülle ist damit doppelt gerendertes Legacy-Markup und wird
entfernt. Zusätzlich bekommen Bilder loading=lazy/decoding=async.
"""
from pathlib import Path
import re

ROOT = Path("/app/ui/src/views/generated")
START = re.compile(r"<div id=\"view-master-chat\"")
TOKEN = re.compile(r"<div\b[^>]*>|</div>")


def remove_block(text: str) -> tuple[str, int]:
    m = START.search(text)
    if not m:
        return text, 0
    start = m.start()
    depth = 0
    for tok in TOKEN.finditer(text, start):
        t = tok.group(0)
        if t.startswith("</div>"):
            depth -= 1
        elif not t.endswith("/>"):
            depth += 1
        if depth == 0:
            removed = tok.end() - start
            return text[:start] + text[tok.end():], removed
    raise RuntimeError("kein Blockende gefunden")


def lazy_images(text: str) -> str:
    # Nur echte <img ...> ohne vorhandenes loading-Attribut; Avatar/Logo oben
    # im Fold bleiben erhalten, Cadre-Icons und große Bilder werden lazy.
    def repl(m: re.Match[str]) -> str:
        tag = m.group(0)
        if "loading=" in tag:
            return tag
        return tag[:-1] + ' loading="lazy" decoding="async">'
    return re.sub(r"<img\b[^>]*>", repl, text)


def main() -> None:
    total = 0
    for p in list(ROOT.glob("*.tsx")) + list((ROOT / "substates").glob("*.tsx")):
        original = p.read_text(encoding="utf-8")
        text, removed = remove_block(original)
        if removed:
            text = lazy_images(text)
            p.write_text(text, encoding="utf-8")
            total += removed
            print(f"{p.relative_to(ROOT)}: -{removed} Zeichen")
    print(f"insgesamt entfernt: {total} Zeichen")


if __name__ == "__main__":
    main()
