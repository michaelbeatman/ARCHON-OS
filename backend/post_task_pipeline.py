"""
backend/post_task_pipeline.py
Zentraler Post-Task Hook für Archon OS & Paperclip & Obsidian & Hermes:
1. Projektordner-Struktur (01_Zwischenberichte, 02_Medien, 03_Endprodukte) in Obsidian & Showroom
2. Rückkopplung in die Personalakte des Agenten (Tasks completed, Tabellen-Historie)
3. Automatische Self-Improvement-Schleife (LocalMemoryBridge Learning-Extraktion)
4. Paperclip-Disposition (Status completed / in_review, issue_work_products)
5. E-Mail-Benachrichtigung (Natives SMTP via settings)
"""

import datetime
import json
import logging
import os
import re
import smtplib
import sqlite3
import sys
import time
from email.mime.application import MIMEApplication
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# Basispfade
BASE_DIR = Path(__file__).resolve().parent.parent

def get_vault_root() -> Path:
    """Physische Vault-Wurzel — NIE ein Schreibziel ohne Mandanten-Segment."""
    from backend.tenant_context import resolve_vault_root
    return Path(resolve_vault_root())


def get_vault_dir() -> Path:
    """F0/D03-HIGH: EIN tenant-bewusster Resolver für alle Artefakt-Schreiber.

    Die Pfadlogik liegt in ``backend.tenant_context.resolve_vault_dir`` und ist
    damit identisch mit der Vault-API. Ein Fehler ist hart (kein Root-Fallback).
    """
    from backend.tenant_context import resolve_vault_dir
    return Path(resolve_vault_dir())

def _fm(value: Any) -> str:
    """R3-03-03: YAML-Scalar gequotet (json.dumps) — keine Frontmatter-Injektion."""
    return json.dumps(str(value), ensure_ascii=False)


def _write_vault_text(path: Path, content: str) -> None:
    """R3-03-03: EIN Vault-Schreiber mit vault_write-Lock + os.replace.

    Die Implementierung liegt in local_memory_bridge (ebenfalls R3/F2-Besitz),
    damit Pipeline und Memory-Bridge denselben Lock und dieselbe
    Konflikt-/Durabilitaetslogik nutzen.
    """
    from local_memory_bridge import _atomic_write_text

    _atomic_write_text(str(path), content)


def get_hermes_dir() -> Path:
    for cand in [Path("/opt/data"), Path(os.environ.get("USERPROFILE", os.path.expanduser("~"))) / ".hermes"]:
        if cand.exists():
            return cand
    return Path("/opt/data")

VAULT_DIR = get_vault_root()  # Wurzel (Legacy-Konstante); Schreiber nutzen get_vault_dir()
HERMES_DIR = get_hermes_dir()

# LocalMemoryBridge importieren
try:
    from local_memory_bridge import LocalMemoryBridge
except ImportError:
    if str(BASE_DIR) not in sys.path:
        sys.path.insert(0, str(BASE_DIR))
    from local_memory_bridge import LocalMemoryBridge


def slugify(text: str, max_len: int = 50) -> str:
    """ASCII-sicherer Slug für Ordner und Dateinamen."""
    text = (text or "").lower()
    for k, v in {'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss'}.items():
        text = text.replace(k, v)
    text = re.sub(r'[^a-z0-9_-]+', '-', text)
    text = re.sub(r'-+', '-', text).strip('-')
    if len(text) > max_len:
        text = text[:max_len].rstrip('-')
    return text or "task"


def get_smtp_config() -> Dict[str, Any]:
    """Liest SMTP-Konfiguration aus der SQLite-KV-Tabelle."""
    db_candidates = [
        HERMES_DIR / "agentic_memory.db",
        BASE_DIR / "data" / "agentic_memory.db"
    ]
    for db in db_candidates:
        if db.exists():
            conn = None
            try:
                conn = sqlite3.connect(str(db), timeout=10.0)
                conn.execute("PRAGMA busy_timeout=5000;")
                cur = conn.cursor()
                cur.execute("SELECT value FROM kv_store WHERE key = 'smtp_config'")
                row = cur.fetchone()
                if row and row[0]:
                    return json.loads(row[0])
            except Exception as exc:
                logger.debug("[PostTaskPipeline] SMTP-Config nicht lesbar: %s", exc)
            finally:
                if conn:
                    conn.close()
    return {
        "enabled": False,
        "auto_send": False,
        "host": "",
        "port": 587,
        "username": "",
        "password": "",
        "from_email": "",
        "to_email": "",
        "use_tls": True
    }


