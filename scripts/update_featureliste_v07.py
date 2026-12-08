#!/usr/bin/env python3
"""
Aktualisiert docs/system/ARCHON_OS_FEATURELISTE_2026.docx auf v0.7.0 (Stand: Dezember 2026)
unter Beibehaltung aller Word-Formatvorlagen (Heading 1, Normal, Tabellenstile & TOC).
"""
import os
import re
import shutil
import sys

import docx

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCX_PATH = os.path.join(ROOT, "docs", "system", "ARCHON_OS_FEATURELISTE_2026.docx")
BACKUP_PATH = os.path.join(ROOT, "docs", "_archive", "ARCHON_OS_FEATURELISTE_2026_PRE_V07_BACKUP.docx")

TEXT_REPLACEMENTS = [
    (re.compile(r"\bv0\.[56]\.\d+(?:-rc\d+)?(?:\.\d+)?\b"), "v0.7.0"),
    (re.compile(r"\b11\.\s*November\s*2026\b"), "Dezember 2026"),
    (re.compile(r"\b0[78]\.\s*Dezember\s*2026\b"), "Dezember 2026"),
    (re.compile(r"\b55\s+(Methodik-Frameworks|Entscheidungs-Frameworks|Frameworks|Boardroom-Frameworks|Lösungs-Frameworks)\b"), r"80 \1"),
    (re.compile(r"\b(57|70|71)\s+(Spezialisten-Kader|Spezialisten|Deklarative Agenten-Profile|Agenten-Profile|Agenten|Profile)\b"), r"72 \2"),
]


def _clone_row_style_text(table, col_texts):
    """Fügt eine neue Zeile mit den Formatvorlagen der letzten Datenzeile an."""
    row = table.add_row()
    ref_row = table.rows[-2] if len(table.rows) >= 2 else table.rows[0]
    for ci, cell in enumerate(row.cells):
        text = col_texts[ci] if ci < len(col_texts) else ""
        cell.text = ""
        p = cell.paragraphs[0]
        ref_runs = ref_row.cells[ci].paragraphs[0].runs if ci < len(ref_row.cells) else []
        r = p.add_run(text)
        if ref_runs:
            r.font.name = ref_runs[0].font.name
            r.font.size = ref_runs[0].font.size
    return row


