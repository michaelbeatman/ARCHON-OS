/**
 * SurePromptsDialog — natives Archon Prompt Studio (Paket 6a).
 *
 * Vereinter Katalog aus beiden echten Quellen:
 *  - Enterprise-Vorlagen: `GET /api/templates/catalog` + Schema +
 *    Server-Render `POST /api/templates/{slug}/render` (Admin; bei 503
 *    lokale Komposition als ehrlich gekennzeichneter Fallback).
 *  - Fabric-Patterns: `GET /api/fabric/patterns` + Detail
 *    (`template_de` + `default_fields`, lokal komponiert).
 * Favoriten lokal (localStorage). „In Chat übernehmen" fügt die Vorschau
 * wie bisher in das aktive Eingabefeld ein (DOM-Insert + Event).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CornerDownLeft, Copy, Paperclip, Search, Star, X } from "lucide-react";
import { Button, Chip, Fold, Hint, Input, Modal, PillFilter, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

type Source = "studio" | "fabric";

interface CatalogItem {
  key: string; // `${source}:${id}`
  source: Source;
  id: string;
  name: string;
  category: string;
  description: string;
}

interface FormFieldDef {
  id: string;
  label: string;
  type?: string;
  placeholder?: string;
  required?: boolean;
  options?: string[];
}

interface DetailState {
  source: Source;
  id: string;
  title: string;
  category: string;
  description: string;
  templateText: string;
  fields: FormFieldDef[];
  fallbackUsed?: boolean;
}

type Rec = Record<string, unknown>;

function asRec(v: unknown): Rec {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Rec) : {};
}
function asStr(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

const FAV_KEY = "archon:sureprompts-favorites:v1";
const MAX_ATTACH_CHARS = 25_000;

function loadFavorites(): Set<string> {
  try {
    const raw = JSON.parse(window.localStorage.getItem(FAV_KEY) || "[]") as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

function closeDialog(): void {
  window.dispatchEvent(new CustomEvent("archon:close-dialog"));
}

/** Legacy-Insert: Text in das aktive Chat-/Formularfeld einfügen. */
function insertIntoActiveInput(text: string): boolean {
  const target = (document.getElementById("master-chat-input") ||
    document.getElementById("ops-new-task-desc") ||
    document.getElementById("agent-chat-input") ||
    document.querySelector<HTMLTextAreaElement>("textarea:not([readonly], #sp-search-input)")) as
    | HTMLTextAreaElement
    | HTMLInputElement
    | null;
  if (!target) return false;
  target.value = target.value ? `${target.value}\n\n${text}` : text;
  target.dispatchEvent(new Event("input", { bubbles: true }));
  target.focus();
  return true;
}

const THINKING_OPTIONS: Array<{ key: string; labelKey: string; fallback: string; line: string }> = [
  { key: "stepbystep", labelKey: "ui.prompt_studio.opt_stepbystep", fallback: "Schritt für Schritt denken", line: "- Schritt für Schritt: Durchdenken Sie das Problem systematisch in logischen Einzelschritten, bevor Sie das Endergebnis formulieren." },
  { key: "reasoning", labelKey: "ui.prompt_studio.opt_reasoning", fallback: "Begründung darlegen", line: "- Begründung & Herleitung: Erläutern Sie Ihre strategische Entscheidungslogik und Gedankengänge transparent." },
  { key: "perspectives", labelKey: "ui.prompt_studio.opt_perspectives", fallback: "Mehrere Perspektiven", line: "- Multiperspektivität: Beleuchten Sie die Fragestellung aus mehreren relevanten Blickwinkeln und wägen Sie Gegenargumente ab." },
  { key: "systematic", labelKey: "ui.prompt_studio.opt_systematic", fallback: "Systematischer Ansatz", line: "- Systematischer Ansatz: Wenden Sie ein klares, strukturiertes Analyse- und Handlungs-Framework an." },
  { key: "cot", labelKey: "ui.prompt_studio.opt_cot", fallback: "Chain-of-Thought", line: "- Chain-of-Thought: Verknüpfen Sie alle Zwischenschritte nachvollziehbar miteinander." },
  { key: "roleplay", labelKey: "ui.prompt_studio.opt_roleplay", fallback: "Vertieftes Rollenspiel", line: "- Vertieftes Rollenspiel: Agieren Sie strikt aus der spezifizierten Expertenperspektive mit profunder Fachsprache." },
  { key: "confidence", labelKey: "ui.prompt_studio.opt_confidence", fallback: "Konfidenz-Rating", line: "- Konfidenz-Rating: Weisen Sie zentralen Empfehlungen eine Zuverlässigkeitsbewertung (Hoch/Mittel/Niedrig) zu." },
  { key: "citations", labelKey: "ui.prompt_studio.opt_citations", fallback: "Zitate & Quellen", line: "- Quellen & Belege: Untermauern Sie Fakten, Daten und Kernaussagen mit konkreten Quellenverweisen." },
];