def save_smtp_config(cfg: Dict[str, Any]) -> bool:
    """Speichert SMTP-Konfiguration in beiden SQLite-Datenbanken."""
    val = json.dumps(cfg, ensure_ascii=False)
    db_candidates = [
        HERMES_DIR / "agentic_memory.db",
        BASE_DIR / "data" / "agentic_memory.db"
    ]
    saved = False
    for db in db_candidates:
        conn = None
        try:
            db.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(str(db), timeout=10.0)
            conn.execute("PRAGMA busy_timeout=5000;")
            conn.execute("CREATE TABLE IF NOT EXISTS kv_store (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)")
            conn.execute("INSERT OR REPLACE INTO kv_store (key, value, updated_at) VALUES ('smtp_config', ?, CURRENT_TIMESTAMP)", (val,))
            conn.commit()
            saved = True
        except Exception as e:
            print(f"[PostTaskPipeline] Fehler beim Speichern der SMTP-Config in {db}: {e}")
        finally:
            if conn:
                conn.close()
    return saved


def send_smtp_email(subject: str, text_content: str, html_content: Optional[str] = None, attachment_path: Optional[str] = None) -> Dict[str, Any]:
    """Sendet eine E-Mail über die konfigurierten SMTP-Parameter (mit Egress-/SSRF-Guard)."""
    cfg = get_smtp_config()
    if not cfg.get("enabled"):
        return {"status": "skipped", "message": "SMTP ist nicht aktiviert."}
    host = str(cfg.get("host") or "").strip()
    port = int(cfg.get("port") or 587)
    user, pwd = cfg.get("username"), cfg.get("password")
    from_addr, to_addr = cfg.get("from_email") or user, cfg.get("to_email") or user
    if not host or not user or not to_addr:
        return {"status": "error", "message": "Unvollständige SMTP-Konfiguration."}
    # 06-01: SSRF-/Zero-Egress-Schutz vor jedem SMTP-Connect (inkl. DNS-Aufloesung).
    try:
        from utils.egress_guard import EgressBlocked, check_public_url_with_ip
        host_url = f"[{host}]" if ":" in host and not host.startswith("[") else host
        check_public_url_with_ip(f"https://{host_url}:{port}")
    except EgressBlocked as exc:
        return {"status": "error", "message": f"SMTP-Egress blockiert: {exc}"}
    try:
        msg = MIMEMultipart("mixed")
        msg["Subject"], msg["From"], msg["To"] = subject, str(from_addr or ""), str(to_addr or "")
        alt_part = MIMEMultipart("alternative")
        alt_part.attach(MIMEText(text_content, "plain", "utf-8"))
        if html_content:
            alt_part.attach(MIMEText(html_content, "html", "utf-8"))
        msg.attach(alt_part)
        if attachment_path and os.path.exists(attachment_path):
            with open(attachment_path, "rb") as f:
                part = MIMEApplication(f.read(), Name=os.path.basename(attachment_path))
                part['Content-Disposition'] = f'attachment; filename="{os.path.basename(attachment_path)}"'
                msg.attach(part)
        if cfg.get("use_tls", True):
            server = smtplib.SMTP(host, port, timeout=10)
            server.starttls()
        else:
            server = smtplib.SMTP_SSL(host, port, timeout=10)
        if pwd:
            server.login(user, pwd)
        server.send_message(msg)
        server.quit()
        return {"status": "success", "message": f"E-Mail erfolgreich an {to_addr} gesendet."}
    except Exception as e:
        return {"status": "error", "message": f"SMTP-Fehler: {str(e)}"}


