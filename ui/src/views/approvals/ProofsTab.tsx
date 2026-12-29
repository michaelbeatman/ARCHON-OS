import { useEffect, useState } from "react";
import { Download, Search, Trash2 } from "lucide-react";
import { Avatar, Button, Chip, ConfirmDialog, EmptyState, Fold, Hint, Input, Pane, PillFilter, Skeleton, Tabs } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { FIELD_CLASS } from "@/views/operations/NewTaskParts";
import { asRec, type Rec } from "./autonomyData";

type Tab = "inventory" | "literacy" | "pdf";
type Tier = "ALL" | "HIGH_RISK" | "SPECIFIC_TRANSPARENCY" | "MINIMAL_RISK";

const str = (r: Rec, k: string): string => (r[k] == null ? "" : String(r[k]));
const num = (r: Rec, k: string): number => Number(r[k]) || 0;
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

const TIERS: Record<Exclude<Tier, "ALL">, { chip: string; tone: "bad" | "warn" | "ok"; question: string; text: string }> = {
  HIGH_RISK: {
    chip: "Hohes Risiko",
    tone: "warn",
    question: "Warum hohes Risiko?",
    text: "Archon stuft diese Rolle vorsichtig ein. Deshalb braucht jede wichtige Entscheidung deine Zustimmung.",
  },
  SPECIFIC_TRANSPARENCY: {
    chip: "Hinweis nötig",
    tone: "warn",
    question: "Warum ein Hinweis?",
    text: "Diese Rolle erzeugt Inhalte für Menschen. Es muss erkennbar sein, dass sie von einer KI stammen.",
  },
  MINIMAL_RISK: { chip: "Gering", tone: "ok", question: "Warum gering?", text: "Diese Rolle arbeitet intern zu und entscheidet nichts allein." },
};

const OVERSIGHT: Record<string, string> = {
  PROHIBITED_BLOCKED: "Betrieb untersagt",
  MANDATORY_HITL: "Du musst zustimmen",
  HUMAN_IN_THE_LOOP: "Freigabe, bevor etwas nach außen geht",
  AUTONOMOUS_SUPERVISED: "Läuft selbst, wird überwacht und protokolliert",
};

/** „MANDATORY_HITL (…)“ wird zu einem Satz, der Zusatz bleibt erhalten. */
function oversight(value: string): string {
  const [code = "", ...rest] = value.split(" (");
  const extra = rest.join(" (").replace(/\)$/, "");
  const text = OVERSIGHT[code.trim()] ?? code;
  return extra ? `${text} (${extra})` : text;
}

export function ProofsTab() {
  const [tab, setTab] = useState<Tab>("inventory");
  const [tenant, setTenant] = useState("");
  const [snapshot, setSnapshot] = useState<Rec | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void apiFetch<Rec>("/api/v1/governance/compliance/snapshot")
      .then((data) => {
        const s = asRec(data.snapshot);
        setSnapshot(s);
        setTenant(str(s, "tenant_id"));
      })
      .catch((err) => setError(message(err)));
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs<Tab>
          items={[
            { id: "inventory", label: "Agenten" },
            { id: "literacy", label: "Schulungen" },
            { id: "pdf", label: "Verfahrensdoku" },
          ]}
          value={tab}
          onChange={setTab}
          aria-label="Nachweise"
        />
        <a
          href={`/api/v1/governance/compliance/verfahrensdokumentation.pdf?company_id=${encodeURIComponent(tenant)}`}
          target="_blank"
          rel="noopener noreferrer"
          title="Verfahrensdokumentation mit KI-Verordnung als PDF"
          className="ml-auto flex items-center gap-2 rounded-[10px] bg-[var(--ds-text-primary)] px-4 py-2 text-[13px] font-semibold text-[var(--ds-bg-surface)]"
        >
          <Download className="h-4 w-4" />
          PDF herunterladen
        </a>
      </div>
      {error ? <Hint tone="bad">{error}</Hint> : null}
      <div className="min-h-0 flex-1">
        {tab === "inventory" && <Inventory onError={setError} />}
        {tab === "literacy" && <Literacy onError={setError} />}
        {tab === "pdf" && <Documentation snapshot={snapshot} />}
      </div>
    </div>
  );
}

