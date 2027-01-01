"""Sortierte Aufgaben lesen, ohne die grossen Textspalten zu sortieren.

Ein ``ORDER BY`` ueber ``body``/``result``/``meta_json`` laesst SQLite die ganzen Zeilen
in eine Temp-Datei schreiben. Im Container ist ``/tmp`` ein kleines tmpfs; bei grossen
Aufgaben endete das Board mit "database or disk is full". Hier sortiert SQLite nur die
Zeilennummern, die fertigen Zeilen ordnet Python.
"""

from __future__ import annotations

import sqlite3
from typing import Any, List

POSITION = "sort_pos"


def ordered_tasks_cte(order_by: str, where: str = "1", limit: int = -1) -> str:
    """CTE ``sorted_tasks(rid, sort_pos)``. Nur feste SQL-Texte uebergeben, nie Eingaben."""
    return (
        "WITH sorted_tasks AS MATERIALIZED ("
        f"SELECT rowid AS rid, row_number() OVER (ORDER BY {order_by}) AS {POSITION} "
        f"FROM tasks WHERE {where} ORDER BY {POSITION} LIMIT {int(limit)}) "
    )


def fetch_ordered(cursor: sqlite3.Cursor) -> List[Any]:
    """Alle Zeilen in der Reihenfolge aus ``sorted_tasks``. Die Abfrage muss ``sort_pos`` liefern."""
    names = [col[0] for col in cursor.description]
    index = names.index(POSITION)
    return sorted(cursor.fetchall(), key=lambda row: row[index])