def main():
    if not os.path.exists(BACKUP_PATH):
        os.makedirs(os.path.dirname(BACKUP_PATH), exist_ok=True)
        shutil.copy2(DOCX_PATH, BACKUP_PATH)
        print(f"Backup angelegt: {BACKUP_PATH}")

    doc = docx.Document(DOCX_PATH)

    # 1. Run-basierte Ersetzungen über Absätze, Tabellen & Kopf-/Fußzeilen
    repl_count = 0

    def apply_repls(paragraphs):
        nonlocal repl_count
        for p in paragraphs:
            for r in p.runs:
                if not r.text:
                    continue
                nt = r.text
                for pat, rep in TEXT_REPLACEMENTS:
                    nt = pat.sub(rep, nt)
                if nt != r.text:
                    r.text = nt
                    repl_count += 1

    apply_repls(doc.paragraphs)
    for tbl in doc.tables:
        for row in tbl.rows:
            for cell in row.cells:
                apply_repls(cell.paragraphs)
    for sec in doc.sections:
        apply_repls(sec.header.paragraphs)
        apply_repls(sec.footer.paragraphs)

    # Überschrift 1 & 19 explizit auf v0.7.0 bereinigen
    for p in doc.paragraphs:
        if "Architektur-, Security- & Deployment-Features" in p.text:
            p.text = "19. Architektur-, Security- & Deployment-Features (v0.5.0 – v0.7.0)"
        elif "Versionsstand & Release-Übersicht" in p.text:
            p.text = "1. Versionsstand & Release-Übersicht (v0.7.0)"

    # 2. Tabelle 0 (Release-Historie): v0.7.0 / v0.6.9 Zeile ergänzen (idempotent)
    t0 = doc.tables[0]
    t0_txt = "\n".join(c.text for r in t0.rows for c in r.cells)
    if "Hardware Agent Authenticator" not in t0_txt:
        _clone_row_style_text(
            t0,
            [
                "v0.6.9 / v0.7.0",
                "React 19 Core & Hardened",
                "Native React-19-UI (/app/*), visueller Workflow Matrix-Canvas & Preset-Browser, "
                "Interaktiver Org-Flowchart-Baum & Budgets/Concurrency, Token Guard Budget-Kontrolle, "
                "80 AI-Boardroom Frameworks + Pre-Mortem War-Room, M66 Hardware Agent Authenticator (FIDO2 USB & NFC), "
                "3 konsolidierte SQLite WAL-DBs (ops/business/memory.db) & Runtime-Lockfile (archon-tools.lock).",
            ],
        )
        print("  [ADDED] Release-Zeile v0.6.9 / v0.7.0 in Tabelle 0")

    # 3. Tabelle 1 (UI Views): Neue Ansichten ergänzen (idempotent)
    t1 = doc.tables[1]
    t1_txt = "\n".join(c.text for r in t1.rows for c in r.cells)
    if "Visueller Workflow Matrix-Canvas" not in t1_txt:
        _clone_row_style_text(
            t1,
            [
                "21. Ansicht: Visueller Workflow Matrix-Canvas & Preset-Browser (Multi-Agent DAG)\n"
                "Nutzen: Drag-&-Drop Baustein-Editor (7 Kategorien inkl. Agent, Parallel/Fan-Out, HITL-Gate, "
                "Boardroom & Research Lab), Port-Verknüpfung, Inspector mit Cron/Watchdog-Triggern sowie "
                "Kategorie-Ordner-Modal mit Suche, Stations-Vorschau und n8n-JSON-Import.",
            ],
        )
        _clone_row_style_text(
            t1,
            [
                "22. Ansicht: Token Guard Budget-Kontrolle & Organisations-Concurrency\n"
                "Nutzen: Rollen-spezifische Tages-/Monatslimits (Tokens & EUR) mit verbindlichem Hard-Cap, "
                "Auto-Pause bei Überschreitung und globalem Asyncio-Semaphore Concurrency-Throttle (1–20 Tasks) "
                "sowohl in Organisation als auch direkt im Token Guard.",
            ],
        )
        print("  [ADDED] UI-Views 21 & 22 in Tabelle 1")

    # 4. Tabelle 18 (Architektur & Security Features): neue v0.6.9/v0.7.0 Meilensteine ergänzen (idempotent)
    t18 = doc.tables[18]
    t18_txt = "\n".join(c.text for r in t18.rows for c in r.cells)
    new_features = [
        (
            "Hardware Agent Authenticator (M66)",
            "FIDO2/WebAuthn USB-C & NFC Hardware-Key-Signierung für destruktive Tool-Calls, Zahlungsfreigaben, "
            "Policy-Overrides und Break-Glass-Recovery inkl. Session-Actor-Bindung & Dynamic Linking.",
        ),
        (
            "Tool-Lockfile & Dry-Run Allowlist (M116/M137)",
            "Fail-Closed Runtime-Verifikation gegen archon-tools.lock (LF-normalisierte SHA-256 + HMAC), "
            "strikte Read-Only-Allowlist im Dry-Run-Modus und Fail-Closed OpenBao/Vault Secret-Resolution.",
        ),
        (
            "3-DB SQLite WAL-Konsolidierung",
            "Konsolidierung von 28 Einzel-DBs auf 3 transaktionale WAL-Datenbanken (ops.db, business.db, memory.db) "
            "inkl. Litestream-Replikation und mandantenfähiger Isolation.",
        ),
        (
            "AI-Boardroom Pre-Mortem War-Room",
            "Adversarial Stresstest vor Freigaben durch 3 gegnerische Rollen (Kritischer Großkunde, Offensiver Pentester, "
            "Compliance-Auditor) mit fail-closed HITL-Blockade bei hohem Risiko.",
        ),
    ]
    added_f = 0
    for feat_name, feat_desc in new_features:
        if feat_name not in t18_txt:
            _clone_row_style_text(t18, [feat_name, feat_desc])
            added_f += 1
    if added_f:
        print(f"  [ADDED] {added_f} Feature-Zeilen in Tabelle 18")

    doc.save(DOCX_PATH)
    print(f"Featureliste gespeichert: {DOCX_PATH} (Text-Runs aktualisiert: {repl_count})")


if __name__ == "__main__":
    main()