def project_folder_name(task: dict) -> str:
    """ORDNERNAME-QUELLE DER WAHRHEIT (Ein Projekt = Ein Ordner).

    - Delegationskinder MIT parent_project_id TEILEN sich den EINEN
      Eltern-Ordner (keine Datums-Duplikate oder Subtask-Ordner).
    - Sucht ZUERST in 01_PROJEKTE nach einem existierenden Ordner mit dieser ID / Slug.
    """
    parent_pid = str(task.get("parent_project_id") or "").strip()
    key_slug = slugify(parent_pid) if parent_pid else ""

    # 1. Prüfe, ob in 01_PROJEKTE bereits ein passender Ordner existiert (Vermeidet Duplikate)
    try:
        p_root = get_vault_dir() / "01_PROJEKTE"
        if p_root.is_dir():
            for d in p_root.iterdir():
                if not d.is_dir():
                    continue
                d_name = d.name.lower()
                if parent_pid and (parent_pid.lower() in d_name or (key_slug and key_slug in d_name)):
                    return d.name
    except Exception as exc:
        logger.debug("[PostTaskPipeline] Projektordner-Scan fehlgeschlagen: %s", exc)

    date_prefix = datetime.date.today().strftime("%Y%m%d")
    if parent_pid:
        clean_pid = parent_pid.lower()
        if not clean_pid.startswith("projekt-"):
            clean_pid = f"projekt-{clean_pid}"
        return f"{date_prefix}-{clean_pid}"

    task_id = str(task.get("id") or "task-0").strip()
    raw_title = task.get("title") or "task"
    tid_core = task_id.replace("task-", "")
    return f"{date_prefix}-{tid_core}-{slugify(raw_title)}"


