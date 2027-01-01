"""Fuehrt ein schlankes Programm aus. Eigener Prozess: ``python -I slim_worker.py PROGRAMM ORDNER``, Auftrag als JSON auf stdin."""
import json
import os
import subprocess
import sys


def _program(path: str, args: list, ok: tuple = (0,)) -> str:
    done = subprocess.run([path, *args], capture_output=True, text=True, errors="replace")
    if done.returncode not in ok:
        sys.exit(done.stderr or done.stdout or f"Fehlercode {done.returncode}")
    return done.stdout


def duckdb(job, _folder):
    import duckdb as db

    path = job["file"]
    readers = {".csv": "read_csv_auto", ".tsv": "read_csv_auto", ".json": "read_json_auto", ".parquet": "read_parquet"}
    reader = readers.get(os.path.splitext(path)[1].lower())
    if not reader:
        sys.exit("Nur CSV, TSV, JSON und Parquet.")
    con = db.connect()
    con.execute(f"CREATE TABLE daten AS SELECT * FROM {reader}(?)", [path])
    # Ab hier kein Zugriff mehr auf Dateien oder Netz, und die Abfrage kann das nicht zurueckstellen.
    con.execute("SET enable_external_access=false")
    con.execute("SET lock_configuration=true")
    cur = con.execute(job["query"])
    rows = cur.fetchmany(1000)
    head = [c[0] for c in cur.description or []]
    return {"content": json.dumps([dict(zip(head, r)) for r in rows], ensure_ascii=False, default=str)}


def ripgrep(job, folder):
    out = _program(os.path.join(folder, "bin", "rg"), ["--no-config", "--no-follow", "--line-number", "--max-count=200", "--max-columns=300",
                                  "-e", job["pattern"], "--", job["path"]], ok=(0, 1))
    return {"content": out or "Keine Treffer."}


def ast_grep(job, folder):
    args = ["run", f"--pattern={job['pattern']}"]
    if job.get("language"):
        args.append(f"--lang={job['language']}")
    out = _program(os.path.join(folder, "bin", "ast-grep"), [*args, "--", job["path"]], ok=(0, 1))
    return {"content": out or "Keine Treffer."}


def typst(job, _folder):
    import tempfile

    import typst as compiler

    if '"@' in job["source"]:
        sys.exit("Pakete aus dem Netz (@preview) sind nicht erlaubt.")
    with tempfile.TemporaryDirectory() as root:
        main = os.path.join(root, "main.typ")
        with open(main, "w", encoding="utf-8") as handle:
            handle.write(job["source"])
        compiler.compile(main, output=job["output"], root=root)
    return {"file_path": job["output"], "content": f"PDF gespeichert.\n{job['output']}"}


def trafilatura(job, _folder):
    import trafilatura as reader

    page = sys.stdin_page
    text = reader.extract(page, url=job["url"], output_format="markdown", include_links=True)
    if not text:
        sys.exit("Auf der Seite wurde kein Haupttext gefunden.")
    return {"content": text}


def markitdown(job, _folder):
    from markitdown import MarkItDown

    text = MarkItDown(enable_plugins=False).convert_local(job["file"]).text_content.strip()
    if not text:
        sys.exit("In der Datei wurde kein Text gefunden.")
    with open(job["output"], "w", encoding="utf-8") as handle:
        handle.write(text)
    return {"markdown_path": job["output"], "content": text}


def lightpanda(job, folder):
    out = _program(os.path.join(folder, "lightpanda", "lightpanda"), ["fetch", "--dump", "markdown", "--block-private-networks", job["url"]])
    if not out.strip():
        sys.exit("Auf der Seite wurde nichts gefunden.")
    return {"content": out}


if __name__ == "__main__":
    tool, folder = sys.argv[1], sys.argv[2]
    sys.path.insert(0, folder)
    job = json.load(sys.stdin)
    sys.stdin_page = job.pop("page", "")
    print(json.dumps(globals()[tool.replace("-", "_")](job, folder)))
