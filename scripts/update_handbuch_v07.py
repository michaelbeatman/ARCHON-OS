#!/usr/bin/env python3
"""
Aktualisiert docs/system/ARCHON_OS_SYSTEM_HANDBUCH_2026.docx auf v0.7.0
streng nach den Regeln in docs/system/MANUAL_TRANSLATION_GUIDE.md:
- Behält alle Word-Formatvorlagen (Heading 1..3, Normal 10 pt, List Bullet, Tabellen 9.5 pt)
  und das automatische TOC-Feld vollständig intakt.
- Fügt keine erzwungenen Seitenumbrüche pro Überschrift ein.
- Ersetzt eingebettete Screenshots an den passenden Kapiteln mit identischer Bildbreite (6.4 in)
  durch frisch erfasste React-19-UI Demo-Screenshots (docs/system/screenshots_v07/*.png).
- Ergänzt neue v0.7.0-Unterkapitel (Workflows & Preset-Browser, Token Guard Budget-Kontrolle,
  Hardware Agent Authenticator M66, Governance Hardening M115-M138) und aktualisiert
  Kennzahlen (72 Profile, 80 Boardroom-Frameworks, v0.7.0).
"""
import os
import re
import shutil
import sys

import docx
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.shared import Inches, Pt

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCX_PATH = os.path.join(ROOT, "docs", "system", "ARCHON_OS_SYSTEM_HANDBUCH_2026.docx")
BACKUP_PATH = os.path.join(ROOT, "docs", "_archive", "ARCHON_OS_SYSTEM_HANDBUCH_2026_PRE_V07_BACKUP.docx")
SHOTS_DIR = os.path.join(ROOT, "docs", "system", "screenshots_v07")
MD_PATH = os.path.join(ROOT, "docs", "SYSTEM_HANDBUCH.md")

# Mapping: (Substring in H1, Substring in H2) -> Screenshot-Datei in screenshots_v07/
SCREENSHOT_MAP = [
    ("1. Operations", "1.1 Mission Control", "02_operations_projects.png"),
    ("1. Operations", "1.2 Kanban", "03_operations_kanban.png"),
    ("1. Operations", "1.3 Organisation", "04_operations_org_flowchart.png"),
    ("2. Posteingang", "2.1 Übersicht", "08_inbox_overview.png"),
    ("3. Agenten-Kader", "", "09_kader_overview.png"),
    ("3. Agenten-Kader", "3.1 Übersicht", "09_kader_overview.png"),
    ("4. Showroom", "", "10_showroom_explorer.png"),
    ("4. Showroom", "4.1 Explorer", "10_showroom_explorer.png"),
    ("5. Internet-Watchdog", "5.1 Radar", "11_watchdog_radar.png"),
    ("6. Research Lab", "", "12_research_lab.png"),
    ("6. Research Lab", "6.1 Labor", "12_research_lab.png"),
    ("7. Zentralbibliothek", "", "13_library_rag.png"),
    ("7. Zentralbibliothek", "7.1 RAG", "13_library_rag.png"),
    ("8. Decision Engine", "", "14b_boardroom_debate.png"),
    ("8. Decision Engine", "8.1 Übersicht", "14b_boardroom_debate.png"),
    ("8. Decision Engine", "8.2 Debatte", "14b_boardroom_debate.png"),
    ("10. Artikel & Leistungen", "10.1", "16_items_catalog.png"),
    ("11. Vorgänge & Verträge", "11.1", "17_erp_vorgaenge.png"),
    ("12. Rechnungswesen", "12.1", "18_finance_belege.png"),
    ("14. Approval-Policies", "14.1", "20_approval_policies.png"),
    ("15. Token Guard", "15.1 Übersicht", "21_tokenguard_overview.png"),
    ("15. Token Guard", "15.2 Sessions", "22_tokenguard_budgets.png"),
    ("15. Token Guard", "15.3 Drosselung", "23_tokenguard_limits.png"),
    ("16. Telemetrie & Logs", "", "25_telemetry_logs.png"),
    ("16. Telemetrie & Logs", "16.1 Container", "25_telemetry_logs.png"),
]

