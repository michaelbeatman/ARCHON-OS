"""Der eigene Hermes soll omniroute nicht ungefragt angeboten bekommen."""
import importlib.util
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "sync_hermes_desktop_profiles.py"


def test_sync_copies_keys_but_never_registers_omniroute(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("sync_hermes_desktop_profiles", SCRIPT)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    desktop, archon = tmp_path / "desktop", tmp_path / "archon"
    prof = desktop / "profiles" / "demo"
    prof.mkdir(parents=True)
    archon.mkdir()
    (desktop / "bin").mkdir()
    (desktop / "bin" / "hermes.exe").write_text("")
    (archon / ".env").write_text("OPENROUTER_API_KEY=a\nOMNIROUTE_API_KEY=b\n", encoding="utf-8")

    calls = []
    monkeypatch.setattr("subprocess.run", lambda *a, **k: calls.append(a))
    monkeypatch.setattr(mod, "DESKTOP", desktop)
    monkeypatch.setattr(mod, "ARCHON", archon)
    monkeypatch.setattr(mod, "HERMES_EXE", desktop / "bin" / "hermes.exe", raising=False)

    assert mod.main([]) == 0
    text = (prof / ".env").read_text(encoding="utf-8")
    assert "OPENROUTER_API_KEY=a" in text
    assert "OMNIROUTE" not in text
    assert calls == []
