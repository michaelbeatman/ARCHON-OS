"""Fuehrt ein schlankes Programm aus. Eigener Prozess: ``python -I slim_worker.py PROGRAMM ORDNER``, Auftrag als JSON auf stdin."""
import json
import os
import re
import subprocess
import sys
from typing import Any, Dict

Job = Dict[str, Any]


def _program(path: str, args: list, ok: tuple = (0,)) -> str:
    done = subprocess.run([path, *args], capture_output=True, text=True, errors="replace")
    if done.returncode not in ok:
        sys.exit(done.stderr or done.stdout or f"Fehlercode {done.returncode}")
    return done.stdout


def duckdb(job: Job, _folder: str) -> Job:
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


def ripgrep(job: Job, folder: str) -> Job:
    out = _program(os.path.join(folder, "bin", "rg"), ["--no-config", "--no-follow", "--line-number", "--max-count=200", "--max-columns=300",
                                  "-e", job["pattern"], "--", job["path"]], ok=(0, 1))
    return {"content": out or "Keine Treffer."}


def ast_grep(job: Job, folder: str) -> Job:
    args = ["run", f"--pattern={job['pattern']}"]
    if job.get("language"):
        args.append(f"--lang={job['language']}")
    out = _program(os.path.join(folder, "bin", "ast-grep"), [*args, "--", job["path"]], ok=(0, 1))
    return {"content": out or "Keine Treffer."}


def typst(job: Job, _folder: str) -> Job:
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


def trafilatura(job: Job, _folder: str) -> Job:
    import trafilatura as reader

    text = reader.extract(job["page"], url=job["url"], output_format="markdown", include_links=True)
    if not text:
        sys.exit("Auf der Seite wurde kein Haupttext gefunden.")
    return {"content": text}


def markitdown(job: Job, _folder: str) -> Job:
    from markitdown import MarkItDown

    text = MarkItDown(enable_plugins=False).convert_local(job["file"]).text_content.strip()
    if not text:
        sys.exit("In der Datei wurde kein Text gefunden.")
    with open(job["output"], "w", encoding="utf-8") as handle:
        handle.write(text)
    return {"markdown_path": job["output"], "content": text}


def lightpanda(job: Job, folder: str) -> Job:
    out = _program(os.path.join(folder, "lightpanda", "lightpanda"), ["fetch", "--dump", "markdown", "--block-private-networks", job["url"]])
    return _found(out)


def _found(out: str) -> Job:
    if not out.strip():
        sys.exit("Auf der Seite wurde nichts gefunden.")
    return {"content": out}


def obscura(job: Job, folder: str) -> Job:
    # Innere Netze sperrt Obscura selbst, solange --allow-private-network fehlt.
    page = _program(os.path.join(folder, "bin", "obscura"), ["fetch", "--dump", "markdown", job["url"]])
    # Eingebettete Bilder waeren nur viel Base64.
    return _found(re.sub(r"data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+", "data:…", page))


def agent_browser(job: Job, folder: str) -> Job:
    from urllib.parse import urlsplit

    host = urlsplit(job["url"]).hostname
    base = [os.path.join(folder, "bin", "agent-browser"), "--session", job["session"], "--engine", "obscura",
            "--executable-path", os.path.join(folder, "bin", "obscura"), "--allowed-domains", f"{host},*.{host}"]
    env = {**os.environ, "HOME": os.getcwd()}

    def call(*args: str) -> str:
        done = subprocess.run([*base, *args], capture_output=True, text=True, errors="replace", env=env, timeout=90)
        if done.returncode:
            sys.exit(done.stderr or done.stdout or f"Fehlercode {done.returncode}")
        return done.stdout

    try:
        call("open", job["url"])
        return _found(call("snapshot"))
    finally:
        subprocess.run([*base, "close"], capture_output=True, env=env, timeout=30)


def d2(job: Job, folder: str) -> Job:
    if "@" in job["source"] or "icon" in job["source"].lower():
        sys.exit("Importe (@) und Symbole (icon) aus dem Netz sind nicht erlaubt.")
    done = subprocess.run([os.path.join(folder, "bin", "d2"), "--bundle=false", "-", job["output"]],
                          input=job["source"], capture_output=True, text=True, errors="replace")
    if done.returncode:
        sys.exit(done.stderr)
    return {"file_path": job["output"], "content": f"Diagramm gespeichert.\n{job['output']}"}