def write_project_folder_artifact(task: dict) -> Dict[str, str]:
    r"""
    Erstellt die 3-Ordner-Struktur in ./obsidian_vault\Projects\<folder_name>:
    - 01_Zwischenberichte/
    - 02_Medien/
    - 03_Endprodukte/<file_name>.md
    - PROJEKT.md
    Spiegelt außerdem nach agent_workspace/builds/reports/ für den Showroom.
    """
    task_id = str(task.get("id") or "task-0").strip()
    raw_title = task.get("title") or "task"
    task_slug = slugify(raw_title)
    # User-Vorgabe 09.10.2026: "task-" wird durch das Datum (YYYYMMDD-) ersetzt,
    # Datum als Orientierungspräfix im Projektnamen (wie in Obsidian üblich).
    date_prefix = datetime.datetime.now().strftime("%Y%m%d")
    tid_core = task_id.replace("task-", "")
    # 12.10.2026 (User-Fix Ordnerflut): EIN Ordner pro Projekt - Subtasks
    # mit parent_project_id teilen sich den Eltern-Ordner.
    folder_name = project_folder_name(task)
    file_name = f"{date_prefix}-{tid_core}-{task_slug}.md"

    # User-Vorgabe 09.10.2026: Mission-Projekte gehören in 01_PROJEKTE (wie
    # Delegations-Projekte), nicht in das alte Projects/-Verzeichnis.
    proj_dir = get_vault_dir() / "01_PROJEKTE" / folder_name
    z_dir = proj_dir / "01_Zwischenberichte"
    m_dir = proj_dir / "02_Medien"
    e_dir = proj_dir / "03_Endprodukte"

    for d in (z_dir, m_dir, e_dir):
        d.mkdir(parents=True, exist_ok=True)

    today = datetime.date.today().isoformat()
    agent_id = task.get("agent_id", "hermes_default")
    agent_name = task.get("agent_name", "Hermes Agent")
    model = task.get("model", "Universal")
    tokens = task.get("estimated_tokens", 0)
    cost = task.get("estimated_cost_eur", 0.0)
    summary = task.get("result_summary") or "Erfolgreich von Archon OS ausgeführt."
    capture = task.get("capture_input") or raw_title

    doc_content = f"""---
project_id: {_fm(task_id)}
date: {_fm(today)}
agent: {_fm(agent_name)}
agent_id: {_fm(agent_id)}
model: {_fm(model)}
tokens_used: {_fm(tokens)}
cost_usd: {_fm(f"${cost:.2f}")}
status: {_fm("completed")}
---
# {raw_title}

## Ursprüngliche Anforderung
{capture}

## Umsetzungsplan & Ergebnisse
{summary}

## Generierte Artefakte
- Endprodukt: [[{task_id}_{task_slug}]]
- Verzeichnis: `Projects/{folder_name}/03_Endprodukte/`

---
[[PROJEKT]] | [[00_VAULT_KNOWLEDGE]]
"""

    is_subtask = bool(task.get("parent_project_id"))
    # Subtasks gehören IMMER in 01_Zwischenberichte, nicht in 03_Endprodukte
    dest_dir = z_dir if is_subtask else e_dir
    dest_doc_path = dest_dir / file_name
    _write_vault_text(dest_doc_path, doc_content)

    # PROJEKT.md anlegen
    proj_md = proj_dir / "PROJEKT.md"
    proj_content = f"""---
project_id: {_fm(task_id)}
title: {_fm(raw_title)}
agent: {_fm(agent_name)}
date: {_fm(today)}
status: {_fm("completed")}
primary_document: {_fm(f"[[{task_id}_{task_slug}]]")}
---

# 📂 Projekt: {raw_title}

- **Lead-Agent:** {agent_name} (`{agent_id}`)
- **Status:** 🟢 Abgeschlossen ({today})
- **Hauptdokument:** [[{task_id}_{task_slug}]]

### 📁 Verzeichnis-Inhalte:
- `01_Zwischenberichte/`: Arbeitsprotokolle und Entwürfe
- `02_Medien/`: Bild-, Video- und Datenquellen
- `03_Endprodukte/`: [[{task_id}_{task_slug}]]

---
[[00_VAULT_KNOWLEDGE]] | [[Archiv-Hubs]]
"""
    _write_vault_text(proj_md, proj_content)

    # SIDE-CAR (User-Entscheidung Option A, 11.10.2026): task <-> Obsidian-
    # Projekt verknuepfen in config/kanban_meta.json (neben due/tags).
    # Die Engine-DB bleibt unberuehrt; relativer Vault-Pfad, damit die API
    # bei variabler Vault-Lage (get_vault_dir) aufloesen kann.
    try:
        # 12.10.2026 (Fix Punkt 1, Datenrisiko): KEIN direkter Dateizugriff mehr —
        # der Sidecar hat EINEN Besitzer (backend/kanban_sidecar.py, Lock + atomar).
        # Direkte read-modify-write hier wuerde parallele Endpoint-Schreibungen
        # (Fan-in, Entscheidungen) still ueberbuegeln.
        from backend.kanban_sidecar import update_kanban_meta

        def _set_obsidian(meta):
            meta.setdefault("tasks", {}).setdefault(task_id, {})["obsidian"] = f"01_PROJEKTE/{folder_name}"

        update_kanban_meta(_set_obsidian)
    except Exception as meta_err:
        print(f"[PostTask] Obsidian-Sidecar fehlgeschlagen: {meta_err}", file=sys.stderr)

    # Spiegelung in Showroom-Verzeichnis
    showroom_dir = BASE_DIR / "agent_workspace" / "builds" / "reports"
    showroom_dir.mkdir(parents=True, exist_ok=True)
    showroom_file = showroom_dir / file_name
    try:
        showroom_file.write_text(doc_content, encoding="utf-8")
    except Exception as e:
        print(f"[PostTaskPipeline] Warning: Could not mirror to showroom: {e}")

    # Spiegelung in Einzelberichte (Format: YYYY-MM-DD_<agent>_<task>.md)
    einzel_dir = get_vault_dir() / "Projects" / "Einzelberichte" / "03_Endprodukte"
    einzel_dir.mkdir(parents=True, exist_ok=True)
    einzel_file_name = f"{today}_{agent_id}_{task_id}_{task_slug}.md" if task_slug != "task" else f"{today}_{agent_id}_{task_id}.md"
    einzel_file = einzel_dir / einzel_file_name
    try:
        _write_vault_text(einzel_file, doc_content)
    except Exception as e:
        print(f"[PostTaskPipeline] Warning: Could not mirror to Einzelberichte: {e}")

    return {
        "final_doc_path": str(dest_doc_path),
        "final_path": str(dest_doc_path),
        "project_dir": str(proj_dir),
        "file_stem": f"{task_id}_{task_slug}",
        "file_name": file_name,
        "einzel_path": str(einzel_file)
    }