# Text-Ersetzungen in Runs (bewahrt Formatierung!)
TEXT_REPLACEMENTS = [
    (re.compile(r"\bv0\.[56]\.\d+(?:-rc\d+)?(?:\.\d+)?\b"), "v0.7.0"),
    (re.compile(r"\b11\.\s*November\s*2026\b"), "Dezember 2026"),
    (re.compile(r"\b0[78]\.\s*Dezember\s*2026\b"), "Dezember 2026"),
    (re.compile(r"\b55\s+(Entscheidungs-Frameworks|Frameworks|Boardroom-Frameworks)\b"), r"80 \1"),
    (re.compile(r"\b(57|71)\s+(Spezialisten|Agenten-Profile|Agenten|Profile)\b"), r"72 \2"),
]


def replace_paragraph_image(paragraph, img_path: str, width_in: float = 6.4) -> bool:
    """Ersetzt das eingebettete Bild in einem Absatz unter Beibehaltung von Zentrierung & Breite."""
    if not os.path.exists(img_path):
        return False
    # Entferne vorhandene Runs im Bild-Absatz
    for child in list(paragraph._element):
        if child.tag.endswith("}r"):
            paragraph._element.remove(child)
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(4)
    paragraph.paragraph_format.space_after = Pt(8)
    run = paragraph.add_run()
    run.add_picture(img_path, width=Inches(width_in))
    return True


def insert_paragraph_after(ref_p, text: str, style: str = "Normal"):
    """Fügt einen neuen Absatz direkt nach ref_p ein (ohne Styles zu brechen)."""
    new_p_el = OxmlElement("w:p")
    ref_p._p.addnext(new_p_el)
    from docx.text.paragraph import Paragraph
    new_p = Paragraph(new_p_el, ref_p._parent)
    if style:
        try:
            new_p.style = style
        except KeyError:
            pass
    if text:
        new_p.add_run(text)
    return new_p


def insert_image_after(ref_p, img_path: str, caption: str, width_in: float = 6.4):
    """Fügt Bild-Absatz + Bildunterschrift nach ref_p ein."""
    p_img = insert_paragraph_after(ref_p, "", style="Normal")
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.paragraph_format.space_before = Pt(4)
    p_img.paragraph_format.space_after = Pt(4)
    p_img.add_run().add_picture(img_path, width=Inches(width_in))
    p_cap = insert_paragraph_after(p_img, caption, style="Normal")
    p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for r in p_cap.runs:
        r.italic = True
        r.font.size = Pt(9)
    return p_cap


