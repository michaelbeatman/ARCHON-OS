"""M12 (JS-i18n): USecase-Katalog generiert seine deutschen Strings via Katalog.

Rot vor dem Patch, gruen danach. Der Test fuehrt die echten Produktivdateien
``static/js/archon_i18n.js`` und ``static/js/usecase_catalog.js`` in Node aus:
die echte ``ArchonI18n.t()`` liest die echten Locale-Dateien, ``initUsecaseCatalogView()``
rendert Karte, Zaehler, Leerhinweis und Quellenliste und der Scout-Button wird
wirklich geklickt. Es werden keine Quelltext-Attrappen geprueft.
"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[1]
LOCALES = ROOT / "static" / "locales"
JS_I18N = ROOT / "static" / "js" / "archon_i18n.js"
JS_CATALOG = ROOT / "static" / "js" / "usecase_catalog.js"
INDEX = ROOT / "static" / "index.html"
M10_TEST = ROOT / "tests" / "test_fix_all_m10_i18n.py"
LANGS = ("de", "en", "es", "fr", "it", "ja", "ko", "nl", "pt", "ru", "zh")

# Pflicht-Schluessel aus dem Auftrag plus die brigen sichtbaren UI-Strings.
REQUIRED_KEYS = (
    "card_discard", "card_build", "card_source", "count_entries", "empty",
    "scout_running", "scout_done", "scout_failed", "session_expired",
    "loading", "load_failed", "err_rating", "err_source_rating", "url_added",
    "view_failed", "sources_empty", "source_hits", "source_rating_title",
    "source_on", "source_off", "wf_failed", "error", "card_rating_title",
    "role_system", "role_you", "wf_blocked", "wf_unknown", "wf_abort",
    "wf_template_title", "wf_template_category", "err_no_template_id",
    "wf_saved",
)

PLACEHOLDERS = {
    "count_entries": {"shown", "total"},
    "scout_done": {"new", "shortlist", "archive"},
    "scout_failed": {"error"},
    "session_expired": set(),
    "load_failed": {"error"}, "view_failed": {"error"}, "error": {"error"},
    "wf_failed": {"error"}, "wf_blocked": {"reason"}, "wf_abort": {"reason"},
    "wf_template_title": {"name"}, "wf_saved": {"id"}, "source_hits": {"count"},
    "err_rating": {"status"}, "err_source_rating": {"status"},
}

HARNESS = r"""
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
const root = process.argv[2], lang = process.argv[3], mode = process.argv[4];
const records = [];
const els = new Map();
const domListeners = {};

class El {
  constructor(id) {
    this.id = id; this.listeners = {}; this._text = ''; this._html = '';
    this.value = ''; this.dataset = {};
    this.classList = { add(){}, remove(){}, toggle(){}, contains(){return false;} };
  }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
  async fire(type) { for (const fn of this.listeners[type] || []) await fn({target: this, preventDefault(){}}); }
  set textContent(v) { this._text = String(v); records.push({id: this.id, text: this._text}); }
  get textContent() { return this._text; }
  set innerHTML(v) { this._html = String(v); records.push({id: this.id, text: this._html}); }
  get innerHTML() { return this._html; }
}

global.window = { archonI18n: null };
global.document = {
  readyState: 'loading',
  documentElement: { lang: '' },
  addEventListener(type, fn) { (domListeners[type] ||= []).push(fn); },
  getElementById(id) { if (!els.has(id)) els.set(id, new El(id)); return els.get(id); },
  querySelectorAll() { return []; },
  querySelector() { return null; },
  createElement(tag) { return new El(tag); }
};
global.localStorage = {
  getItem(k) { return k === 'archon_language' ? lang : null; },
  setItem() {}
};