def update_agent_personalakte(agent_id: str, task_id: str, raw_title: str, file_stem: str) -> bool:
    r"""
    Aktualisiert die Personalakte unter ./obsidian_vault\00_HR_Agenten\Personalakten\{agent_id}.md:
    - Inkrementiert tasks_completed
    - Setzt last_evaluation auf heute
    - Fügt die Tabellen-Zeile unter Abschnitt 5 ein
    """
    akten_dir = get_vault_dir() / "00_HR_Agenten" / "Personalakten"
    akte_file = akten_dir / f"{agent_id}.md"

    if not akte_file.exists():
        # Fallback falls Profilname anders geschrieben ist
        candidates = list(akten_dir.glob(f"*{agent_id}*.md"))
        if candidates:
            akte_file = candidates[0]
        else:
            print(f"[PostTaskPipeline] Personalakte für '{agent_id}' nicht gefunden.")
            return False

    try:
        content = akte_file.read_text(encoding="utf-8")
        today = datetime.date.today().isoformat()

        # 1. tasks_completed hochzählen
        tc_match = re.search(r"tasks_completed:\s*(\d+)", content)
        if tc_match:
            current_tc = int(tc_match.group(1))
            # Prüfen ob der Task schon erwähnt ist
            if task_id not in content:
                new_tc = current_tc + 1
                content = re.sub(r"tasks_completed:\s*\d+", f"tasks_completed: {new_tc}", content)
        
        # 2. last_evaluation aktualisieren
        content = re.sub(r"last_evaluation:\s*[\d-]+", f"last_evaluation: {today}", content)

        # 3. Tabelleneintrag oder Linkliste in Abschnitt 5
        entry_line = f"- [[{file_stem}]] ({today} – {raw_title[:60]})"
        if task_id not in content:
            if "## 5. 📁 Erstellte Artefakte & Projekt-Historie" in content:
                parts = content.split("## 5. 📁 Erstellte Artefakte & Projekt-Historie")
                header_part = parts[0] + "## 5. 📁 Erstellte Artefakte & Projekt-Historie\n*Verknüpfte Arbeitsdokumente und Protokolle im Workspace:*\n" + entry_line + "\n"
                # Entferne doppelte Überschrift-Einleitungen
                sub_part = parts[1]
                if "*Verknüpfte Arbeitsdokumente und Protokolle im Workspace:*" in sub_part:
                    sub_part = sub_part.replace("*Verknüpfte Arbeitsdokumente und Protokolle im Workspace:*\n", "")
                content = header_part + sub_part
            else:
                content += f"\n\n## 5. 📁 Erstellte Artefakte & Projekt-Historie\n{entry_line}\n"

        _write_vault_text(akte_file, content)
        print(f"[PostTaskPipeline] Personalakte {akte_file.name} erfolgreich aktualisiert.")
        return True
    except Exception as e:
        print(f"[PostTaskPipeline] Fehler beim Aktualisieren der Personalakte: {e}")
        return False