def update_docx():
    if os.path.exists(BACKUP_PATH):
        shutil.copy2(BACKUP_PATH, DOCX_PATH)
    else:
        os.makedirs(os.path.dirname(BACKUP_PATH), exist_ok=True)
        shutil.copy2(DOCX_PATH, BACKUP_PATH)
        print(f"Backup angelegt: {BACKUP_PATH}")

    doc = docx.Document(DOCX_PATH)

    # 1. Text-Ersetzungen in allen Absätzen & Tabellen (Run-basiert)
    repl_count = 0
    def apply_repls(paragraphs):
        nonlocal repl_count
        for p in paragraphs:
            for r in p.runs:
                if not r.text:
                    continue
                new_t = r.text
                for pat, rep in TEXT_REPLACEMENTS:
                    new_t = pat.sub(rep, new_t)
                if new_t != r.text:
                    r.text = new_t
                    repl_count += 1

    apply_repls(doc.paragraphs)
    for tbl in doc.tables:
        for row in tbl.rows:
            for cell in row.cells:
                apply_repls(cell.paragraphs)
    for sec in doc.sections:
        apply_repls(sec.header.paragraphs)
        apply_repls(sec.footer.paragraphs)
    # Fallback falls Datum über mehrere Runs gesplittet ist
    for p in doc.paragraphs:
        for old_d in ("11. November 2026", "08. Dezember 2026", "07. Dezember 2026"):
            if old_d in p.text:
                p.text = p.text.replace(old_d, "Dezember 2026")
                repl_count += 1
    print(f"Text-Runs auf v0.7.0 / Dezember 2026 / 72 Profile / 80 Frameworks aktualisiert: {repl_count}")

    # 2. Bestehende Screenshots durch neue Demo-Screenshots ersetzen
    cur_h1, cur_h2 = "", ""
    replaced_imgs = 0
    used_keys = set()
    for p in doc.paragraphs:
        st = p.style.name if p.style is not None else ""
        if p.style is not None and p.style.name == "Heading 1" and p.text.strip():
            cur_h1 = p.text.strip()
            cur_h2 = ""
        elif st == "Heading 2" and p.text.strip():
            cur_h2 = p.text.strip()

        has_blip = bool(p._element.findall(".//{http://schemas.openxmlformats.org/drawingml/2006/main}blip"))
        if not has_blip:
            continue

        for h1_sub, h2_sub, shot_name in SCREENSHOT_MAP:
            if h1_sub in cur_h1 and ((h2_sub == "" and cur_h2 == "") or (h2_sub != "" and h2_sub in cur_h2)):
                key = (h1_sub, h2_sub)
                if key in used_keys:
                    continue
                img_path = os.path.join(SHOTS_DIR, shot_name)
                if os.path.exists(img_path) and replace_paragraph_image(p, img_path, 6.4):
                    replaced_imgs += 1
                    used_keys.add(key)
                    print(f"  [IMG REPLACED] {cur_h1[:30]} / {cur_h2[:25]} -> {shot_name}")
                break

    print(f"Ersetzte Screenshots im Master-Word: {replaced_imgs}")

    # 3. Neue v0.7.0-Unterkapitel idempotent in exakter Topbar-Reihenfolge einfügen
    paras = doc.paragraphs

    # 3a-pre. Master Chat (1.1b) direkt vor 1.2 Kanban
    if "1.1b Master Chat (Master Console)" not in "\n".join(p.text for p in paras):
        anchor = None
        for idx, p in enumerate(paras):
            if p.style is not None and p.style.name == "Heading 2" and "1.2 Kanban" in p.text and idx > 0:
                anchor = paras[idx - 1]
                break
        if anchor is not None:
            p = insert_paragraph_after(anchor, "1.1b Master Chat (Master Console)", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Der Master Chat ist die zentrale Dialog- und Direktinteraktions-Konsole für alle 72 Spezialisten. "
                "Über die Kopfzeile lassen sich Agent, Session, SOUL-Stufe (Standard ~3k / Pro ~6,8k / Full-SOUL), "
                "Direkt-/Missions-Modus sowie Provider, Modell und Reasoning-Tiefe (inkl. Prompt-Studio-Anbindung) umschalten.",
            )
            mc_shot = os.path.join(SHOTS_DIR, "02b_operations_masterchat.png")
            if os.path.exists(mc_shot):
                p = insert_image_after(p, mc_shot, "Abb.: Operations — Reiter „Master Chat“ (Master Console mit 3-Stufen-SOUL & Provider-Routing)")
            print("  [ADDED] Kapitel 1.1b Master Chat")

    # 3a00. Organisation -> Kompakte Team-Karten (04b_operations_org_teams.png)
    paras = doc.paragraphs
    all_text = "\n".join(p.text for p in paras)

    # 3a00. Organisation -> Kompakte Team-Karten (04b_operations_org_teams.png)
    if "Kompakte Team-Karten (72 Spezialisten nach Fachdomänen)" not in all_text:
        anchor = None
        for idx, p in enumerate(paras):
            if p.style is not None and p.style.name == "Heading 2" and ("1.3a Budgets" in p.text or "1.3b Visuelle" in p.text or "1.4 n8n" in p.text) and idx > 0:
                anchor = paras[idx - 1]
                break
        if anchor is not None:
            p = insert_paragraph_after(anchor, "1.3.1 Kompakte Team-Karten (72 Spezialisten nach Fachdomänen)", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Neben dem interaktiven Flowchart-Baum bietet die Organisations-Ansicht den Umschalter auf „Kompakte Team-Karten“. "
                "Alle 72 Spezialisten werden nach Fachbereichen und Tier-Stufen gruppiert, inklusive Live-Status, offener Aufgaben "
                "und direktem Budget-Indikator pro Rolle.",
            )
            teams_shot = os.path.join(SHOTS_DIR, "04b_operations_org_teams.png")
            if os.path.exists(teams_shot):
                p = insert_image_after(p, teams_shot, "Abb.: Organisation — Kompakte Team-Karten über alle 72 Spezialisten nach Fachdomänen (v0.7.0)")
            print("  [ADDED] Kapitel 1.3.1 Kompakte Team-Karten")

    # 3a01. Organisation -> Projekt-Zentrale & Output-Economics (05b_operations_org_projects.png)
    paras = doc.paragraphs
    all_text = "\n".join(p.text for p in paras)
    if "Projekt-Zentrale & Output-Economics" not in all_text:
        anchor = None
        for idx, p in enumerate(paras):
            if p.style is not None and p.style.name == "Heading 2" and ("1.3b Visuelle" in p.text or "1.4 n8n" in p.text) and idx > 0:
                anchor = paras[idx - 1]
                break
        if anchor is not None:
            p = insert_paragraph_after(anchor, "1.3.2 Projekt-Zentrale & Output-Economics", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Der dritte Organisations-Reiter „Projekt-Zentrale“ bündelt sämtliche laufenden und abgeschlossenen Projekte "
                "mit Fortschrittsbalken, zuständigem Lead-Agenten, Output-Economics-Kennzahlen (abgeschlossene Tasks, Tokens, "
                "geschätzte vs. tatsächliche Kosten) sowie direkter Datei- und Berichtsvorschau.",
            )
            proj_shot = os.path.join(SHOTS_DIR, "05b_operations_org_projects.png")
            if os.path.exists(proj_shot):
                p = insert_image_after(p, proj_shot, "Abb.: Organisation — Reiter „Projekt-Zentrale“ mit Output-Economics und Projekt-Karten (v0.7.0)")
            print("  [ADDED] Kapitel 1.3.2 Projekt-Zentrale & Output-Economics")

    # 3a0. Organisation -> Budgets & Concurrency (05_operations_org_budgets.png)
    paras = doc.paragraphs
    all_text = "\n".join(p.text for p in paras)
    if "1.3a Budgets & Concurrency (Organisations-Budgetkontrolle)" not in all_text:
        anchor = None
        for idx, p in enumerate(paras):
            if p.style is not None and p.style.name == "Heading 2" and ("1.3b Visuelle Workflows" in p.text or "1.4 n8n" in p.text) and idx > 0:
                anchor = paras[idx - 1]
                break
        if anchor is not None:
            p = insert_paragraph_after(anchor, "1.3a Budgets & Concurrency (Organisations-Budgetkontrolle)", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Direkt neben dem interaktiven Organigramm steuert der Reiter „Budgets & Concurrency“ die "
                "Budget-Grenzen pro Agenten-Rolle (tägliches Token-Kontingent, Tages- und Monats-Kostenlimit in EUR "
                "mit verbindlichem Hard-Cap und Auto-Pause) sowie den globalen Asyncio-Semaphore-Concurrency-Throttle "
                "(1–20 parallele Tasks). Dieselbe Budget-Kontrolle steht zusätzlich als eigener Reiter direkt im Token Guard bereit.",
            )
            org_b_shot = os.path.join(SHOTS_DIR, "05_operations_org_budgets.png")
            if os.path.exists(org_b_shot):
                p = insert_image_after(p, org_b_shot, "Abb.: Organisation — Reiter „Budgets & Concurrency“ mit Rollen-Budgets und Concurrency-Throttle (v0.7.0)")
            print("  [ADDED] Kapitel 1.3a Budgets & Concurrency in Organisation")

    # 3a. Visuelle Workflows & Preset-Browser unter Kapitel 1 (vor 1.4 n8n)
    paras = doc.paragraphs
    all_text = "\n".join(p.text for p in paras)
    if "Visuelle Workflows & Preset-Browser (Matrix-Canvas)" not in all_text:
        anchor = None
        for idx, p in enumerate(paras):
            if p.style is not None and p.style.name == "Heading 2" and "1.4 n8n" in p.text and idx > 0:
                anchor = paras[idx - 1]
                break
        if anchor is not None:
            p = insert_paragraph_after(anchor, "1.3b Visuelle Workflows & Preset-Browser (Matrix-Canvas)", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Ab v0.7.0 bietet Archon OS einen nativen visuellen Matrix-Canvas-Editor für mehrstufige Multi-Agent-DAGs. "
                "Über die Baustein-Palette (7 Kategorien inkl. Agent, Parallel/Fan-Out, HITL-Gate, AI-Boardroom und Research Lab) "
                "werden Abläufe per Drag-and-Drop zusammengestellt, über Ports verknüpft und im rechten Inspector mit Prompts, "
                "Tools, Cron-Zeitplänen und Watchdog-Triggern konfiguriert.",
            )
            wf_shot = os.path.join(SHOTS_DIR, "06_operations_workflows_canvas.png")
            if os.path.exists(wf_shot):
                p = insert_image_after(p, wf_shot, "Abb.: Visueller Workflow Matrix-Canvas-Editor mit Baustein-Palette und Inspector (v0.7.0)")
            p = insert_paragraph_after(
                p,
                "Über die Schaltfläche „Öffnen“ startet der strukturierte Preset-Browser als Modal mit Ordnerbaum nach Fachbereichen, "
                "Volltextsuche, Kategorie-Filter, rechter Stations-Vorschau sowie direktem n8n-JSON-Import.",
            )
            modal_shot = os.path.join(SHOTS_DIR, "07_operations_workflows_preset_modal.png")
            if os.path.exists(modal_shot):
                p = insert_image_after(p, modal_shot, "Abb.: Workflow Preset-Browser-Modal mit Kategorien, Stations-Vorschau und n8n-Import")
            print("  [ADDED] Kapitel 1.3b Visuelle Workflows & Preset-Browser")

    # 3a-post. Kalender (1.4b) & Usecases (1.4c) direkt NACH 1.4 n8n Automatisierung und VOR 1.5 Kommunikation
    paras = doc.paragraphs
    if "1.4b Operations-Kalender" not in "\n".join(p.text for p in paras):
        anchor = None
        for idx, p in enumerate(paras):
            if p.style is not None and p.style.name == "Heading 2" and "1.5 Kommunikation" in p.text and idx > 0:
                anchor = paras[idx - 1]
                break
        if anchor is not None:
            p = insert_paragraph_after(anchor, "1.4b Operations-Kalender (Termine, Fokusblöcke & Cron-Sync)", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Direkt nach der n8n-Automatisierung folgt in der Operations-Leiste der Operations-Kalender. "
                "Er bündelt eigene Termine, Kanban-Fristen, Workflow-Läufe, n8n-Crons, ERP-Fälligkeiten sowie externe "
                "ICS-/CalDAV-/Google- und Outlook-Feeds in Monats- und Listenansicht inklusive Quick-Add und Fokuszeit-Finder.",
            )
            cal_shot = os.path.join(SHOTS_DIR, "07b_operations_calendar.png")
            if os.path.exists(cal_shot):
                p = insert_image_after(p, cal_shot, "Abb.: Operations — Reiter „Kalender“ mit Ebenen-Filter, Fokuszeit-Finder & Cron-Terminen")
            p = insert_paragraph_after(p, "1.4c Usecase-Katalog (Hermes-Belege & Workflow-Starter)", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Der Usecase-Katalog (letzter Hauptreiter vor Sync) verwaltet kuratierte Automatisierungs-Use-Cases, "
                "Scout-Shortlists, Quellen und Qualitätsbewertungen mit direktem Übergang in den visuellen Workflow-Editor.",
            )
            uc_shot = os.path.join(SHOTS_DIR, "07c_operations_usecases.png")
            if os.path.exists(uc_shot):
                p = insert_image_after(p, uc_shot, "Abb.: Operations — Reiter „Usecases“ (Hermes Usecase-Katalog mit Quellen & Shortlist)")
            print("  [ADDED] Kapitel 1.4b Kalender & 1.4c Usecases nach 1.4 n8n")

    # 3a-plugins. Plugins & Erweiterungs-Zentrale direkt vor 14.1 Finanzen
    paras = doc.paragraphs
    if "14.0 Plugins & Modul-Zentrale" not in "\n".join(p.text for p in paras):
        anchor = None
        for idx, p in enumerate(paras):
            if p.style is not None and p.style.name == "Heading 2" and "14.1 Finanzen" in p.text and idx > 0:
                anchor = paras[idx - 1]
                break
        if anchor is not None:
            p = insert_paragraph_after(anchor, "14.0 Plugins & Modul-Zentrale (Säule 4: Infrastruktur & Governance)", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Die Plugin- und Modul-Zentrale listet alle aktiven Core- und Erweiterungs-Module nach Fachgebieten "
                "(Governance & FinOps, Security & Compliance, Infrastruktur) und erlaubt das gezielte Aktivieren und Prüfen "
                "der kryptografisch in archon-tools.lock verankerten Manifeste.",
            )
            pl_shot = os.path.join(SHOTS_DIR, "19_plugins_catalog.png")
            if os.path.exists(pl_shot):
                p = insert_image_after(p, pl_shot, "Abb.: Infrastruktur & Governance — „Plugins“ (Erweiterungen & Modul-Zentrale)")
            print("  [ADDED] Kapitel 14.0 Plugins & Modul-Zentrale")

    # 3b. Token Guard — Budget-Kontrolle & Erweiterungen unter Kapitel 15
    paras = doc.paragraphs
    if "15.4 Budget-Kontrolle (Rollen-Budgets & Concurrency)" not in "\n".join(p.text for p in paras):
        anchor = None
        for idx, p in enumerate(paras):
            if p.style is not None and p.style.name == "Heading 1" and "16. Telemetrie" in p.text and idx > 0:
                anchor = paras[idx - 1]
                break
        if anchor is not None:
            p = insert_paragraph_after(anchor, "15.4 Budget-Kontrolle (Rollen-Budgets & Concurrency)", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Die Budget-Kontrolle steht ab v0.7.0 sowohl in der Organisations-Ansicht als auch als eigener Reiter direkt im Token Guard bereit. "
                "Administratoren definieren pro Agenten-Rolle tägliche Token-Kontingente, Tages- und Monats-Kostenlimits (EUR) mit verbindlichem Hard-Cap "
                "sowie den globalen Asyncio-Semaphore-Concurrency-Throttle (1–20 parallele Tasks).",
            )
            tg_shot = os.path.join(SHOTS_DIR, "22_tokenguard_budgets.png")
            if os.path.exists(tg_shot):
                p = insert_image_after(p, tg_shot, "Abb.: Token Guard — Reiter „Budget-Kontrolle“ mit Rollen-Budgets und Concurrency-Throttle (v0.7.0)")
            print("  [ADDED] Kapitel 15.4 Budget-Kontrolle im Token Guard")

    # 3b2. Token Guard — Erweiterungen & Module (24_tokenguard_plugins.png)
    paras = doc.paragraphs
    if "15.5 Erweiterungen & Module (Token Guard Plugins)" not in "\n".join(p.text for p in paras):
        anchor = None
        for idx, p in enumerate(paras):
            if p.style is not None and p.style.name == "Heading 1" and "16. Telemetrie" in p.text and idx > 0:
                anchor = paras[idx - 1]
                break
        if anchor is not None:
            p = insert_paragraph_after(anchor, "15.5 Erweiterungen & Module (Token Guard Plugins)", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Im Reiter „Erweiterungen & Module“ werden Schutz- und Effizienz-Plugins wie der Schleifen- & Endlos-Wächter, "
                "der semantische Prompt-Cache, der Zero-Egress Privacy Filter und die Atomic BudgetBank zentral aktiviert und konfiguriert.",
            )
            tg_p_shot = os.path.join(SHOTS_DIR, "24_tokenguard_plugins.png")
            if os.path.exists(tg_p_shot):
                p = insert_image_after(p, tg_p_shot, "Abb.: Token Guard — Reiter „Erweiterungen & Module“ (v0.7.0)")
            print("  [ADDED] Kapitel 15.5 Erweiterungen & Module im Token Guard")

    # 3c. Hardware Agent Authenticator (M66) & Governance Hardening (M115-M138) unter Kapitel 17.5
    paras = doc.paragraphs
    if "Hardware Agent Authenticator (M66 — FIDO2/WebAuthn USB & NFC)" not in "\n".join(p.text for p in paras):
        anchor = None
        for idx, p in enumerate(paras):
            if p.style is not None and p.style.name == "Heading 2" and "17.6 Methodiken" in p.text and idx > 0:
                anchor = paras[idx - 1]
                break
        if anchor is not None:
            p = insert_paragraph_after(anchor, "17.5b Hardware Agent Authenticator (M66 — FIDO2/WebAuthn USB & NFC) & Governance-Härtung", style="Heading 2")
            p = insert_paragraph_after(
                p,
                "Mit Meilenstein M66 sichert Archon OS kritische Agenten-Aktionen (destruktive Tool-Calls, Zahlungsfreigaben, Policy-Overrides und Break-Glass-Recovery) "
                "über physische FIDO2/WebAuthn-Sicherheitsschlüssel (USB-C & NFC, z. B. YubiKey 5C NFC) mit Session-Actor-Bindung ab. "
                "Zusätzlich erzwingt die Tool-Runtime zur Laufzeit eine Fail-Closed-Prüfung gegen die kryptografische Lock-Datei archon-tools.lock (M116), "
                "eine strikte Read-Only-Allowlist im Dry-Run-Modus sowie Fail-Closed-Secret-Resolution bei OpenBao/Vault.",
            )
            print("  [ADDED] Kapitel 17.5b Hardware Agent Authenticator (M66) & Governance-Härtung")

    doc.save(DOCX_PATH)
    print(f"Master-Handbuch gespeichert: {DOCX_PATH}")


def update_markdown():
    if not os.path.exists(MD_PATH):
        return
    with open(MD_PATH, "r", encoding="utf-8") as f:
        text = f.read()
    text = text.replace("v0.6.9", "v0.7.0")
    text = text.replace("Stand:** 07. Dezember 2026", "Stand:** 08. Dezember 2026")
    text = text.replace("Alle 57 Spezialisten", "Alle 72 Spezialisten")
    with open(MD_PATH, "w", encoding="utf-8") as f:
        f.write(text)
    print(f"Markdown-Handbuch synchronisiert: {MD_PATH}")


if __name__ == "__main__":
    update_docx()