def sculta(job: Job, program: str) -> Job:
    done = subprocess.run([program, "eval", "--no-fs", "--scene", "--out", job["output"], "--render", job["preview"], "-"],
                          input=job["source"], capture_output=True, text=True, errors="replace")
    if done.returncode or not os.path.isfile(job["output"]):
        sys.exit(done.stderr or done.stdout)
    return {"file_path": job["output"], "preview_path": job["preview"], "content": f"{done.stdout}\n{job['output']}"}


def clipen(job: Job, program: str) -> Job:
    # load, trace und font lesen beliebige Dateien.
    if re.search(r"\b(load|trace|font)\s*\(", job["source"]):
        sys.exit("load(), trace() und font() sind nicht erlaubt.")
    out = _program(program, ["eval", "-e", job["source"], "--svg", job["output"]])
    if not os.path.isfile(job["output"]):
        sys.exit(out or "Es ist keine Datei entstanden.")
    return {"file_path": job["output"], "content": f"Grafik gespeichert.\n{job['output']}"}


def qsv(job: Job, program: str) -> Job:
    # Nur Lesebefehle. Alles andere kann Dateien schreiben oder Programme starten.
    command, column = job["command"], job["column"]
    if command not in ("stats", "headers", "count", "frequency", "slice"):
        sys.exit("command ist stats, headers, count, frequency oder slice.")
    select = ["--select", column] if column and command == "frequency" else []
    return {"content": _program(program, [command, *select, "--", job["file"]])}


def rtk(job: Job, program: str) -> Job:
    command = job["command"]
    if command not in ("read", "ls", "json", "log"):
        sys.exit("command ist read, ls, json oder log.")
    return {"content": _program(program, [command, job["path"]])}


def llama_cpp(job: Job, program: str) -> Job:
    out = _program(program, ["-m", job["model"], "-no-cnv", "--no-display-prompt", "--simple-io",
                             "-n", str(max(1, min(job["tokens"], 4096))), "-p", job["prompt"]])
    return {"content": out.strip() or "(leere Antwort)"}