def extract_and_record_learning(task: dict, file_stem: str) -> Optional[dict]:
    """
    Extrahiert eine kompakte Lektion und speichert sie über die LocalMemoryBridge.
    """
    agent_id = task.get("agent_id", "hermes_default")
    raw_title = task.get("title") or "Unbenannte Aufgabe"
    summary = task.get("result_summary") or ""
    task_id = str(task.get("id") or "task-0")

    lesson_summary = f"Task #{task_id}: {raw_title[:60]} erfolgreich abgeschlossen"
    detailed_note = f"""Ergebnis und Lerneffekt aus Task #{task_id}:
- Titel: {raw_title}
- Agent: {agent_id}
- Kern-Ergebnis: {summary[:300]}

Verknüpftes Projekt:
- [[{file_stem}]]
"""

    try:
        bridge = LocalMemoryBridge(
            db_path=str(HERMES_DIR / "agentic_memory.db"),
            vault_path=str(get_vault_dir())
        )
        # Autonomes Fact-Harvesting & Deduplikation aktivieren
        corpus_to_scan = f"{raw_title}\n{summary}\n{detailed_note}"
        try:
            bridge.harvest_facts_and_preferences(corpus_to_scan, agent_id=agent_id)
        except Exception as exc:
            logger.debug("[PostTaskPipeline] Fact-Harvesting fehlgeschlagen: %s", exc)
        res = bridge.deduplicate_and_record_learning(
            agent_id=agent_id,
            category="Projekt-Execution",
            summary=lesson_summary,
            detailed_note=detailed_note
        )

        # Auch in lokaler DB spiegeln
        local_db = BASE_DIR / "data" / "agentic_memory.db"
        if local_db.exists():
            conn = None
            try:
                conn = sqlite3.connect(str(local_db), timeout=10.0)
                conn.execute("PRAGMA busy_timeout=5000;")
                conn.execute("""
                    INSERT INTO learnings (agent_id, category, summary, obsidian_link)
                    VALUES (?, ?, ?, ?)
                """, (agent_id, "Projekt-Execution", lesson_summary, res.get("obsidian_link")))
                conn.commit()
            except Exception as exc:
                logger.warning("[PostTaskPipeline] Learning-Eintrag konnte nicht gespeichert werden: %s", exc)
            finally:
                if conn:
                    conn.close()

        print(f"[PostTaskPipeline] Learning erfasst: {res.get('obsidian_link')}")
        return res
    except Exception as e:
        print(f"[PostTaskPipeline] Fehler bei Learning-Extraktion: {e}")
        return None


def sync_paperclip_completion(task: dict, artifact_path: str) -> bool:
    """
    Legacy Paperclip-Sync deaktiviert (Security Hardening: Remote-eval,
    sql.unsafe und Klartext-DB-Credentials entfernt). Archon nutzt nativ kanban.db.
    """
    return False