const jsonResponse = (data) => ({ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data)});
const textResponse = (text, data) => ({ok: true, status: 200, json: async () => (data === undefined ? JSON.parse(text) : data), text: async () => text});
global.fetch = async (url, opts = {}) => {
  const loc = /\/locales\/([a-z]{2})\.json/.exec(String(url));
  if (loc) {
    const file = path.join(root, 'static', 'locales', loc[1] + '.json');
    const raw = fs.readFileSync(file, 'utf8');
    return textResponse(raw, JSON.parse(raw));
  }
  if (String(url).includes('view_usecase_catalog.html')) return textResponse('<div></div>', {});
  if (String(url).includes('/api/usecases/sources')) return jsonResponse({sources: [{id: 's1', name: 'Demo', kind: 'manual', entry_count: 2, default_rating: 0, enabled: true}]});
  if (String(url).includes('/api/usecases/query')) return jsonResponse({
    total: 1, next_offset: null,
    items: [{id: 'u1', name_de: 'Beispiel', name_en: 'Example', quote_de: 'Zitat',
      source_id: 's1', source_type: 'demo', rating: 3, rating_origin: 'auto',
      category: 'Demo', evidence_level: 3, source_url: 'https://example.test',
      tool_chain: ['t1']}]
  });
  if (String(url).includes('/api/usecases/scout')) {
    if (mode === 'scout-fail') return {ok: false, status: 503, json: async () => ({})};
    return jsonResponse({new_entries: 3, shortlist: 4, archive: 5});
  }
  return {ok: false, status: 500, json: async () => ({})};
};

const i18nSrc = fs.readFileSync(path.join(root, 'static/js/archon_i18n.js'), 'utf8');
vm.runInThisContext(i18nSrc + '\n;globalThis.__ArchonI18n = ArchonI18n; globalThis.__VER = ARCHON_LOCALE_VERSION;');
const i18n = new globalThis.__ArchonI18n();
await i18n.loadLocale('de');
if (lang !== 'de') await i18n.loadLocale(lang);
i18n.currentLang = lang;
window.archonI18n = mode === 'no-i18n' ? null : i18n;

