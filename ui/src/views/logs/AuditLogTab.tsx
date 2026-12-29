import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Copy, Download, Search, Settings, ShieldCheck } from "lucide-react";
import { Avatar, Button, Chip, EmptyState, Fold, Hint, Input, Pane, Select } from "@/components/ui";
import { ApiError, apiFetch, apiFetchBlob, type AuditLogEntry, type AuditLogResponse, type AuditVerifyResponse, type HermesProfileSummary } from "@/lib/api";
import { cn } from "@/lib/cn";
import { longWhen, shortWhen, toMillis } from "@/lib/messageTime";
import { openDialog } from "@/lib/navigate";
import { auditSentence, categoryLabel } from "./auditText";
import { AUDIT_CATEGORIES, formatAuditPayloadPretty, triggerBlobDownload } from "./shared";

const PAGE = 100;
const RANGES = [
  { id: "1", label: "Heute" },
  { id: "7", label: "Letzte 7 Tage" },
  { id: "30", label: "Letzte 30 Tage" },
  { id: "0", label: "Alle Zeit" },
] as const;

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError ? `${fallback} (${err.status}): ${err.message}` : fallback);

function since(days: number): number {
  if (!days) return 0;
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  return day.getTime() - (days - 1) * 86_400_000;
}

interface Check {
  ok: boolean;
  text: string;
  at: number;
}

export function AuditLogTab({ profiles, refreshToken }: { profiles: ReadonlyArray<HermesProfileSummary>; refreshToken: number }) {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [limit, setLimit] = useState(PAGE);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("all");
  const [range, setRange] = useState("7");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(false);
  const [selectedId, setSelectedId] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ limit: String(limit) });
    if (category !== "all") params.set("category", category);
    if (search) params.set("search", search);
    try {
      const data = await apiFetch<AuditLogResponse & { total?: number }>(`/api/operations/governance/audit-log?${params}`);
      setEntries(data.entries ?? []);
      setTotal(data.total ?? 0);
      setError("");
    } catch (err) {
      setError(errorText(err, "Das Audit-Protokoll konnte nicht geladen werden"));
    }
    setLoading(false);
  }, [category, search, limit]);
  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const verify = useCallback(async () => {
    setChecking(true);
    try {
      const data = await apiFetch<AuditVerifyResponse>("/api/operations/governance/audit-log/verify", { method: "POST" });
      const result = data.verification;
      setCheck(
        result?.valid
          ? { ok: true, text: `Kette unversehrt, ${result.total_records ?? 0} Einträge`, at: Date.now() }
          : { ok: false, text: `Kette beschädigt bei Eintrag ${result?.corrupted_id ?? "?"}${result?.reason ? ` (${result.reason})` : ""}`, at: Date.now() },
      );
    } catch (err) {
      const corrupted = err instanceof ApiError && err.status === 409;
      setCheck({ ok: false, text: corrupted ? "Kette beschädigt" : errorText(err, "Prüfung nicht möglich"), at: Date.now() });
    }
    setChecking(false);
  }, []);
  useEffect(() => {
    void verify();
  }, [verify]);

  const exportAs = async (format: string) => {
    if (!format) return;
    try {
      const blob = await apiFetchBlob(`/api/operations/governance/audit-log/export?format=${format}`);
      triggerBlobDownload(blob, `archon_gobd_iso27001_audit_${Math.floor(Date.now() / 1000)}.${format}`);
    } catch (err) {
      setError(errorText(err, "Export fehlgeschlagen"));
    }
  };

  const start = since(Number(range));
  const visible = entries.filter((e) => !start || toMillis(e.timestamp) >= start);
  const selected = visible.find((e) => String(e.id) === selectedId) ?? visible[0] ?? null;
  const person = (id: string) => {
    const profile = profiles.find((p) => p.id === id);
    return { name: profile?.person_name || profile?.name || (id === "system" ? "System" : id), avatar: profile?.avatar };
  };
  const face = (id: string) =>
    id === "system" ? (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center">
        <Settings className="h-4 w-4" />
      </span>
    ) : (
      <Avatar src={person(id).avatar} name={person(id).name} size={28} />
    );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-[260px]">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Suchen" aria-label="Im Audit suchen" leadingIcon={<Search className="h-3.5 w-3.5" />} />
        </span>
        <Select aria-label="Bereich" value={category} onChange={(e) => setCategory(e.target.value)}>
          {AUDIT_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.id === "all" ? "Alle Bereiche" : c.fallback}
            </option>
          ))}
        </Select>
        <Select aria-label="Zeitraum" value={range} onChange={(e) => setRange(e.target.value)}>
          {RANGES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </Select>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {check ? (
            <>
              <Chip tone={check.ok ? "ok" : "bad"}>{check.text}</Chip>
              <span className="text-xs text-[var(--ds-text-muted)]">geprüft {shortWhen(check.at)}</span>
            </>
          ) : null}
          <Button variant="secondary" disabled={checking} onClick={() => void verify()}>
            <ShieldCheck className="h-4 w-4" />
            {checking ? "Prüft …" : "Jetzt prüfen"}
          </Button>
          <span className="flex items-center gap-1">
            <Download className="h-4 w-4" />
            <Select aria-label="Export" value="" onChange={(e) => void exportAs(e.target.value)}>
              <option value="">Export</option>
              <option value="csv">CSV</option>
              <option value="json">JSON</option>
            </Select>
          </span>
        </span>
      </div>
      {error ? <Hint tone="bad">{error}</Hint> : null}

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <Pane className="min-h-0 overflow-y-auto">
          {!visible.length ? (
            <EmptyState
              icon={<ShieldCheck className="h-4 w-4" />}
              title={loading ? "Lädt …" : "Keine Einträge"}
              description={loading || !entries.length ? undefined : "In diesem Zeitraum ist nichts passiert."}
            />
          ) : null}
          {visible.map((entry) => {
            const who = entry.agent_id || "system";
            const active = selected?.id === entry.id;
            return (
              <button
                key={String(entry.id)}
                type="button"
                onClick={() => setSelectedId(String(entry.id))}
                aria-pressed={active}
                className={cn(
                  "grid w-full cursor-pointer grid-cols-[96px_minmax(0,0.7fr)_minmax(0,1.6fr)_auto] items-center gap-3 border-b border-[var(--ds-border)] px-4 py-2 text-left text-[13px]",
                  active ? "bg-[var(--ds-bg-subtle)]" : "hover:bg-[var(--ds-bg-subtle)]",
                )}
              >
                <span className="text-[var(--ds-text-muted)]">{shortWhen(toMillis(entry.timestamp))}</span>
                <span className="flex min-w-0 items-center gap-2">
                  {face(who)}
                  <span className="truncate">{person(who).name}</span>
                </span>
                <span className="truncate">{auditSentence(entry)}</span>
                <Chip>{categoryLabel(entry.category)}</Chip>
              </button>
            );
          })}
          {entries.length >= limit && total > entries.length ? (
            <button type="button" onClick={() => setLimit((v) => v + PAGE)} className="w-full cursor-pointer px-4 py-3 text-left text-[13px] font-semibold">
              Mehr laden
            </button>
          ) : null}
        </Pane>
        {selected ? <Detail key={String(selected.id)} entry={selected} who={person(selected.agent_id || "system").name} /> : null}
      </div>
    </div>
  );
}