function Inventory({ onError }: { onError: (text: string) => void }) {
  const [items, setItems] = useState<Rec[]>([]);
  const [stats, setStats] = useState<Rec>({});
  const [guard, setGuard] = useState<Rec>({});
  const [loading, setLoading] = useState(true);
  const [tier, setTier] = useState<Tier>("ALL");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");

  useEffect(() => {
    void Promise.all([
      apiFetch<Rec>("/api/v1/governance/ai-act/inventory"),
      apiFetch<Rec>("/api/v1/governance/ai-act/stats"),
      apiFetch<Rec>("/api/v1/governance/ai-act/guardrails"),
    ])
      .then(([inv, st, gd]) => {
        setItems(Array.isArray(inv.inventory) ? (inv.inventory as Rec[]) : []);
        setStats(asRec(st.stats));
        setGuard(asRec(gd.guardrails));
      })
      .catch((err) => onError(message(err)))
      .finally(() => setLoading(false));
  }, [onError]);

  const violations = Array.isArray(guard.violations) ? guard.violations : [];
  const needle = query.trim().toLowerCase();
  const visible = items.filter(
    (it) => (tier === "ALL" || str(it, "risk_tier") === tier) && `${str(it, "agent_name")} ${str(it, "agent_id")} ${str(it, "category")}`.toLowerCase().includes(needle),
  );
  const selected = visible.find((it) => str(it, "agent_id") === selectedId) ?? visible[0] ?? null;
  const count = (t: Tier) => items.filter((it) => str(it, "risk_tier") === t).length;
  const info = (it: Rec) => TIERS[str(it, "risk_tier") as Exclude<Tier, "ALL">] ?? TIERS.MINIMAL_RISK;
  const category = (it: Rec) => str(it, "category").replace(/^\d+\.\s*/, "");
  const face = (it: Rec, size: number) => <Avatar src={`/static/avatars/${encodeURIComponent(str(it, "agent_id"))}.png`} name={str(it, "agent_name")} size={size} />;

  if (loading) return <Skeleton className="h-64 rounded-[12px]" />;

  const tiles: ReadonlyArray<[string, string, string]> = [
    ["Agenten", String(num(stats, "total_agents")), `${num(stats, "soul_hashes_pinned")} mit festgehaltener Anweisung`],
    ["Hohes Risiko", String(num(stats, "high_risk_count")), "ein Mensch muss zustimmen"],
    ["Müssen sich als KI zeigen", String(num(stats, "transparency_risk_count")), "Texte, Bilder, Chats"],
    [
      "Pflichtprüfungen",
      guard.all_guardrails_passed === true ? "bestanden" : `${violations.length} Hinweise`,
      violations.length ? "siehe unten" : "keine Hinweise",
    ],
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto lg:overflow-hidden">
      <div className="grid shrink-0 grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map(([label, value, sub]) => (
          <Pane key={label} className="px-4 py-3">
            <p className="text-xs text-[var(--ds-text-muted)]">{label}</p>
            <p className="text-[22px] font-semibold">{value}</p>
            <p className="truncate text-xs text-[var(--ds-text-muted)]">{sub}</p>
          </Pane>
        ))}
      </div>
      {violations.length ? (
        <Fold label="Hinweise der Pflichtprüfung">
          <ul className="max-h-32 list-disc overflow-auto pl-5 text-xs">
            {violations.map((v, i) => (
              <li key={i}>{typeof v === "string" ? v : Object.values(asRec(v)).join(" · ")}</li>
            ))}
          </ul>
        </Fold>
      ) : null}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)] lg:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-[240px]">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Agent suchen" aria-label="Agent suchen" leadingIcon={<Search className="h-3.5 w-3.5" />} />
            </span>
            <PillFilter<Tier>
              items={[
                { id: "ALL", label: "Alle", count: items.length },
                { id: "HIGH_RISK", label: "Hoch", count: count("HIGH_RISK") },
                { id: "SPECIFIC_TRANSPARENCY", label: "Hinweis", count: count("SPECIFIC_TRANSPARENCY") },
                { id: "MINIMAL_RISK", label: "Gering", count: count("MINIMAL_RISK") },
              ]}
              value={tier}
              onChange={setTier}
              aria-label="Risiko"
            />
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {!visible.length ? <EmptyState icon={<Search className="h-4 w-4" />} title="Niemand gefunden" /> : null}
            {visible.map((it) => (
              <button
                key={str(it, "agent_id")}
                type="button"
                onClick={() => setSelectedId(str(it, "agent_id"))}
                aria-pressed={selected === it}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-3 rounded-[12px] border bg-[var(--ds-bg-surface)] px-4 py-2.5 text-left",
                  selected === it ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
                )}
              >
                {face(it, 34)}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold">{str(it, "agent_name")}</span>
                  <span className="block truncate text-xs text-[var(--ds-text-muted)]">{category(it)}</span>
                </span>
                <Chip tone={info(it).tone}>{info(it).chip}</Chip>
              </button>
            ))}
          </div>
        </div>
        {selected ? (
          <Pane className="min-h-0 space-y-3 overflow-y-auto p-5 text-[13px]">
            <div className="flex items-center gap-3">
              {face(selected, 48)}
              <div className="min-w-0">
                <h2 className="truncate text-[16px] font-semibold">{str(selected, "agent_name")}</h2>
                <p className="truncate text-xs text-[var(--ds-text-muted)]">{category(selected)}</p>
              </div>
            </div>
            <h3 className="font-semibold">{info(selected).question}</h3>
            <p>{info(selected).text}</p>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2">
              {(
                [
                  ["Grundlage", str(selected, "legal_basis")],
                  ["Aufsicht", oversight(str(selected, "human_oversight_measure"))],
                  ["Datenschutz", str(selected, "data_protection_measures")],
                  ["Aufgabe", str(selected, "primary_purpose")],
                  ["Modell", str(selected, "underlying_model")],
                ] as const
              ).map(([label, value]) =>
                value ? (
                  <div key={label} className="contents">
                    <dt className="text-[var(--ds-text-muted)]">{label}</dt>
                    <dd className="break-words">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            <Fold label="Prüfsumme">
              <p className="text-xs break-all select-text">{str(selected, "soul_sha256") || "keine"}</p>
            </Fold>
          </Pane>
        ) : null}
      </div>
    </div>
  );
}

function Literacy({ onError }: { onError: (text: string) => void }) {
  const [entries, setEntries] = useState<Rec[]>([]);
  const [person, setPerson] = useState("");
  const [role, setRole] = useState("");
  const [module, setModule] = useState("Art. 4 EU AI Act & HITL-Freigabe");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Rec | null>(null);
  const url = "/api/v1/governance/ai-act/literacy-register";

  const load = () =>
    apiFetch<Rec>(url)
      .then((data) => setEntries(Array.isArray(data.entries) ? (data.entries as Rec[]) : []))
      .catch((err) => onError(message(err)));
  useEffect(() => {
    void load();
  }, []);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      await load();
    } catch (err) {
      onError(message(err));
    }
    setBusy(false);
  };

  const add = () =>
    run(async () => {
      await apiFetch(url, { method: "POST", body: { person_name: person.trim(), role: role.trim() || "Operator", training_module: module.trim() } });
      setPerson("");
      setRole("");
    });

  const field = (label: string, value: string, onChange: (v: string) => void) => (
    <label className="block min-w-[180px] flex-1 space-y-1">
      <span className="block text-xs font-semibold">{label}</span>
      <input value={value} disabled={busy} onChange={(e) => onChange(e.target.value)} className={FIELD_CLASS} />
    </label>
  );

  return (
    <div className="h-full space-y-3 overflow-y-auto">
      <Pane className="flex flex-wrap items-end gap-3 p-4">
        {field("Name", person, setPerson)}
        {field("Rolle", role, setRole)}
        {field("Schulung", module, setModule)}
        <Button variant="primary" disabled={busy || !person.trim()} onClick={() => void add()}>
          Eintragen
        </Button>
      </Pane>
      <Pane>
        {!entries.length ? <p className="p-4 text-[13px] text-[var(--ds-text-muted)]">Noch keine Schulungen eingetragen.</p> : null}
        {entries.map((e) => (
          <div key={str(e, "id")} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--ds-border)] px-4 py-2.5 text-[13px] last:border-b-0">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                {str(e, "person_name")} <span className="font-normal text-[var(--ds-text-muted)]">{str(e, "role")}</span>
              </span>
              <span className="block text-xs text-[var(--ds-text-muted)]">{str(e, "training_module")}</span>
            </span>
            <span className="text-xs">gültig bis {str(e, "valid_until")}</span>
            <span className="text-xs text-[var(--ds-text-muted)]" title={str(e, "certificate_sha256")}>
              {str(e, "certificate_sha256").slice(0, 14)}
            </span>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setRemoving(e)} aria-label={`Nachweis von ${str(e, "person_name")} entfernen`}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </Pane>
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          const id = str(removing ?? {}, "id");
          setRemoving(null);
          void run(() => apiFetch(`${url}/${encodeURIComponent(id)}`, { method: "DELETE" }));
        }}
        title="Nachweis löschen?"
        description={`Der Eintrag von ${str(removing ?? {}, "person_name")} wird entfernt.`}
        confirmLabel="Löschen"
        tone="danger"
      />
    </div>
  );
}