const catalogSrc = fs.readFileSync(path.join(root, 'static/js/usecase_catalog.js'), 'utf8');
vm.runInThisContext(catalogSrc);
await window.initUsecaseCatalogView();
await document.getElementById('uc-sources-btn').fire('click');
await document.getElementById('uc-scout-btn').fire('click');
console.log('M12_RESULT=' + JSON.stringify({records, version: globalThis.__VER}));
"""


@pytest.fixture(scope="module")
def catalogs() -> dict[str, dict]:
    return {
        lang: json.loads((LOCALES / f"{lang}.json").read_text(encoding="utf-8"))
        for lang in LANGS
    }


def harness(lang: str, mode: str = "ok", tmp_path: pathlib.Path | None = None) -> tuple[dict, str]:
    assert tmp_path is not None, "pytest-tmp_path fehlt"
    script = tmp_path / "m12_harness.js"
    script.write_text(HARNESS, encoding="utf-8")
    try:
        proc = subprocess.run(
            ["node", str(script), str(ROOT), lang, mode],
            capture_output=True, text=True, encoding="utf-8", timeout=60,
        )
    finally:
        script.unlink(missing_ok=True)
    assert proc.returncode == 0, f"Node-Harness fehlgeschlagen: {proc.stderr[-3000:]}"
    line = next(l for l in proc.stdout.splitlines() if l.startswith("M12_RESULT="))
    return json.loads(line[len("M12_RESULT="):]), proc.stderr


def value(catalog: dict, key: str, **params: object) -> str:
    text = catalog["view"]["usecase_catalog"][key]
    for name, val in params.items():
        text = text.replace("{" + name + "}", str(val))
    return text


def test_all_locales_carry_nonempty_js_keys(catalogs):
    """Alle 11 Kataloge muessen die JS-Keys mit identischen Platzhaltern haben."""
    problems = []
    for lang, catalog in catalogs.items():
        section = catalog["view"]["usecase_catalog"]
        for key in REQUIRED_KEYS:
            text = section.get(key)
            if not isinstance(text, str) or not text.strip():
                problems.append(f"{lang}.{key}={text!r}")
                continue
            placeholders = set(re.findall(r"\{([a-z_]+)\}", text))
            if key in PLACEHOLDERS and placeholders != PLACEHOLDERS[key]:
                problems.append(f"{lang}.{key}: Platzhalter {placeholders}")
    assert not problems, "unvollstaendige Locale-Keys: " + "; ".join(problems)


def test_js_renders_translated_strings_in_english(catalogs, tmp_path):
    result, _ = harness("en", tmp_path=tmp_path)
    records = result["records"]
    assert records, "Harness hat nichts gerendert"
    blob = json.dumps(records, ensure_ascii=False)
    german = ("Verwerfen", "Workflow entwickeln", "Quelle ↗", "Einträge",
              "Keine Einträge", "Scout läuft über", "Scout fertig:",
              "Keine Quellen registriert.")
    assert not [w for w in german if w in blob], f"hart codiertes Deutsch: {blob[:2500]}"
    en = catalogs["en"]["view"]["usecase_catalog"]
    expected = [
        value(catalogs["en"], "card_discard"),
        value(catalogs["en"], "card_build"),
        value(catalogs["en"], "card_source"),
        value(catalogs["en"], "count_entries", shown=1, total=1),
        value(catalogs["en"], "source_hits", count=2),
        value(catalogs["en"], "scout_running"),
        value(catalogs["en"], "scout_done", new=3, shortlist=4, archive=5),
    ]
    for text in expected:
        assert text in blob, f"Uebersetzung fehlt im gerenderten DOM: {text!r}; keys={list(en)[-8:]}"


def test_missing_i18n_keeps_german_fallback(tmp_path):
    result, _ = harness("en", "no-i18n", tmp_path=tmp_path)
    blob = json.dumps(result["records"], ensure_ascii=False)
    for text in ("Verwerfen", "Workflow entwickeln", "1 / 1 Einträge",
                 "2 Treffer", "Scout läuft über"):
        assert text in blob, f"Pflicht-Fallback fehlt: {text!r}"


def test_scout_failure_hint_is_translated(catalogs, tmp_path):
    result, _ = harness("en", "scout-fail", tmp_path=tmp_path)
    blob = json.dumps(result["records"], ensure_ascii=False)
    assert "Sitzung abgelaufen" not in blob
    assert value(catalogs["en"], "session_expired") in blob
    assert value(catalogs["en"], "scout_failed", error="HTTP 503") in blob


def test_locale_version_and_cache_busters_are_bumped():
    source = JS_I18N.read_text(encoding="utf-8")
    version = re.search(r"ARCHON_LOCALE_VERSION\s*=\s*['\"]([^'\"]+)['\"]", source)
    assert version and version.group(1) >= "2026-11-29.1", (
        f"ARCHON_LOCALE_VERSION nicht erhoeht: {version.group(1) if version else None}"
    )
    html = INDEX.read_text(encoding="utf-8")
    catalog_buster = re.search(r"usecase_catalog\.js\?v=(\d+)", html)
    i18n_buster = re.search(r"archon_i18n\.js\?v=(\d+)", html)
    assert catalog_buster and int(catalog_buster.group(1)) >= 2026112908
    assert i18n_buster and int(i18n_buster.group(1)) >= 2026112901


def test_m10_open_node_count_follows_m11_source_evidence():
    """M10 muss die gemessene 0 aus dem M11-kommentierten View erwarten."""
    source = M10_TEST.read_text(encoding="utf-8")
    assert "len(entries) == 0" in source, (
        "M10-Zaehltest erwartet weiterhin die alte 31-Knoten-Tranche"
    )
    assert "view_usecase_catalog.html" in source and "i18n_scan_textnodes.py" in source, (
        "Umstellung ohne Quellbeleg"
    )
