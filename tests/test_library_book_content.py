"""Tests for GET /api/v1/library/book-content vault folder resolution & traversal guard."""

from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from archon.routers.brain import api_library_book_content


def test_book_content_reads_primary_02_wissensbibliothek(tmp_path: Path) -> None:
    book = tmp_path / "02_Wissensbibliothek" / "demo" / "chapter1.md"
    book.parent.mkdir(parents=True)
    book.write_text("# Kapitel 1\nHallo Welt", encoding="utf-8")

    with patch("utils.batch_library_importer.resolve_vault_path", return_value=str(tmp_path)):
        res = api_library_book_content(rel_path="demo/chapter1.md")

    assert res["status"] == "success"
    assert res["filename"] == "chapter1.md"
    assert "Hallo Welt" in res["content"]


def test_book_content_falls_back_to_03_bibliothek_wissen(tmp_path: Path) -> None:
    legacy = tmp_path / "03_Bibliothek_Wissen" / "legacy.md"
    legacy.parent.mkdir(parents=True)
    legacy.write_text("Legacy Inhalt", encoding="utf-8")

    with patch("utils.batch_library_importer.resolve_vault_path", return_value=str(tmp_path)):
        res = api_library_book_content(rel_path="legacy.md")

    assert res["status"] == "success"
    assert res["content"] == "Legacy Inhalt"


def test_book_content_rejects_path_traversal(tmp_path: Path) -> None:
    secret = tmp_path / "secret.txt"
    secret.write_text("do-not-leak", encoding="utf-8")

    with patch("utils.batch_library_importer.resolve_vault_path", return_value=str(tmp_path)):
        with pytest.raises(HTTPException) as exc_info:
            api_library_book_content(rel_path="../secret.txt")

    assert exc_info.value.status_code == 400


def test_book_content_returns_404_when_missing(tmp_path: Path) -> None:
    with patch("utils.batch_library_importer.resolve_vault_path", return_value=str(tmp_path)):
        with pytest.raises(HTTPException) as exc_info:
            api_library_book_content(rel_path="does-not-exist.md")

    assert exc_info.value.status_code == 404