def whisper(job: Job, _folder: str) -> Job:
    import wave

    import numpy
    from pywhispercpp.model import Model

    wav = os.path.join(os.getcwd(), "whisper_eingabe.wav")
    done = subprocess.run(["ffmpeg", "-nostdin", "-y", "-v", "error", "-protocol_whitelist", "file,pipe", "-i", job["file"],
                           "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav], capture_output=True, text=True)
    if done.returncode:
        sys.exit(done.stderr)
    with wave.open(wav) as handle:
        audio = numpy.frombuffer(handle.readframes(handle.getnframes()), dtype=numpy.int16).astype(numpy.float32) / 32768
    os.unlink(wav)
    parts = Model(job["model"], redirect_whispercpp_logs_to=None).transcribe(audio, language=job["language"])
    return {"content": " ".join(p.text.strip() for p in parts).strip() or "(keine Sprache erkannt)"}


def piper(job: Job, _folder: str) -> Job:
    import wave

    from piper import PiperVoice

    with wave.open(job["output"], "wb") as handle:
        PiperVoice.load(job["model"]).synthesize_wav(job["text"], handle)
    return {"file_path": job["output"], "content": f"Sprachdatei gespeichert.\n{job['output']}"}


def officecli(job: Job, folder: str) -> Job:
    # Nur ansehen. Aendernde Befehle koennen Dateien von ausserhalb einbetten.
    if job["mode"] not in ("text", "outline", "stats", "issues", "annotated"):
        sys.exit("mode ist text, outline, stats, issues oder annotated.")
    os.environ["HOME"] = os.getcwd()
    return {"content": _program(os.path.join(folder, "bin", "officecli"), ["view", job["file"], job["mode"], "--max-lines", "2000"])}


def libvips(job: Job, _folder: str) -> Job:
    import pyvips

    if job["width"]:
        image = pyvips.Image.thumbnail(job["file"], job["width"], height=10_000_000, size="down")
    else:
        image = pyvips.Image.new_from_file(job["file"])
    image.write_to_file(job["output"])
    return {"file_path": job["output"], "content": f"Bild gespeichert ({image.width}x{image.height}).\n{job['output']}"}


def yt_dlp(job: Job, folder: str) -> Job:
    import glob
    import tempfile

    from yt_dlp import YoutubeDL

    with tempfile.TemporaryDirectory() as temp:
        options = {"skip_download": True, "noplaylist": True, "writesubtitles": True, "writeautomaticsub": True,
                   "subtitleslangs": [job["language"]], "subtitlesformat": "vtt", "quiet": True, "no_warnings": True,
                   "ignore_no_formats_error": True, "cachedir": False, "outtmpl": os.path.join(temp, "video")}
        with YoutubeDL(options) as loader:
            info = loader.extract_info(job["url"], download=True)
        subtitles = ""
        for name in glob.glob(os.path.join(temp, "*.vtt")):
            with open(name, encoding="utf-8") as handle:
                subtitles = _plain_subtitles(handle.read())
    head = "\n".join(f"{label}: {info.get(key)}" for label, key in (
        ("Titel", "title"), ("Kanal", "channel"), ("Datum", "upload_date"), ("Dauer in Sekunden", "duration")) if info.get(key))
    text = subtitles or "(keine Untertitel in dieser Sprache)"
    return {"content": f"{head}\n\nBeschreibung:\n{info.get('description') or ''}\n\nUntertitel:\n{text}"}


def _plain_subtitles(vtt: str) -> str:
    lines: list = []
    for raw in vtt.splitlines():
        line = re.sub(r"<[^>]+>", "", raw).strip()
        if not line or "-->" in line or line.startswith(("WEBVTT", "Kind:", "Language:", "NOTE")) or line.isdigit():
            continue
        if not lines or lines[-1] != line:
            lines.append(line)
    return "\n".join(lines)


def qpdf(job: Job, _folder: str) -> Job:
    import pikepdf

    action = job["action"]
    with pikepdf.open(job["file"], password=job["password"]) as pdf:
        if action == "info":
            return {"content": f"Seiten: {len(pdf.pages)}\nVerschlüsselt: {'ja' if pdf.is_encrypted else 'nein'}"}
        if action == "merge":
            with pikepdf.open(job["second"]) as other:
                pdf.pages.extend(other.pages)
                pdf.save(job["output"])
        elif action == "split":
            first, last = job["pages"]
            if last > len(pdf.pages):
                sys.exit(f"Die Datei hat nur {len(pdf.pages)} Seiten.")
            part = pikepdf.new()
            part.pages.extend(pdf.pages[first - 1:last])
            part.save(job["output"])
        else:
            pdf.save(job["output"])
    return {"file_path": job["output"], "content": f"PDF gespeichert.\n{job['output']}"}


def ocrmypdf(job: Job, _folder: str) -> Job:
    import ocrmypdf as ocr

    ocr.ocr(job["file"], job["output"], language=job["language"].split("+"), skip_text=True, sidecar=job["text"],
            progress_bar=False, use_threads=True, output_type="pdf")
    with open(job["text"], encoding="utf-8") as handle:
        text = handle.read().strip()
    return {"file_path": job["output"], "content": f"Durchsuchbares PDF gespeichert.\n{job['output']}\n\n{text}"}


def sqlite_vec(job: Job, _folder: str) -> Job:
    import sqlite3

    import sqlite_vec as vec

    os.makedirs(os.path.dirname(job["database"]), exist_ok=True)
    con = sqlite3.connect(job["database"])
    con.enable_load_extension(True)
    vec.load(con)
    con.enable_load_extension(False)
    con.execute("CREATE TABLE IF NOT EXISTS stuecke(id INTEGER PRIMARY KEY, path TEXT, text TEXT, model TEXT, vektor BLOB)")
    if job["action"] == "index":
        with con:
            # Der Ordner wird neu eingelesen, damit geloeschte Dateien nicht mehr gefunden werden.
            prefix = os.path.join(job["folder"], "")
            con.execute("DELETE FROM stuecke WHERE substr(path, 1, ?) = ?", (len(prefix), prefix))
            con.executemany("INSERT INTO stuecke(path, text, model, vektor) VALUES (?, ?, ?, ?)",
                            [(c["path"], c["text"], job["model"], vec.serialize_float32(v))
                             for c, v in zip(job["chunks"], job["vectors"])])
        return {"content": f"{len(job['chunks'])} Textstücke eingelesen."}
    query = vec.serialize_float32(job["vectors"][0])
    rows = con.execute(
        "SELECT path, text, vec_distance_cosine(vektor, ?) AS abstand FROM stuecke WHERE model = ? AND length(vektor) = ? "
        "ORDER BY abstand LIMIT ?", (query, job["model"], len(query), job["limit"])).fetchall()
    hits = "\n\n".join(f"[{distance:.3f}] {path}\n{text[:600]}" for path, text, distance in rows)
    return {"content": hits or "Nichts eingelesen. Zuerst mit action=index einen Ordner einlesen."}


def restic(job: Job, folder: str) -> Job:
    # Kein restore, forget oder prune: Der Baustein kann nichts loeschen und nichts ueberschreiben.
    commands = {"snapshots": ["snapshots", "--compact"], "check": ["check"], "init": ["init"],
                "backup": ["backup", "--", job.get("path", "")]}
    if job["action"] not in commands:
        sys.exit("action ist snapshots, backup, check oder init.")
    env = {**os.environ, "RESTIC_PASSWORD": job["password"]}
    done = subprocess.run([os.path.join(folder, "bin", "restic"), "--no-cache", "--repo", job["repository"], *commands[job["action"]]],
                          capture_output=True, text=True, errors="replace", env=env)
    if done.returncode:
        sys.exit(done.stderr or done.stdout)
    return {"content": done.stdout.strip() or "Fertig."}


def pandoc(job: Job, folder: str) -> Job:
    # --sandbox: Das Dokument kann weder Dateien nachladen noch ins Netz gehen.
    _program(os.path.join(folder, "pypandoc", "files", "pandoc"), [
        "--sandbox", "--standalone", f"--from={job['from']}", f"--to={job['to']}", "--output", job["output"], "--", job["file"]])
    text = ""
    if job["to"] not in ("docx", "odt"):
        with open(job["output"], encoding="utf-8") as handle:
            text = handle.read()
    return {"file_path": job["output"], "content": f"Dokument gespeichert.\n{job['output']}\n\n{text}"}


def gitleaks(job: Job, folder: str) -> Job:
    report = _program(os.path.join(folder, "bin", "gitleaks"), [
        "dir", "--no-banner", "--no-color", "--redact=100", "--exit-code=0", "--log-level=error",
        "--report-format=json", "--report-path=-", "--", job["path"]])
    # Nur Fundstelle und Art, nie der gefundene Wert selbst.
    hits = [f"{f['File']}:{f['StartLine']} {f['RuleID']}" for f in json.loads(report or "[]")]
    return {"content": "\n".join(hits[:500]) or "Keine Passwörter oder Schlüssel gefunden."}


def presidio(job: Job, folder: str) -> Job:
    import glob

    import tldextract

    # Ohne diese Zeile laedt die E-Mail-Erkennung eine Domainliste aus dem Netz.
    tldextract.extract = tldextract.TLDExtract(suffix_list_urls=())
    from presidio_analyzer import AnalyzerEngine, RecognizerRegistry
    from presidio_analyzer.nlp_engine import NlpEngineProvider
    from presidio_anonymizer import AnonymizerEngine

    models = glob.glob(os.path.join(folder, "de_core_news_md", "de_core_news_md-*"))
    if not models:
        sys.exit("Das deutsche Sprachmodell fehlt.")
    engine = NlpEngineProvider(nlp_configuration={
        "nlp_engine_name": "spacy", "models": [{"lang_code": "de", "model_name": models[0]}],
        "ner_model_configuration": {"model_to_presidio_entity_mapping": {
            "PER": "PERSON", "LOC": "LOCATION", "ORG": "ORGANIZATION"}, "labels_to_ignore": ["MISC"]}}).create_engine()
    registry = RecognizerRegistry(supported_languages=["de"])
    registry.load_predefined_recognizers(languages=["de"], nlp_engine=engine)
    text = job.get("text") or ""
    if job.get("file"):
        with open(job["file"], encoding="utf-8") as handle:
            text = handle.read()
    found = AnalyzerEngine(registry=registry, nlp_engine=engine, supported_languages=["de"]).analyze(
        text=text, language="de", score_threshold=0.35)
    masked = AnonymizerEngine().anonymize(text=text, analyzer_results=found)
    counts: Dict[str, int] = {}
    for item in masked.items:
        counts[item.entity_type] = counts.get(item.entity_type, 0) + 1
    with open(job["output"], "w", encoding="utf-8") as handle:
        handle.write(masked.text)
    summary = ", ".join(f"{k}: {v}" for k, v in sorted(counts.items())) or "nichts gefunden"
    return {"file_path": job["output"], "content": masked.text, "summary": summary}


if __name__ == "__main__":
    tool, folder = sys.argv[1], sys.argv[2]
    sys.path.insert(0, folder)
    job = json.load(sys.stdin)
    print(json.dumps(globals()[tool.replace("-", "_")](job, folder)))