function Documentation({ snapshot }: { snapshot: Rec | null }) {
  if (!snapshot) return <Skeleton className="h-40 rounded-[12px]" />;
  const company = asRec(snapshot.company);
  const audit = asRec(snapshot.audit_chain);
  const dbs = asRec(asRec(snapshot.db_isolation).databases);
  const facts: ReadonlyArray<[string, string]> = [
    ["Mandant", str(company, "name") || str(snapshot, "tenant_id")],
    ["Dokument", str(snapshot, "document_id")],
    ["Stand", str(snapshot, "system_version")],
    ["Protokoll", audit.valid === true ? "unversehrt" : "Prüfung nötig"],
    ["Geprüfte Einträge", str(audit, "checked_blocks") || str(audit, "total_entries") || "0"],
    ["Letzte Prüfsumme", str(audit, "head_hash")],
  ];
  return (
    <div className="grid h-full gap-4 overflow-y-auto lg:grid-cols-2">
      <Pane className="self-start p-4">
        <h2 className="mb-3 text-[14px] font-semibold">Stand der Dokumentation</h2>
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-2 text-[13px]">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--ds-text-muted)]">{label}</dt>
              <dd className="break-all">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </Pane>
      <Pane className="self-start p-4">
        <h2 className="mb-3 text-[14px] font-semibold">Getrennte Datenbanken</h2>
        {Object.entries(dbs).map(([name, value]) => (
          <div key={name} className="flex gap-3 border-b border-[var(--ds-border)] py-1.5 text-[13px] last:border-b-0">
            <span className="flex-1 font-semibold">{name}</span>
            <span>{str(asRec(value), "mode")}</span>
            <span className="w-20 text-right tabular-nums">{(num(asRec(value), "size_bytes") / 1024).toFixed(1)} KB</span>
          </div>
        ))}
        {!Object.keys(dbs).length ? <p className="text-[13px] text-[var(--ds-text-muted)]">Keine Angaben.</p> : null}
      </Pane>
    </div>
  );
}