def execute_post_task_pipeline(task: dict) -> Dict[str, Any]:
    """
    Führt die gesamte Kette nach Task-Fertigstellung aus:
    1. Obsidian 3-Ordner-Struktur + PROJEKT.md + Showroom Mirror
    2. Personalakten-Aktualisierung
    3. Self-Improvement Lerneffekt
    4. E-Mail-Versand (sofern aktiv)

    Hinweis (C21): der fruehere Schritt "Paperclip-Status-Schließung" war eine
    No-Op (`sync_paperclip_completion()` lieferte immer False) und wurde entfernt,
    statt ihn weiter als Erfolg zu melden.
    """
    raw_title = task.get("title") or "Ohne Titel"
    agent_id = task.get("agent_id", "hermes_default")
    agent_name = task.get("agent_name", "Hermes Agent")

    # 1. Datei- und Projektstruktur anlegen
    file_info = write_project_folder_artifact(task)
    final_path = file_info["final_doc_path"]
    file_stem = file_info["file_stem"]

    # 2. Personalakte aktualisieren
    update_agent_personalakte(agent_id, str(task.get("id")), raw_title, file_stem)

    # 3. Learning extrahieren
    learning_res = extract_and_record_learning(task, file_stem)

    # 3b. M137 Hot-Path: Epistemic-Hygiene-Check nach Vault-Schreibvorgang (fail-safe)
    epistemic_res: Optional[Dict[str, Any]] = None
    try:
        from backend.epistemic_hygiene import scan_vault_epistemic_hygiene

        vault_target = str(file_info.get("project_dir") or get_vault_dir())
        epistemic_res = scan_vault_epistemic_hygiene(vault_path=vault_target)
        if epistemic_res.get("conflict_count", 0) > 0 or epistemic_res.get("stale_count", 0) > 0:
            logger.warning(
                "[PostTaskPipeline] Epistemic-Hygiene-Warnung fuer '%s': %d Konflikte, %d veraltete Eintraege",
                raw_title,
                epistemic_res.get("conflict_count", 0),
                epistemic_res.get("stale_count", 0),
            )
    except Exception as exc:
        logger.debug("[PostTaskPipeline] Epistemic-Hygiene-Check uebersprungen: %s", exc)

    # 3c. M137 Hot-Path: Vault-Hygiene / MOC-Index automatisch auffrischen (fail-safe)
    vault_hygiene_res: Optional[Dict[str, Any]] = None
    if task.get("refresh_vault_index", True):
        try:
            from backend.vault_hygiene import generate_vault_index_and_hygiene

            vault_hygiene_res = generate_vault_index_and_hygiene()
        except Exception as exc:
            logger.debug("[PostTaskPipeline] Vault-Hygiene-Check uebersprungen: %s", exc)

    # 3d. M137 Hot-Path: Skill-Synthesizer fuer wiederkehrende Tool-Ketten (>= 3 Tools)
    skill_proposal_res: Optional[Dict[str, Any]] = None
    tools_used = task.get("tools_used") or task.get("tool_chain") or []
    if isinstance(tools_used, list) and len(tools_used) >= 3 and task.get("propose_skill", True):
        try:
            from backend.skill_synthesizer import skill_synthesizer

            skill_proposal_res = skill_synthesizer.propose_new_skill(
                agent_id=agent_id,
                skill_name=f"auto_{slugify(raw_title, max_len=32)}",
                trigger_intent=raw_title,
                workflow_description=str(task.get("result_summary") or raw_title)[:400],
                tools_used=[str(t) for t in tools_used],
            )
        except Exception as exc:
            logger.debug("[PostTaskPipeline] Skill-Synthesizer uebersprungen: %s", exc)

    # 3e. M137 Hot-Path: SLA-Uebergabevertrag pruefen, falls sla_contract_id am Task haengt
    sla_validation_res: Optional[Dict[str, Any]] = None
    sla_contract_id = str(task.get("sla_contract_id") or "").strip()
    if sla_contract_id:
        try:
            from backend.sla_contract_enforcer import sla_contract_enforcer

            raw_dp = task.get("delivery_payload")
            extra_dp = raw_dp if isinstance(raw_dp, dict) else {}
            delivery_payload = {
                "title": raw_title,
                "summary": str(task.get("result_summary") or ""),
                "final_doc_path": final_path,
            }
            delivery_payload.update(extra_dp)
            sla_validation_res = sla_contract_enforcer.validate_delivery(sla_contract_id, delivery_payload)
        except Exception as exc:
            logger.debug("[PostTaskPipeline] SLA-Validierung uebersprungen: %s", exc)

    # C21: Paperclip-No-Op entfernt (siehe Docstring) — kein Schein-Schritt mehr.

    # 4. E-Mail prüfen und versenden
    smtp_cfg = get_smtp_config()
    email_res = None
    if smtp_cfg.get("enabled") and smtp_cfg.get("auto_send"):
        subject = f"✅ Archon OS: Task abgeschlossen – {raw_title[:50]}"
        text_body = f"""Hallo Michael,

der Agent {agent_name} ({agent_id}) hat folgenden Task erfolgreich abgeschlossen:

Projekt: {raw_title}
Status: 🟢 Abgeschlossen
Endprodukt: {final_path}

Zusammenfassung:
{task.get('result_summary', 'Keine Zusammenfassung')}

---
Archon OS Autonomous Engine
"""
        html_body = f"""
        <div style="font-family: sans-serif; line-height: 1.5; color: #1e293b;">
            <h2 style="color: #0f172a;">✅ Task erfolgreich abgeschlossen</h2>
            <p><strong>Projekt:</strong> {raw_title}</p>
            <p><strong>Verantwortlicher Agent:</strong> {agent_name} (<code>{agent_id}</code>)</p>
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; padding: 15px; border-radius: 8px; margin: 15px 0;">
                <h3 style="margin-top: 0;">Ergebnis-Zusammenfassung:</h3>
                <p style="white-space: pre-wrap;">{task.get('result_summary', 'Keine Zusammenfassung')}</p>
            </div>
            <p style="font-size: 12px; color: #64748b;">Gespeichert im Obsidian Vault unter <code>{final_path}</code></p>
        </div>
        """
        email_res = send_smtp_email(subject, text_body, html_body, final_path)

    return {
        "status": "success",
        "final_path": final_path,
        "final_doc_path": final_path,
        "project_dir": file_info["project_dir"],
        "file_stem": file_stem,
        "learning": learning_res,
        "epistemic_hygiene": epistemic_res,
        "vault_hygiene": vault_hygiene_res,
        "skill_proposal": skill_proposal_res,
        "sla_validation": sla_validation_res,
        "email": email_res
    }
