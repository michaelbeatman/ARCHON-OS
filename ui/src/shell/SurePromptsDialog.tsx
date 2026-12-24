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
import { CornerDownLeft, Copy, Layers, Paperclip, RotateCcw, Star, X } from "lucide-react";
import { Badge, Button, Input, Modal, Select } from "@/components/ui";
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
  const [options, setOptions] = useState<Record<string, boolean>>({});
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
    setOptions({});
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

  const catButton = (id: string, label: string, count: number, extra?: React.ReactNode) => (
    <button
      key={id}
      type="button"
      onClick={() => setCategory(id)}
      aria-pressed={category === id}
      className={cn(
        "flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs transition",
        category === id
          ? "border-[var(--ds-border)] bg-red-600 font-bold text-white shadow-xs"
          : "border-transparent bg-transparent font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-card)] hover:border-[var(--border)] hover:shadow-2xs",
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5 truncate">
        {extra}
        <span className="truncate">{label}</span>
      </span>
      <span className="font-mono font-sans! text-xs opacity-80">{count}</span>
    </button>
  );

  return (
    <Modal
      open
      onClose={closeDialog}
      size="2xl"
      title={
        <span className="inline-flex items-center gap-2">
          <Layers className="h-4 w-4" aria-hidden />
          {t("ui.prompt_studio.modal_title", "Archon Prompt Studio")}
        </span>
      }
      subtitle={t("ui.prompt_studio.modal_subtitle", "Vereintes Studio: Enterprise-Prompts + Fabric SOP-Analysemuster")}
      footer={
        <>
          <Button variant="secondary" size="sm" disabled={!preview} onClick={() => void copyPreview()}>
            <Copy className="h-3.5 w-3.5" />
            {copied ? t("ui.prompt_studio.copied", "Kopiert!") : t("ui.prompt_studio.copy", "Kopieren")}
          </Button>
          <Button variant="primary" size="sm" disabled={!preview} onClick={applyToChat}>
            <CornerDownLeft className="h-3.5 w-3.5" />
            {t("ui.prompt_studio.use_in_chat", "In Chat übernehmen")}
          </Button>
        </>
      }
    >
      <div className="-mx-5 -mt-5 flex h-full min-h-[60vh] flex-col overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-3">
          <div className="relative w-80 max-w-full flex-1">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("ui.prompt_studio.search_all_placeholder", "Vorlagen & SOPs durchsuchen…")}
              aria-label={t("ui.prompt_studio.search_all_placeholder", "Vorlagen & SOPs durchsuchen…")}
              className="pl-8"
            />
          </div>
          <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
            {loading ? t("ui.prompt_studio.loading", "Lade Vorlagen…") : `${filtered.length} / ${items.length}`}
          </span>
        </div>

        {loadError && (
          <p className="mx-4 mt-3 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 font-mono font-sans! text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]" role="alert">
            {loadError}
          </p>
        )}

        <div className="flex min-h-0 flex-1">
          <div className="flex w-[18%] min-w-[165px] max-w-[215px] shrink-0 flex-col overflow-y-auto border-r border-[var(--border)] bg-[var(--surface-muted)]/60 p-2">
            <div className="mb-1.5 px-2 font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              {t("ui.prompt_studio.categories", "Kategorien")}
            </div>
            {catButton("all", t("ui.prompt_studio.all_templates", "Alle Vorlagen"), items.length)}
            {catButton("Favoriten", t("ui.prompt_studio.favorites", "Favoriten"), favorites.size, <Star className="h-3.5 w-3.5 fill-amber-400 text-[var(--ds-warning)]" aria-hidden />)}
            {catButton("Fabric (Alle)", t("ui.prompt_studio.fabric_all", "Fabric (Alle)"), items.filter((i) => i.source === "fabric").length)}
            <div className="my-1.5 border-t border-[var(--border)]" />
            <div className="px-2 py-0.5 font-mono font-sans! text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              {t("ui.prompt_studio.departments_az", "Fachbereiche (A–Z)")}
            </div>
            {categories.map(([cat, count]) => catButton(cat, cat, count))}
          </div>

          <div className="flex w-[24%] min-w-[210px] max-w-[290px] shrink-0 flex-col border-r border-[var(--border)] p-2.5">
            <div className="mb-1.5 flex items-center justify-between px-1 text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
              <span>{t("ui.prompt_studio.list_heading", "Vorlagen")}</span>
              <span>{filtered.length}</span>
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {loading ? (
                <p className="py-10 text-center text-xs text-[var(--text-muted)]">{t("ui.prompt_studio.loading", "Lade Vorlagen…")}</p>
              ) : filtered.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-[var(--text-muted)]">{t("ui.prompt_studio.no_results", "Keine Treffer für diese Filterung.")}</p>
              ) : (
                filtered.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => void pickItem(item)}
                    aria-pressed={selectedKey === item.key}
                    className={cn(
                      "w-full cursor-pointer rounded-xl border p-2.5 text-left transition",
                      selectedKey === item.key
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                        : "border-[var(--border)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]",
                    )}
                  >
                    <span className="flex items-center justify-between gap-1.5">
                      <span className="truncate text-xs font-semibold text-[var(--text-primary)]">{item.name || item.id}</span>
                      {favorites.has(item.key) && <Star className="h-3 w-3 shrink-0 fill-amber-400 text-[var(--ds-warning)]" aria-hidden />}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-[var(--text-muted)]">
                      {item.category} · {item.source === "fabric" ? "Fabric" : "Studio"}
                    </span>
                    {item.description && <span className="mt-1 line-clamp-2 block text-xs text-[var(--text-secondary)]">{item.description}</span>}
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="min-w-0 flex-1 overflow-y-auto p-3.5">
            {!detail && !detailLoading && (
              <div className="flex h-full flex-col items-center justify-center py-16 text-center">
                <Layers className="mb-3 h-12 w-12 text-[var(--text-muted)]" aria-hidden />
                <p className="text-xs font-semibold text-[var(--text-muted)]">{t("ui.prompt_studio.empty_title", "Keine Vorlage ausgewählt")}</p>
                <p className="mt-1 max-w-xs text-xs text-[var(--text-muted)]">
                  {t("ui.prompt_studio.form_empty_hint", "Wähle links eine Vorlage oder SOP aus, um das Eingabeformular zu öffnen.")}
                </p>
              </div>
            )}
            {detailLoading && <p className="py-10 text-center text-xs text-[var(--text-muted)]">{t("ui.prompt_studio.loading", "Lade Vorlagen…")}</p>}
            {detail && (
              <div className="space-y-3.5">
                <div className="border-b border-[var(--border)] pb-2.5">
                  <div className="mb-1 flex items-center gap-2">
                    <Badge tone="neutral">{detail.category}</Badge>
                    <button
                      type="button"
                      onClick={() => toggleFavorite(`${detail.source}:${detail.id}`)}
                      aria-pressed={favorites.has(`${detail.source}:${detail.id}`)}
                      title={t("ui.prompt_studio.favorite_title", "Als Favorit speichern / entfernen")}
                      aria-label={t("ui.prompt_studio.favorite_title", "Als Favorit speichern / entfernen")}
                      className={cn(
                        "cursor-pointer rounded-md p-1 transition hover:bg-[var(--surface-muted)]",
                        favorites.has(`${detail.source}:${detail.id}`) ? "text-[var(--ds-warning)]" : "text-[var(--text-muted)]",
                      )}
                    >
                      <Star className={cn("h-4 w-4", favorites.has(`${detail.source}:${detail.id}`) && "fill-amber-400")} />
                    </button>
                    {detail.fallbackUsed && (
                      <Badge tone="warning">{t("ui.prompt_studio.fallback_badge", "Fallback-Template (Rohtext nicht erreichbar)")}</Badge>
                    )}
                  </div>
                  <h3 className="truncate text-base font-extrabold text-[var(--text-primary)]">{detail.title}</h3>
                  {detail.description && <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">{detail.description}</p>}
                </div>

                <div className="space-y-2.5 rounded-2xl border border-[var(--ds-border)] bg-[var(--surface-muted)]/50 p-3">
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide">
                    <span>{t("ui.prompt_studio.form_vars_title", "Formular-Variablen")}</span>
                    <span className="text-xs font-normal normal-case text-[var(--text-muted)]">{t("ui.prompt_studio.optional_fields_hint", "Optionale leere Felder fallen weg")}</span>
                  </div>
                  {detail.fields.map((field) => (
                    <label key={field.id} className="block">
                      <span className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                        {field.label}
                        {field.required ? " *" : ""}
                      </span>
                      {field.type === "multiline" || field.type === "textarea" ? (
                        <textarea
                          value={values[field.id] ?? ""}
                          onChange={(e) => setValues((v) => ({ ...v, [field.id]: e.target.value }))}
                          placeholder={field.placeholder}
                          rows={4}
                          className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-canvas)] p-2.5 text-xs text-[var(--text-primary)] focus:border-[var(--ds-border)] focus:outline-none"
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
                </div>

                <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] p-3">
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide">
                    <span className="flex items-center gap-1.5">
                      <Paperclip className="h-3.5 w-3.5" aria-hidden />
                      {t("ui.prompt_studio.attachments_title", "Dateianhänge & Dokumenten-Kontext")}
                    </span>
                    <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
                      {attachChars.toLocaleString("de-DE")} / {MAX_ATTACH_CHARS.toLocaleString("de-DE")}
                    </span>
                  </div>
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
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex w-full cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-card)] p-3 text-center transition hover:border-[var(--ds-border)]"
                  >
                    <span className="text-xs font-semibold">
                      {t("ui.prompt_studio.drop_prefix", "Dateien hier ablegen oder")} <span className="underline">{t("ui.prompt_studio.drop_action", "auswählen")}</span>
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">{t("ui.prompt_studio.drop_formats", "PDF, DOCX, TXT, CSV, JSON, MD, PY (automatische Text-Extraktion)")}</span>
                  </button>
                  {attachments.length > 0 && (
                    <ul className="space-y-1">
                      {attachments.map((a, i) => (
                        <li key={`${a.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-card)] px-2 py-1 text-xs">
                          <span className="truncate">{a.name} · {a.text.length.toLocaleString("de-DE")} Zeichen</span>
                          <button
                            type="button"
                            aria-label={`Anhang ${a.name} entfernen`}
                            onClick={() => setAttachments((prev) => prev.filter((_, j) => j !== i))}
                            className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--status-danger)]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3">
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide">
                    <span>{t("ui.prompt_studio.advanced_title", "Erweiterte Optionen & Denk-Modi")}</span>
                    <button type="button" onClick={resetAdvanced} className="cursor-pointer text-xs font-normal text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                      {t("ui.prompt_studio.reset_advanced", "Zurücksetzen")}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        ["analytical", "ui.prompt_studio.preset_analytical", "Analytisch"],
                        ["creative", "ui.prompt_studio.preset_creative", "Kreativ"],
                        ["professional", "ui.prompt_studio.preset_professional", "Professionell"],
                        ["thorough", "ui.prompt_studio.preset_thorough", "Gründlich"],
                      ] as const
                    ).map(([key, labelKey, fallback]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => applyPreset(key)}
                        className="cursor-pointer rounded-xl border border-[var(--border)] bg-[var(--surface-card)] p-2 text-left text-xs font-bold transition hover:border-[var(--border-strong)] hover:shadow-2xs"
                      >
                        {t(labelKey, fallback)}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-xs">
                    {THINKING_OPTIONS.map((opt) => (
                      <label key={opt.key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] p-1.5 transition hover:shadow-sm">
                        <input
                          type="checkbox"
                          checked={Boolean(options[opt.key])}
                          onChange={(e) => setOptions((prev) => ({ ...prev, [opt.key]: e.target.checked }))}
                          className="rounded accent-red-500"
                        />
                        <span className="leading-tight">{t(opt.labelKey, opt.fallback)}</span>
                      </label>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label htmlFor="sp-opt-examples-count" className="text-[var(--text-muted)]">
                      {t("ui.prompt_studio.examples_count", "Anzahl Beispiele:")}
                    </label>
                    <input
                      id="sp-opt-examples-count"
                      type="number"
                      min={0}
                      max={10}
                      value={examplesCount}
                      onChange={(e) => setExamplesCount(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
                      className="w-16 rounded-lg border border-[var(--border)] bg-[var(--surface-card)] px-2 py-1 text-center font-mono font-sans! text-xs focus:border-[var(--ds-border)] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-2 border-t border-[var(--border)] pt-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium">{t("ui.prompt_studio.label_context", "Zusätzlicher Kontext / Vorwissen:")}</span>
                      <textarea value={optContext} onChange={(e) => setOptContext(e.target.value)} rows={2} placeholder={t("ui.prompt_studio.ph_context", "Relevanter Hintergrund, Dokumente oder bisherige Konversation…")} className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs focus:border-[var(--ds-border)] focus:outline-none" />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium">{t("ui.prompt_studio.label_examples", "Beispiel-Ausgaben / Ziel-Stil:")}</span>
                      <textarea value={optExamples} onChange={(e) => setOptExamples(e.target.value)} rows={2} placeholder={t("ui.prompt_studio.ph_examples", "Beispiele für das gewünschte Format oder Stilistik…")} className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs focus:border-[var(--ds-border)] focus:outline-none" />
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium">{t("ui.prompt_studio.label_success", "Erfolgskriterien & Gütemaßstab:")}</span>
                      <textarea value={optSuccess} onChange={(e) => setOptSuccess(e.target.value)} rows={2} placeholder={t("ui.prompt_studio.ph_success", "Woran wird ein erfolgreiches Ergebnis gemessen (Definition of Done)…")} className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-card)] px-2.5 py-1.5 text-xs focus:border-[var(--ds-border)] focus:outline-none" />
                    </label>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="flex min-w-[260px] flex-1 flex-col bg-[var(--surface-muted)]/40 p-3.5">
            <div className="flex shrink-0 items-center justify-between gap-2 pb-2.5">
              <span className="text-xs font-bold uppercase tracking-wide">{t("ui.prompt_studio.preview_live", "Live-Vorschau")}</span>
              <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
                {preview ? `${preview.length.toLocaleString("de-DE")} Zeichen` : t("ui.prompt_studio.preview_stats_ready", "Einsatzbereit")}
                {previewLocal && preview ? ` · ${t("ui.prompt_studio.preview_local", "lokal komponiert")}` : ""}
              </span>
            </div>
            <pre className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--surface-card)] p-3 font-mono font-sans! text-xs leading-relaxed shadow-2xs select-text">
              {preview || t("ui.prompt_studio.preview_empty", "Wähle eine Vorlage, um hier die Live-Vorschau zu sehen.")}
            </pre>
            <p className="pt-2 text-xs leading-snug text-[var(--text-muted)]">
              <RotateCcw className="mr-1 inline h-3 w-3" aria-hidden />
              {t("ui.prompt_studio.preview_hint", "Server-Render (Admin) mit lokalem Fallback — 'In Chat übernehmen' fügt den Text ins aktive Eingabefeld ein.")}
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}
