import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, BookOpen, Bot, CheckCircle2, ExternalLink, Hand, RefreshCw } from "lucide-react";
import { Hint, MarkdownView, Pane, TextLink } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { themeForCategory, VERIFICATION_LABELS, type AexItem } from "./arcxTypes";
import { iconFor } from "./pluginIcons";
import { guideExcerpt, limitsFrom, portText } from "./pluginText";
import { ToolUpdateCard } from "./ToolUpdateCard";
import type { ToolUpdates } from "./toolUpdates";

/** Was das Plugin ist, womit es verbindet und wie man es einrichtet. */
export function PluginInfo({ item, updates }: { item: AexItem; updates: ToolUpdates }) {
  const mf = item.manifest;
  const tool = updates.view.items.find((t) => t.id === mf.id);
  const [readme, setReadme] = useState("");
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(false);
  const [full, setFull] = useState(false);

  const load = async (remote: boolean) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ markdown?: string; source?: string }>(`/api/aex/${encodeURIComponent(mf.id)}/readme${remote ? "?remote=true" : ""}`);
      setReadme(res.markdown || "");
      setSource(res.source || "");
    } catch (e) {
      setReadme(`*Anleitung konnte nicht geladen werden:* ${e instanceof Error ? e.message : "Fehler"}`);
    }
    setLoading(false);
  };
  useEffect(() => {
    setFull(false);
    void load(false);
  }, [mf.id]);

  const Icon = iconFor(mf.category);
  const color = mf.ui?.banner_color || themeForCategory(mf.category).accent;
  const local = (mf.adapter.network ?? "none") === "none";
  const out = portText(mf.inputs);
  const back = portText(mf.outputs);
  const limits = limitsFrom(readme);
  const state = mf.verification?.state;
  const links: Array<[string, string | undefined]> = [
    ["Doku", mf.ui?.docs_url],
    ["Quelle", mf.source?.repo_url],
    ["Webseite", mf.source?.homepage],
  ];

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="flex items-center gap-4 border-b border-[var(--ds-border)] p-4">
        {mf.ui?.logo_url ? (
          <img src={mf.ui.logo_url} alt="" className="h-12 w-12 shrink-0 rounded-[12px] border border-[var(--ds-border)] bg-white object-contain p-1.5" />
        ) : (
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] text-white" style={{ background: color }}>
            <Icon className="h-6 w-6" />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="truncate text-[18px] font-semibold">{mf.name}</h2>
          <p className="text-[13px] leading-snug text-[var(--ds-text-muted)]">{mf.description}</p>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <section className="space-y-2">
          <h3 className="text-[14px] font-semibold">Was verbunden wird</h3>
          <div className="flex items-stretch gap-2">
            <Node icon={<Bot className="h-4 w-4" />} title="Archon" sub="Agenten und Workflows" />
            <ArrowRight className="h-4 w-4 shrink-0 self-center text-[var(--ds-text-muted)]" />
            {mf.safety?.require_hitl ? (
              <>
                <Node icon={<Hand className="h-4 w-4" />} title="Freigabe" sub="du sagst vorher Ja" />
                <ArrowRight className="h-4 w-4 shrink-0 self-center text-[var(--ds-text-muted)]" />
              </>
            ) : null}
            <Node icon={<Icon className="h-4 w-4" />} title={mf.name} sub={local ? "läuft bei dir" : mf.adapter.network === "local" ? "in deinem Netz" : "Dienst im Internet"} />
          </div>
          {out || back || limits ? (
            <dl className="grid gap-3 rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 text-[13px] sm:grid-cols-3">
              {[
                ["Geht rein", out],
                ["Kommt zurück", back],
                ["Kann es nicht", limits],
              ].map(([label, text]) =>
                text ? (
                  <div key={label}>
                    <dt className="font-semibold">{label}</dt>
                    <dd className="leading-snug">{text}</dd>
                  </div>
                ) : null,
              )}
            </dl>
          ) : null}
        </section>

        {state ? (
          <Hint tone={state === "real" ? "ok" : state === "broken" ? "bad" : "warn"} icon={state === "real" ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}>
            {VERIFICATION_LABELS[state]}
            {mf.verification?.needs ? ` Braucht: ${mf.verification.needs}.` : ""}
            {mf.verification?.note ? ` ${mf.verification.note}` : ""}
          </Hint>
        ) : null}

        {tool ? <ToolUpdateCard tool={tool} updates={updates} /> : null}

        {loading && !readme ? <p className="text-xs text-[var(--ds-text-muted)]">Lädt Anleitung …</p> : null}
        {readme ? <MarkdownView text={full ? readme : guideExcerpt(readme)} /> : null}
        {!loading && !readme ? <p className="text-[13px] text-[var(--ds-text-muted)]">Für dieses Plugin gibt es noch keine Anleitung.</p> : null}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--ds-border)] px-4 py-3 text-[13px]">
        {links.map(([label, url]) =>
          url ? (
            <a key={label} href={url} target="_blank" rel="noreferrer" title={url} className="flex items-center gap-1.5 font-medium hover:underline">
              <ExternalLink className="h-3.5 w-3.5" />
              {label}
            </a>
          ) : null,
        )}
        {readme ? (
          <TextLink onClick={() => setFull((v) => !v)}>
            <BookOpen className="mr-1.5 inline h-3.5 w-3.5" />
            {full ? "Kurze Anleitung" : "Ganze Anleitung"}
          </TextLink>
        ) : null}
        {mf.source?.repo_url ? (
          <TextLink disabled={loading} onClick={() => void load(true)} title={source}>
            <RefreshCw className="mr-1.5 inline h-3.5 w-3.5" />
            Von GitHub laden
          </TextLink>
        ) : null}
        <span className="ml-auto text-xs text-[var(--ds-text-muted)]">
          {tool ? "" : `Version ${mf.version || "1.0.0"}, neu mit jedem Archon-Update · `}
          {mf.license || "MIT"}
        </span>
      </div>
    </Pane>
  );
}

function Node({ icon, title, sub }: { icon: React.ReactNode; title: string; sub: string }) {
  return (
    <div className="min-w-0 flex-1 rounded-[10px] border border-[var(--ds-border)] px-3 py-2">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold">
        {icon}
        <span className="truncate" title={title}>
          {title}
        </span>
      </p>
      <p className="text-xs text-[var(--ds-text-muted)]">{sub}</p>
    </div>
  );
}