function Detail({ entry, who }: { entry: AuditLogEntry; who: string }) {
  const [copied, setCopied] = useState(false);
  const payload = (entry.payload_parsed ?? {}) as Record<string, unknown>;
  const taskId = typeof payload.task_id === "string" ? payload.task_id : "";
  const hash = entry.hash || entry.current_hash || "";
  const facts: ReadonlyArray<[string, string]> = [
    ["Wer", who],
    ["Bereich", categoryLabel(entry.category)],
    ["Aktion", entry.action || entry.event_type || ""],
    ["Eintrag", `Nr. ${entry.id}`],
    ["Prüfsumme", hash],
    ["Vorgänger", entry.prev_hash || "erster Eintrag"],
  ];
  const copy = () =>
    void navigator.clipboard
      ?.writeText([auditSentence(entry), longWhen(toMillis(entry.timestamp)), ...facts.map(([l, v]) => `${l}: ${v}`), formatAuditPayloadPretty(entry)].join("\n"))
      .then(() => setCopied(true));

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5 text-[13px] select-text">
        <div>
          <h2 className="text-[16px] font-semibold">{auditSentence(entry)}</h2>
          <p className="text-xs text-[var(--ds-text-muted)]">{longWhen(toMillis(entry.timestamp))}</p>
        </div>
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--ds-text-muted)]">{label}</dt>
              <dd className="break-all">{value || "—"}</dd>
            </div>
          ))}
        </dl>
        <Fold label="Rohdaten anzeigen">
          <pre className="max-h-64 overflow-auto text-xs break-all whitespace-pre-wrap">{formatAuditPayloadPretty(entry)}</pre>
        </Fold>
      </div>
      <div className="flex shrink-0 gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        <Button variant="secondary" onClick={copy}>
          <Copy className="h-4 w-4" />
          {copied ? "Kopiert" : "Kopieren"}
        </Button>
        {taskId ? (
          <span className="ml-auto">
            <Button variant="secondary" onClick={() => openDialog("openTaskDetailModal", { args: [taskId] })}>
              <ArrowRight className="h-4 w-4" />
              Zur Aufgabe
            </Button>
          </span>
        ) : null}
      </div>
    </Pane>
  );
}