type Depth = "schnell" | "normal" | "gruendlich" | "eigene";

const DEPTHS: Record<Exclude<Depth, "eigene">, string[]> = {
  schnell: [],
  normal: ["stepbystep"],
  gruendlich: ["stepbystep", "reasoning", "perspectives", "systematic"],
};

const FIELD = "w-full resize-y rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-2 text-[13px] focus:border-[var(--ds-text-primary)] focus:outline-none";

function depthOptions(depth: keyof typeof DEPTHS): Record<string, boolean> {
  return Object.fromEntries(DEPTHS[depth].map((key) => [key, true]));
}

/** Vorschau mit fett gesetzten eigenen Eingaben. */
function boldInputs(text: string, inputs: string[]): React.ReactNode {
  const needles = [...new Set(inputs.map((v) => v.trim()).filter((v) => v.length > 1))].sort((a, b) => b.length - a.length);
  if (!needles.length) return text;
  const pattern = new RegExp(`(${needles.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return text.split(pattern).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}

export function SurePromptsDialog() {
  const { t } = useI18n();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [category, setCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [favorites, setFavorites] = useState<Set<string>>(() => loadFavorites());
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const [options, setOptions] = useState<Record<string, boolean>>(() => depthOptions("normal"));
  const [examplesCount, setExamplesCount] = useState(0);
  const [optContext, setOptContext] = useState("");
  const [optExamples, setOptExamples] = useState("");
  const [optSuccess, setOptSuccess] = useState("");
  const [attachments, setAttachments] = useState<Array<{ name: string; text: string }>>([]);
  const [preview, setPreview] = useState("");
  const [previewLocal, setPreviewLocal] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const attachChars = attachments.reduce((sum, a) => sum + a.text.length, 0);

  useEffect(() => {
    const to = window.setTimeout(() => setDebouncedSearch(search), 200);
    return () => window.clearTimeout(to);
  }, [search]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const [catRes, fabRes] = await Promise.all([
          fetch("/api/templates/catalog"),
          fetch("/api/fabric/patterns"),
        ]);
        if (!alive) return;
        const merged: CatalogItem[] = [];
        if (catRes.ok) {
          const data = (await catRes.json()) as { templates?: Rec[] };
          for (const row of data.templates ?? []) {
            const id = asStr(row.id);
            if (!id) continue;
            merged.push({
              key: `studio:${id}`,
              source: "studio",
              id,
              name: asStr(row.name_de, asStr(row.name, id)),
              category: asStr(row.category, "Allgemein"),
              description: asStr(row.description_de, asStr(row.description, "")),
            });
          }
        } else if (catRes.status !== 503) {
          throw new Error(`Katalog HTTP ${catRes.status}`);
        }
        if (fabRes.ok) {
          const data = (await fabRes.json()) as { patterns?: Rec[] };
          for (const row of data.patterns ?? []) {
            const id = asStr(row.id);
            if (!id) continue;
            merged.push({
              key: `fabric:${id}`,
              source: "fabric",
              id,
              name: asStr(row.name_de, id),
              category: asStr(row.category, "Fabric"),
              description: asStr(row.purpose, ""),
            });
          }
        }
        if (!alive) return;
        setItems(merged);
        if (merged.length === 0) setLoadError(t("ui.prompt_studio.catalog_empty", "Katalog leer oder nicht erreichbar."));
      } catch (e) {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : "Fehler");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) counts.set(item.category, (counts.get(item.category) ?? 0) + 1);
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], "de"));
  }, [items]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return items.filter((item) => {
      if (category === "Favoriten" && !favorites.has(item.key)) return false;
      if (category === "Fabric (Alle)" && item.source !== "fabric") return false;
      if (category !== "all" && category !== "Favoriten" && category !== "Fabric (Alle)" && item.category !== category) return false;
      if (q && !`${item.name} ${item.id} ${item.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, category, debouncedSearch, favorites]);

  const toggleFavorite = useCallback((key: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        window.localStorage.setItem(FAV_KEY, JSON.stringify(Array.from(next)));
      } catch {
        /* optional */
      }
      return next;
    });
  }, []);

  const loadDetail = useCallback(async (item: CatalogItem) => {
    setDetailLoading(true);
    setValues({});
    setAttachments([]);
    try {
      if (item.source === "studio") {
        const res = await fetch(`/api/templates/${encodeURIComponent(item.id)}/schema`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { template?: Rec };
        const tpl = asRec(data.template);
        const fields: FormFieldDef[] = (Array.isArray(tpl.form_fields) ? tpl.form_fields : []).map((raw) => {
          const f = asRec(raw);
          return {
            id: asStr(f.id),
            label: asStr(f.label_de, asStr(f.label, asStr(f.id))),
            type: asStr(f.type, "text"),
            placeholder: asStr(f.placeholder_de, asStr(f.placeholder, "")),
            required: f.required === true,
            options: Array.isArray(f.options) ? (f.options as unknown[]).map(String) : undefined,
          };
        }).filter((f) => f.id);
        setDetail({
          source: "studio",
          id: item.id,
          title: asStr(tpl.name_de, item.name),
          category: asStr(tpl.category, item.category),
          description: asStr(tpl.description_de, item.description),
          templateText: asStr(tpl.archon_prompt_template, ""),
          fields,
        });
      } else {
        const res = await fetch(`/api/fabric/pattern/${encodeURIComponent(item.id)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json().catch(() => ({}))) as Rec;
        const fields: FormFieldDef[] = (Array.isArray(data.default_fields) ? data.default_fields : []).map((raw) => {
          const f = asRec(raw);
          return {
            id: asStr(f.id),
            label: asStr(f.label, asStr(f.id)),
            type: asStr(f.type, "text"),
            placeholder: asStr(f.placeholder, ""),
            required: f.required === true,
            options: Array.isArray(f.options) ? (f.options as unknown[]).map(String) : undefined,
          };
        }).filter((f) => f.id);
        setDetail({
          source: "fabric",
          id: item.id,
          title: item.name,
          category: item.category,
          description: item.description,
          templateText: asStr(data.template_de, asStr(data.system_raw, "")),
          fields,
          fallbackUsed: data.fallback_used === true,
        });
      }
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const pickItem = useCallback(
    (item: CatalogItem) => {
      setSelectedKey(item.key);
      void loadDetail(item);
    },
    [loadDetail],
  );

  const composeLocal = useCallback((): string => {
    if (!detail) return "";
    let text = detail.templateText;
    if (detail.source === "studio") {
      text = text
        .split("\n")
        .map((line) => {
          let out = line;
          let drop = false;
          for (const m of line.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)) {
            const varName = m[1] ?? "";
            const val = (values[varName] ?? "").trim();
            const field = detail.fields.find((f) => f.id === varName);
            if (!val) {
              if (field && !field.required) drop = true;
              else out = out.replaceAll(`{{${varName}}}`, `[${(field?.label ?? varName).toUpperCase()}]`).replaceAll(`{{ ${varName} }}`, `[${(field?.label ?? varName).toUpperCase()}]`);
            } else {
              out = out.replaceAll(`{{${varName}}}`, val).replaceAll(`{{ ${varName} }}`, val);
            }
          }
          return drop ? null : out;
        })
        .filter((l): l is string => l !== null)
        .join("\n");
    } else {
      const sections = detail.fields
        .map((f) => {
          const v = (values[f.id] ?? "").trim();
          return v ? `\n\n# ${f.label.toUpperCase()}:\n${v}` : "";
        })
        .join("");
      text = `${text}${sections}`;
    }
    const thinking = THINKING_OPTIONS.filter((o) => options[o.key]).map((o) => o.line);
    const parts: string[] = [];
    if (thinking.length) parts.push(`### DENK-METHODIK & STRATEGIE:\n${thinking.join("\n")}`);
    if (examplesCount > 0) parts.push(`### ERWEITERTE AUSGABE-VORGABEN:\n- Praxisbeispiele: Integrieren Sie mindestens ${examplesCount} konkrete, illustrative Anwendungsbeispiele.`);
    if (optContext.trim()) parts.push(`### ZUSÄTZLICHER KONTEXT & HINTERGRUND:\n${optContext.trim()}`);
    if (optExamples.trim()) parts.push(`### REFERENZ-BEISPIELE (GEWÜNSCHTER AUSGABESTIL):\n${optExamples.trim()}`);
    if (optSuccess.trim()) parts.push(`### ERFOLGSKRITERIEN (DEFINITION OF DONE):\n${optSuccess.trim()}`);
    if (attachments.length) {
      parts.push(attachments.map((a) => `--- Anhang: ${a.name} ---\n${a.text}`).join("\n\n"));
    }
    if (parts.length) text = `${text}\n\n${parts.join("\n\n")}`;
    return text.replace(/\n{3,}/g, "\n\n").trim();
  }, [attachments, detail, examplesCount, optContext, optExamples, optSuccess, options, values]);

  // Server-Render (Studio, Admin) mit Debounce; sonst lokale Komposition.
  useEffect(() => {
    if (!detail) {
      setPreview("");
      return;
    }
    if (detail.source !== "studio") {
      setPreview(composeLocal());
      setPreviewLocal(true);
      return;
    }
    let alive = true;
    const to = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/templates/${encodeURIComponent(detail.id)}/render`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            values,
            options: { ...options, examples_count: examplesCount, context: optContext, examples: optExamples, success: optSuccess },
          }),
        });
        if (!alive) return;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { rendered_prompt?: string };
        if (!alive) return;
        setPreview(data.rendered_prompt ?? composeLocal());
        setPreviewLocal(false);
      } catch {
        if (!alive) return;
        setPreview(composeLocal());
        setPreviewLocal(true);
      }
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(to);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.id, values, options, examplesCount, optContext, optExamples, optSuccess]);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const next = [...attachments];
    let total = attachChars;
    for (const file of Array.from(files)) {
      if (file.size > 512 * 1024) continue;
      try {
        const text = (await file.text()).slice(0, MAX_ATTACH_CHARS - total);
        if (text) {
          next.push({ name: file.name, text });
          total += text.length;
        }
      } catch {
        /* Datei überspringen */
      }
      if (total >= MAX_ATTACH_CHARS) break;
    }
    setAttachments(next);
  };

  const resetAdvanced = () => {
    setOptions(depthOptions("normal"));
    setExamplesCount(0);
    setOptContext("");
    setOptExamples("");
    setOptSuccess("");
    setValues({});
  };

  const applyPreset = (preset: string) => {
    const map: Record<string, string> = {
      analytical: "Ausführlicher Bericht",
      creative: "Aufzählung / Bullet-Points",
      professional: "Kompaktes Executive Summary",
      thorough: "Schritt-für-Schritt Anleitung",
    };
    const style = map[preset];
    if (style && detail?.fields.some((f) => f.id === "output_style")) {
      setValues((v) => ({ ...v, output_style: style }));
    }
  };

  const copyPreview = async () => {
    try {
      await navigator.clipboard.writeText(preview);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* Clipboard nicht verfügbar */
    }
  };

  const applyToChat = () => {
    if (!preview.trim()) return;
    const inserted = insertIntoActiveInput(preview);
    window.dispatchEvent(new CustomEvent("archon:sureprompt-applied", { detail: { text: preview, inserted } }));
    closeDialog();
  };

  const depth: Depth =
    (Object.keys(DEPTHS) as Array<keyof typeof DEPTHS>).find((key) => {
      const on = THINKING_OPTIONS.filter((o) => options[o.key]).map((o) => o.key);
      return on.length === DEPTHS[key].length && DEPTHS[key].every((k) => on.includes(k));
    }) ?? "eigene";
  const setDepth = (next: Depth) => {
    if (next !== "eigene") setOptions(depthOptions(next));
  };

  const fabricCount = items.filter((i) => i.source === "fabric").length;
  const tab = category === "Favoriten" || category === "Fabric (Alle)" ? category : "all";
  const department = tab === "all" && category !== "all" ? category : "";
  const missing = detail?.fields.filter((f) => f.required && !(values[f.id] ?? "").trim()).map((f) => f.label) ?? [];
  const status = !detail ? "Wähle links eine Vorlage." : missing.length ? `Noch offen: ${missing.join(", ")}` : "Alles ausgefüllt";

  const area = (label: string, value: string, set: (v: string) => void, placeholder: string) => (
    <label className="block">
      <span className="mb-1 block text-[13px] font-semibold">{label}</span>
      <textarea value={value} onChange={(e) => set(e.target.value)} rows={2} placeholder={placeholder} className={FIELD} />
    </label>
  );

  return (
    <Modal
      open
      onClose={closeDialog}
      size="2xl"
      title="Prompt Studio"
      subtitle={loading ? "Vorlagen werden geladen …" : `${items.length.toLocaleString("de-DE")} Vorlagen`}
      footer={
        <>
          <span className="mr-auto text-xs text-[var(--ds-text-muted)]">{status}</span>
          <Button variant="secondary" disabled={!preview} onClick={() => void copyPreview()}>
            <Copy className="h-3.5 w-3.5" />
            {copied ? "Kopiert" : "Kopieren"}
          </Button>
          <Button variant="primary" disabled={!preview} onClick={applyToChat}>
            <CornerDownLeft className="h-3.5 w-3.5" />
            In den Chat
          </Button>
        </>
      }
    >
      <div className="-mx-5 -my-5 flex h-[68vh] overflow-hidden">
        <div className="flex w-[260px] shrink-0 flex-col gap-2 border-r border-[var(--ds-border)] p-3">
          <Input
            id="sp-search-input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Vorlage suchen"
            aria-label="Vorlage suchen"
            leadingIcon={<Search className="h-3.5 w-3.5" />}
          />
          <PillFilter<string>
            items={[
              { id: "all", label: "Alle" },
              { id: "Favoriten", label: "Favoriten", count: favorites.size },
              { id: "Fabric (Alle)", label: "Fabric", count: fabricCount },
            ]}
            value={tab}
            onChange={setCategory}
            aria-label="Anzeigen"
          />
          <Select value={department} onChange={(e) => setCategory(e.target.value || "all")} aria-label="Fachbereich">
            <option value="">Alle Fachbereiche</option>
            {categories.map(([cat, count]) => (
              <option key={cat} value={cat}>
                {cat} ({count})
              </option>
            ))}
          </Select>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {!filtered.length ? <p className="py-6 text-center text-xs text-[var(--ds-text-muted)]">{loading ? "Lädt …" : "Keine Treffer."}</p> : null}
            {filtered.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => pickItem(item)}
                aria-pressed={selectedKey === item.key}
                title={`${item.category} · ${item.source === "fabric" ? "Fabric" : "Studio"}`}
                className={cn(
                  "w-full cursor-pointer rounded-[10px] border px-3 py-2 text-left",
                  selectedKey === item.key ? "border-[var(--ds-text-primary)]" : "border-transparent hover:border-[var(--ds-border)]",
                )}
              >
                <span className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-[13px] font-semibold">{item.name || item.id}</span>
                  {favorites.has(item.key) ? <Star className="h-3.5 w-3.5 shrink-0 fill-current" aria-label="Favorit" /> : null}
                </span>
                {item.description ? <span className="block truncate text-xs text-[var(--ds-text-muted)]">{item.description}</span> : null}
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-0 flex-[3] space-y-3 overflow-y-auto p-4">
          {loadError ? <Hint tone="bad">{loadError}</Hint> : null}
          {detailLoading ? <p className="py-10 text-center text-[13px] text-[var(--ds-text-muted)]">Lädt …</p> : null}
          {!detail && !detailLoading ? <p className="py-16 text-center text-[13px] text-[var(--ds-text-muted)]">Wähle links eine Vorlage, dann erscheinen hier die Felder.</p> : null}
          {detail && !detailLoading ? (
            <>
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-semibold">{detail.title}</h3>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(`${detail.source}:${detail.id}`)}
                    aria-pressed={favorites.has(`${detail.source}:${detail.id}`)}
                    aria-label="Als Favorit merken"
                    title="Als Favorit merken"
                    className="cursor-pointer p-1"
                  >
                    <Star className={cn("h-4 w-4", favorites.has(`${detail.source}:${detail.id}`) && "fill-current")} />
                  </button>
                </div>
                {detail.description ? <p className="text-[13px] text-[var(--ds-text-muted)]">{detail.description}</p> : null}
                {detail.fallbackUsed ? <Chip tone="warn">Ersatzvorlage, Original nicht erreichbar</Chip> : null}
              </div>

              {detail.fields.map((field) => (
                <label key={field.id} className="block">
                  <span className="mb-1 block text-[13px] font-semibold">
                    {field.label}
                    {field.required ? " *" : ""}
                  </span>
                  {field.type === "multiline" || field.type === "textarea" ? (
                    <textarea
                      value={values[field.id] ?? ""}
                      onChange={(e) => setValues((v) => ({ ...v, [field.id]: e.target.value }))}
                      placeholder={field.placeholder}
                      rows={4}
                      className={FIELD}
                    />
                  ) : field.options ? (
                    <Select value={values[field.id] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [field.id]: e.target.value }))} className="w-full">
                      <option value="">—</option>
                      {field.options.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Input value={values[field.id] ?? ""} onChange={(e) => setValues((v) => ({ ...v, [field.id]: e.target.value }))} placeholder={field.placeholder} />
                  )}
                </label>
              ))}

              {area("Das soll am Ende stimmen", optSuccess, setOptSuccess, "Woran du merkst, dass das Ergebnis gut ist")}

              <div>
                <span className="mb-1 block text-[13px] font-semibold">Gründlichkeit</span>
                <PillFilter<Depth>
                  items={[
                    { id: "schnell", label: "Schnell" },
                    { id: "normal", label: "Normal" },
                    { id: "gruendlich", label: "Gründlich" },
                  ]}
                  value={depth}
                  onChange={setDepth}
                  aria-label="Gründlichkeit"
                />
              </div>

              <div className="space-y-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.docx,.doc,.txt,.csv,.json,.md,.py,.js,.html,.yaml,.yml"
                  className="hidden"
                  onChange={(e) => {
                    void onFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
                  <Paperclip className="h-3.5 w-3.5" aria-hidden />
                  Anhang hinzufügen
                </Button>
                {attachments.length ? (
                  <p className="text-xs text-[var(--ds-text-muted)]">
                    {attachChars.toLocaleString("de-DE")} von {MAX_ATTACH_CHARS.toLocaleString("de-DE")} Zeichen
                  </p>
                ) : null}
                {attachments.map((a, i) => (
                  <div key={`${a.name}-${i}`} className="flex items-center justify-between gap-2 text-[13px]">
                    <span className="truncate">{a.name}</span>
                    <button type="button" aria-label={`Anhang ${a.name} entfernen`} onClick={() => setAttachments((prev) => prev.filter((_, j) => j !== i))} className="cursor-pointer p-1">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <Fold label="Weitere Angaben" hint="Stil, Denkweisen, Kontext, Beispiele">
                <div className="space-y-3 pt-2">
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ["analytical", "Analytisch"],
                        ["creative", "Kreativ"],
                        ["professional", "Professionell"],
                        ["thorough", "Gründlich"],
                      ] as const
                    ).map(([key, label]) => (
                      <Button key={key} variant="secondary" size="sm" onClick={() => applyPreset(key)}>
                        {label}
                      </Button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[13px]">
                    {THINKING_OPTIONS.map((opt) => (
                      <label key={opt.key} className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(options[opt.key])}
                          onChange={(e) => setOptions((prev) => ({ ...prev, [opt.key]: e.target.checked }))}
                          className="accent-[var(--ds-text-primary)]"
                        />
                        {t(opt.labelKey, opt.fallback)}
                      </label>
                    ))}
                  </div>
                  <label className="flex items-center justify-between gap-2 text-[13px]">
                    Anzahl Beispiele
                    <input
                      id="sp-opt-examples-count"
                      type="number"
                      min={0}
                      max={10}
                      value={examplesCount}
                      onChange={(e) => setExamplesCount(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
                      className={cn(FIELD, "w-20! text-center")}
                    />
                  </label>
                  {area("Kontext und Vorwissen", optContext, setOptContext, "Hintergrund, der wichtig ist")}
                  {area("Beispiel für den Stil", optExamples, setOptExamples, "So soll es klingen oder aussehen")}
                  <Button variant="ghost" size="sm" onClick={resetAdvanced}>
                    Alles zurücksetzen
                  </Button>
                </div>
              </Fold>
            </>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-[2] flex-col border-l border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-4">
          <p className="mb-2 text-[13px] font-semibold">So sieht dein Prompt aus</p>
          <div className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap text-[13px] leading-relaxed select-text">
            {preview ? boldInputs(preview, [...Object.values(values), optSuccess, optContext, optExamples]) : <span className="text-[var(--ds-text-muted)]">Die Vorschau füllt sich beim Tippen.</span>}
          </div>
          {preview ? (
            <p className="pt-2 text-xs text-[var(--ds-text-muted)]">
              {preview.length.toLocaleString("de-DE")} Zeichen{previewLocal ? " · im Browser zusammengesetzt" : ""}
            </p>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
