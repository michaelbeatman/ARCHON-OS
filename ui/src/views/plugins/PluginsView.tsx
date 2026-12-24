/**
 * PluginsView — Einheitliches 3-Spalten ARCX v1.1 Extension Studio.
 *
 * Links:  Kategorisierte Liste aller installierten ARCX-Extensions (inkl. Core-Hooks, ERP, Media, Robotik/IoT)
 * Mitte:  Parameter- & Steuerungs-Editor (Aktivieren, sichere .env-API-Keys, Einstellungen, Ports, Adapter, Dry-Run)
 * Rechts: Banner mit Logo/Icon, Metadaten, GitHub-Quelle & gerenderte README.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  ExternalLink,
  FlaskConical,
  KeyRound,
  Plus,
  Puzzle,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import {
  Badge,
  Button,
  Input,
  MarkdownView,
  PageHeader,
  PageShell,
  Select,
  Switch,
  SyncHeaderButton,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { AexCreateImportModal } from "./ArcxCreateImportModal";
import {
  ADAPTER_LABELS,
  PLUGIN_THEME_BUCKETS,
  themeForCategory,
  type AexItem,
} from "./arcxTypes";

export function PluginsView() {
  const { t } = useI18n();
  const [items, setItems] = useState<AexItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Linke Spalte: Suche, Themen-Filter & Auswahl
  const [query, setQuery] = useState("");
  const [searchUnlocked, setSearchUnlocked] = useState(false);
  const [themeId, setThemeId] = useState("all");
  const [selectedId, setSelectedId] = useState("");
  const [importOpen, setImportOpen] = useState(false);

  // Mittlere Spalte: Editierbarer Draft für das gewählte Plugin
  const [busy, setBusy] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<Record<string, unknown>>({});
  const [newSettingKey, setNewSettingKey] = useState("");
  const [newSettingVal, setNewSettingVal] = useState("");
  const [inputDefaults, setInputDefaults] = useState<Record<string, string>>({});
  const [endpointDraft, setEndpointDraft] = useState("");
  const [commandDraft, setCommandDraft] = useState("");
  const [topicDraft, setTopicDraft] = useState("");
  const [timeoutDraft, setTimeoutDraft] = useState("120");
  const [networkDraft, setNetworkDraft] = useState<"none" | "local" | "allowlist">("none");
  const [surfaceEnabledDraft, setSurfaceEnabledDraft] = useState(false);
  const [surfaceSlotDraft, setSurfaceSlotDraft] = useState<"none" | "sidebar" | "operations_tab">("none");
  const [surfaceLabelDraft, setSurfaceLabelDraft] = useState("");
  const [surfaceUrlDraft, setSurfaceUrlDraft] = useState("");
  const [secretInputs, setSecretInputs] = useState<Record<string, string>>({});
  const [testResult, setTestResult] = useState<string | null>(null);

  // Rechte Spalte: README
  const [readmeMd, setReadmeMd] = useState("");
  const [readmeSource, setReadmeSource] = useState("");
  const [readmeLoading, setReadmeLoading] = useState(false);

  const loadCatalog = useCallback(async (preferredId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ items?: AexItem[] }>("/api/aex");
      const list = (Array.isArray(data?.items) ? data.items : []).filter((i) => i.valid);
      setItems(list);
      setSelectedId((prev) => {
        const target = preferredId || prev;
        if (target && list.some((i) => i.manifest.id === target)) return target;
        return list[0]?.manifest.id ?? "";
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "ARCX-Katalog konnte nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const bucket = PLUGIN_THEME_BUCKETS.find((b) => b.id === themeId);
    return items.filter((item) => {
      const mf = item.manifest;
      if (bucket && bucket.id !== "all") {
        const cat = (mf.category || "general").toLowerCase();
        if (!bucket.categories.includes(cat)) return false;
      }
      if (!q) return true;
      const hay = [
        mf.id,
        mf.name,
        mf.description,
        mf.category,
        mf.adapter.type,
        mf.adapter.protocol,
        ...(mf.ui?.tags ?? []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, query, themeId]);

  const selected = useMemo(
    () => items.find((i) => i.manifest.id === selectedId) ?? filtered[0] ?? null,
    [items, selectedId, filtered],
  );

  // Draft synchronisieren sobald ein anderes Plugin ausgewählt wird
  useEffect(() => {
    if (!selected) return;
    const mf = selected.manifest;
    setSettingsDraft({ ...(mf.settings ?? {}) });
    const inp: Record<string, string> = {};
    for (const [k, port] of Object.entries(mf.inputs ?? {})) {
      inp[k] = port.default === undefined || port.default === null ? "" : String(port.default);
    }
    setInputDefaults(inp);
    setEndpointDraft(mf.adapter.endpoint || mf.adapter.module_path || mf.adapter.wasm_path || "");
    setCommandDraft((mf.adapter.command ?? []).join(" "));
    setTopicDraft(mf.adapter.topic || mf.adapter.ros_action || "");
    setTimeoutDraft(String(mf.adapter.timeout_sec ?? 120));
    setNetworkDraft(mf.adapter.network ?? "none");
    setSurfaceEnabledDraft(Boolean(mf.ui?.surface?.enabled));
    setSurfaceSlotDraft(mf.ui?.surface?.slot ?? "none");
    setSurfaceLabelDraft(mf.ui?.surface?.label || mf.name);
    setSurfaceUrlDraft(mf.ui?.surface?.iframe_url || "");
    setSecretInputs({});
    setTestResult(null);
  }, [selected?.manifest.id, selected?.sha256]);

  const loadReadme = useCallback(async (aexId: string, remote = false) => {
    setReadmeLoading(true);
    try {
      const res = await apiFetch<{ markdown?: string; source?: string }>(
        `/api/aex/${encodeURIComponent(aexId)}/readme${remote ? "?remote=true" : ""}`,
      );
      setReadmeMd(res.markdown || "");
      setReadmeSource(res.source || "");
    } catch (e) {
      setReadmeMd(`*README konnte nicht geladen werden:* ${e instanceof Error ? e.message : "Fehler"}`);
    } finally {
      setReadmeLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selected?.manifest.id) {
      void loadReadme(selected.manifest.id, false);
    }
  }, [selected?.manifest.id, loadReadme]);

  const handleToggle = async (item: AexItem, nextEnabled: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/aex/${encodeURIComponent(item.manifest.id)}/toggle`, {
        method: "POST",
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      setNotice(`${item.manifest.name}: ${nextEnabled ? "aktiviert" : "deaktiviert"}.`);
      window.dispatchEvent(new CustomEvent("archon:aex-updated"));
      await loadCatalog(item.manifest.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Umschalten fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const mf = selected.manifest;
      const nextInputs = { ...(mf.inputs ?? {}) };
      for (const [k, v] of Object.entries(inputDefaults)) {
        if (nextInputs[k]) {
          nextInputs[k] = { ...nextInputs[k]!, default: v };
        }
      }
      const nextAdapter = {
        ...mf.adapter,
        timeout_sec: Math.max(5, Number(timeoutDraft) || 120),
        network: networkDraft,
      };
      if (mf.adapter.type === "cli") {
        nextAdapter.command = commandDraft.trim().split(/\s+/).filter(Boolean);
      } else if (mf.adapter.type === "python_module") {
        nextAdapter.module_path = endpointDraft.trim();
      } else if (mf.adapter.type === "wasm") {
        nextAdapter.wasm_path = endpointDraft.trim();
      } else if (["http", "a2a", "mqtt", "ros2"].includes(mf.adapter.type)) {
        nextAdapter.endpoint = endpointDraft.trim();
      }
      if (mf.adapter.type === "mqtt") nextAdapter.topic = topicDraft.trim();
      if (mf.adapter.type === "ros2") nextAdapter.ros_action = topicDraft.trim();

      const hasSurfaceIntent =
        Boolean(mf.ui?.surface) || surfaceEnabledDraft || surfaceSlotDraft !== "none" || Boolean(surfaceUrlDraft.trim());
      const nextExpose = Array.from(
        new Set([
          ...(mf.expose_as ?? ["workflow_node", "agent_tool"]),
          ...(hasSurfaceIntent ? ["ui_surface"] : []),
        ]),
      );
      const nextUi = {
        ...(mf.ui ?? {}),
        ...(hasSurfaceIntent
          ? {
              surface: {
                enabled: surfaceEnabledDraft,
                slot: surfaceSlotDraft,
                sidebar_section: mf.ui?.surface?.sidebar_section ?? "extensions",
                embed_mode: mf.builtin && mf.ui?.surface?.embed_mode === "native_route" ? "native_route" : "iframe_sandbox",
                label: surfaceLabelDraft.trim() || mf.name,
                subtitle: mf.ui?.surface?.subtitle || (mf.description ?? "").slice(0, 60),
                route: mf.builtin && mf.ui?.surface?.embed_mode === "native_route" ? mf.ui?.surface?.route || "" : "",
                iframe_url: surfaceUrlDraft.trim(),
              },
            }
          : {}),
      };

      await apiFetch(`/api/aex/${encodeURIComponent(mf.id)}/config`, {
        method: "PUT",
        body: JSON.stringify({
          expose_as: nextExpose,
          ui: nextUi,
          settings: settingsDraft,
          inputs: nextInputs,
          adapter: nextAdapter,
        }),
      });
      setNotice(`Konfiguration für „${mf.name}“ gespeichert.`);
      window.dispatchEvent(new CustomEvent("archon:aex-updated"));
      await loadCatalog(mf.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Speichern fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCredentials = async () => {
    if (!selected) return;
    const toSend: Record<string, string> = {};
    for (const [k, v] of Object.entries(secretInputs)) {
      if (v.trim()) toSend[k] = v.trim();
    }
    if (Object.keys(toSend).length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/aex/${encodeURIComponent(selected.manifest.id)}/credentials`, {
        method: "POST",
        body: JSON.stringify({ secrets: toSend }),
      });
      setSecretInputs({});
      setNotice("API-Keys / Zugangsdaten sicher in .env (0600) gespeichert.");
      await loadCatalog(selected.manifest.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Zugangsdaten konnten nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  };

  const handleDryRunTest = async () => {
    if (!selected) return;
    setBusy(true);
    setTestResult(null);
    try {
      const res = await apiFetch<{ status: string; content?: string; error?: string }>(
        `/api/aex/${encodeURIComponent(selected.manifest.id)}/test`,
        { method: "POST", body: JSON.stringify({ params: inputDefaults }) },
      );
      setTestResult(res.content || res.error || JSON.stringify(res));
    } catch (e) {
      setTestResult(`Fehler: ${e instanceof Error ? e.message : "Dry-Run fehlgeschlagen"}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    if (!window.confirm(`Extension „${selected.manifest.name}“ wirklich entfernen?`)) return;
    setBusy(true);
    try {
      await apiFetch(`/api/aex/${encodeURIComponent(selected.manifest.id)}`, { method: "DELETE" });
      setNotice(`Extension „${selected.manifest.name}“ entfernt.`);
      window.dispatchEvent(new CustomEvent("archon:aex-updated"));
      await loadCatalog();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Entfernen fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const activeCount = items.filter((i) => i.manifest.enabled !== false).length;
  const selectedTheme = selected ? themeForCategory(selected.manifest.category) : PLUGIN_THEME_BUCKETS[0]!;
  const bannerColor = selected?.manifest.ui?.banner_color || selectedTheme.accent;

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={
            <span className="flex items-center gap-2.5">
              <Puzzle className="h-6 w-6 shrink-0 text-[var(--ds-accent)]" aria-hidden />
              {t("view.plugins.title", "Erweiterungen & ARCX v1.1 Studio")}
            </span>
          }
          subtitle="Archon Extension Standard (ARCX) & ARCHON-NEXUS — Core-Hooks, ERP, Media, OCR, WASM, A2A, MQTT & ROS 2"
          onHelp={() => openContextHelp("plugins")}
          badge={
            <Badge tone="neutral" className="font-mono font-sans! text-xs">
              {activeCount} / {items.length} aktiv
            </Badge>
          }
          actions={
            <>
              <Button variant="primary" size="sm" onClick={() => setImportOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                ARCHON-NEXUS / Neu
              </Button>
              <SyncHeaderButton
                onClick={() => void loadCatalog(selectedId)}
                disabled={loading}
                spinning={loading}
                title="ARCX-Katalog neu laden (Sync)"
              />
            </>
          }
        />
      }
    >
      {/* Meldungsleiste */}
      {(error || notice) && (
        <div className="flex flex-col gap-1.5 border-b border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-4 py-2 text-xs">
          {error && <div className="text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">{error}</div>}
          {notice && (
            <div className="flex items-center justify-between text-[var(--ds-success)] dark:text-[var(--ds-success)]">
              <span>{notice}</span>
              <button type="button" onClick={() => setNotice(null)} className="cursor-pointer underline">
                OK
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3-Spalten Master-Detail-Docs Layout (volle Seitenhöhe, wie Agentenkader) */}
      <div className="grid h-full min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden p-3 lg:grid-cols-[300px_minmax(0,1fr)_390px] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[310px_minmax(0,1fr)_440px]">
        {/* ==================== SPALTE 1 (LINKS): THEMEN & LISTE ==================== */}
        <aside className="flex h-full min-h-0 flex-col overflow-hidden rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)]">
          <div className="space-y-2 border-b border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/40 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ds-text-muted)]" />
              <Input
                type="search"
                name="arcx_extension_filter_search"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                data-form-type="other"
                readOnly={!searchUnlocked}
                onFocus={() => setSearchUnlocked(true)}
                onMouseDown={() => setSearchUnlocked(true)}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ARCX, Adapter, Thema suchen…"
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {PLUGIN_THEME_BUCKETS.map((b) => {
                const isActive = themeId === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setThemeId(b.id)}
                    className={cn(
                      "cursor-pointer rounded-full border px-2 py-0.5 text-xs font-semibold transition",
                      isActive
                        ? "border-[var(--ds-accent)] bg-[var(--accent-soft)] text-[var(--ds-accent)]"
                        : "border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]",
                    )}
                  >
                    {b.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
            {filtered.map((item) => {
              const mf = item.manifest;
              const isSelected = selected?.manifest.id === mf.id;
              const isOn = mf.enabled !== false;
              const adapterLabel = ADAPTER_LABELS[mf.adapter.type] ?? mf.adapter.type.toUpperCase();
              return (
                <button
                  key={mf.id}
                  type="button"
                  onClick={() => setSelectedId(mf.id)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-2.5 rounded-[var(--ds-radius-md)] border px-2.5 py-2 text-left transition",
                    isSelected
                      ? "border-[var(--ds-accent)] bg-[var(--ds-bg-surface)] shadow-xs"
                      : "border-transparent hover:border-[var(--ds-border)] hover:bg-[var(--ds-bg-surface)]/60",
                  )}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--ds-bg-subtle)] text-base">
                    {mf.ui?.icon || "🧩"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          "h-2 w-2 shrink-0 rounded-full",
                          isOn ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600",
                        )}
                      />
                      <span className="truncate text-xs font-semibold text-[var(--ds-text-primary)]">
                        {mf.name}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--ds-text-muted)]">
                      <span className="rounded bg-[var(--ds-bg-subtle)] px-1 font-mono font-sans! font-bold">
                        {adapterLabel}
                      </span>
                      <span className="truncate">{mf.category}</span>
                      {mf.safety?.side_effects === "physical_actuation" && (
                        <span className="text-[var(--ds-warning)] font-bold">⚠ PHY</span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
            {!loading && filtered.length === 0 && (
              <p className="py-8 text-center text-xs text-[var(--ds-text-muted)]">
                Keine Extension für diesen Filter gefunden.
              </p>
            )}
          </div>
        </aside>

        {/* ==================== SPALTE 2 (MITTE): PARAMETER & ZUGANGSDATEN ==================== */}
        <section className="flex h-full min-h-0 flex-col overflow-y-auto rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4">
          {!selected ? (
            <div className="py-12 text-center text-xs text-[var(--ds-text-muted)]">
              Wähle links eine Extension aus, um Parameter, Zugangsdaten und Adapter zu konfigurieren.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Kopfzeile mit Aktivieren-Switch & Aktionen */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/50 p-3">
                <div className="flex items-center gap-3">
                  <Switch
                    checked={selected.manifest.enabled !== false}
                    onCheckedChange={(v) => void handleToggle(selected, v)}
                    disabled={busy}
                  />
                  <div>
                    <div className="text-sm font-bold text-[var(--ds-text-primary)]">
                      {selected.manifest.name}
                    </div>
                    <div className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                      {selected.manifest.id} · {selected.manifest.enabled !== false ? "Aktiv" : "Deaktiviert"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="secondary" size="xs" onClick={() => void handleDryRunTest()} disabled={busy}>
                    <FlaskConical className="h-3.5 w-3.5" />
                    Dry-Run Test
                  </Button>
                  <Button variant="primary" size="xs" onClick={() => void handleSaveConfig()} disabled={busy}>
                    <Save className="h-3.5 w-3.5" />
                    Speichern
                  </Button>
                  {!(selected.manifest.builtin && selected.manifest.adapter.type === "core_hook") && (
                    <Button variant="ghost" size="xs" onClick={() => void handleDelete()} disabled={busy} title="Entfernen">
                      <Trash2 className="h-3.5 w-3.5 text-[var(--ds-danger)]" />
                    </Button>
                  )}
                </div>
              </div>

              {testResult && (
                <div className="rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2.5 font-mono font-sans! text-xs text-[var(--ds-text-secondary)] dark:text-[var(--ds-text-secondary)]">
                  {testResult}
                </div>
              )}

              {/* Safety & Governance Profil */}
              <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[var(--ds-text-primary)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--ds-success)]" />
                  Safety &amp; Governance (ARCX v1.1)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge
                    tone={
                      selected.manifest.safety?.side_effects === "physical_actuation"
                        ? "danger"
                        : selected.manifest.safety?.side_effects === "read_only"
                          ? "success"
                          : "warning"
                    }
                  >
                    Wirkung: {selected.manifest.safety?.side_effects ?? "read_only"}
                  </Badge>
                  <Badge tone={selected.manifest.trust_tier === "host_verified" ? "info" : "neutral"}>
                    Tier: {selected.manifest.trust_tier ?? "sandboxed"}
                  </Badge>
                  {selected.manifest.safety?.require_hitl && <Badge tone="warning">HITL Pflicht</Badge>}
                  {selected.manifest.safety?.require_passkey && <Badge tone="danger">FIDO2 Passkey Pflicht</Badge>}
                  {selected.manifest.safety?.simulate_first && <Badge tone="info">Simulate-First (Digital Twin)</Badge>}
                </div>
              </div>

              {/* API-Keys & Zugangsdaten (.env, 0600) */}
              {(selected.credential_status?.length ?? 0) > 0 && (
                <div className="space-y-2.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] p-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ds-text-primary)]">
                      <KeyRound className="h-4 w-4 text-[var(--ds-accent)]" />
                      API-Keys &amp; Zugangsdaten (sicher in <code>.env</code>)
                    </span>
                    <Button variant="primary" size="xs" onClick={() => void handleSaveCredentials()} disabled={busy}>
                      Keys speichern
                    </Button>
                  </div>
                  {selected.credential_status!.map((cred) => (
                    <div key={cred.env_key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--ds-text-primary)]">
                          {cred.label} <code className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">({cred.env_key})</code>
                        </span>
                        <Badge tone={cred.configured ? "success" : cred.required ? "danger" : "neutral"}>
                          {cred.configured ? "✓ Konfiguriert" : cred.required ? "Fehlt (Pflicht)" : "Optional"}
                        </Badge>
                      </div>
                      <Input
                        type="password"
                        name={`arcx_secret_${cred.env_key}`}
                        autoComplete="new-password"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        value={secretInputs[cred.env_key] ?? ""}
                        onChange={(e) => setSecretInputs((prev) => ({ ...prev, [cred.env_key]: e.target.value }))}
                        placeholder={cred.configured ? "•••••••• (leer lassen zum Behalten)" : cred.description || "Neuen Wert eingeben…"}
                        className="h-8 text-xs font-mono font-sans!"
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Einstellungen (settings) */}
              <div className="space-y-2.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] p-3">
                <div className="text-xs font-bold text-[var(--ds-text-primary)]">Einstellungen (Settings)</div>
                {Object.keys(settingsDraft).length === 0 ? (
                  <p className="text-xs text-[var(--ds-text-muted)]">Keine Einstellungen hinterlegt.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {Object.entries(settingsDraft).map(([k, val]) => (
                      <label key={k} className="flex flex-col gap-1 text-xs">
                        <span className="font-mono font-sans! text-xs font-semibold text-[var(--ds-text-muted)]">{k}</span>
                        {typeof val === "boolean" ? (
                          <div className="flex h-8 items-center gap-2">
                            <Switch
                              checked={val}
                              onCheckedChange={(checked) => setSettingsDraft((prev) => ({ ...prev, [k]: checked }))}
                            />
                            <span>{val ? "Aktiv" : "Aus"}</span>
                          </div>
                        ) : (
                          <Input
                            type={typeof val === "number" ? "number" : "text"}
                            value={String(val ?? "")}
                            onChange={(e) =>
                              setSettingsDraft((prev) => ({
                                ...prev,
                                [k]: typeof val === "number" ? Number(e.target.value) : e.target.value,
                              }))
                            }
                            className="h-8 text-xs"
                          />
                        )}
                      </label>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1.5 pt-1">
                  <Input
                    value={newSettingKey}
                    onChange={(e) => setNewSettingKey(e.target.value)}
                    placeholder="Neuer Key"
                    className="h-7 w-36 text-xs font-mono font-sans!"
                  />
                  <Input
                    value={newSettingVal}
                    onChange={(e) => setNewSettingVal(e.target.value)}
                    placeholder="Wert"
                    className="h-7 flex-1 text-xs"
                  />
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => {
                      if (!newSettingKey.trim()) return;
                      setSettingsDraft((prev) => ({ ...prev, [newSettingKey.trim()]: newSettingVal }));
                      setNewSettingKey("");
                      setNewSettingVal("");
                    }}
                  >
                    <Plus className="h-3 w-3" />
                  </Button>
                </div>
              </div>

              {/* Übergabeparameter (inputs Defaults) */}
              {Object.keys(selected.manifest.inputs ?? {}).length > 0 && (
                <div className="space-y-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] p-3">
                  <div className="text-xs font-bold text-[var(--ds-text-primary)]">Übergabeparameter (Defaults für Workflows &amp; Tools)</div>
                  <div className="grid grid-cols-1 gap-2">
                    {Object.entries(selected.manifest.inputs ?? {}).map(([k, port]) => (
                      <label key={k} className="flex flex-col gap-0.5 text-xs">
                        <span className="flex items-center gap-1.5 font-mono font-sans! text-xs font-semibold">
                          <span>{k}</span>
                          <Badge tone="neutral">{port.type}</Badge>
                          {port.required && <Badge tone="warning">Pflicht</Badge>}
                        </span>
                        <Input
                          value={inputDefaults[k] ?? ""}
                          onChange={(e) => setInputDefaults((prev) => ({ ...prev, [k]: e.target.value }))}
                          placeholder={port.description || "Standardwert…"}
                          className="h-8 text-xs"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* Menüpunkt & Ansicht (ARCX UI-Surface — Opt-In) */}
              <div className="space-y-2.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--ds-text-primary)]">
                    Menüpunkt &amp; Ansicht (ARCX UI-Surface)
                  </span>
                  <Switch checked={surfaceEnabledDraft} onCheckedChange={setSurfaceEnabledDraft} disabled={busy} />
                </div>
                <p className="text-xs text-[var(--ds-text-muted)]">
                  Strenges Opt-In: Blendet diese Erweiterung als eigenen Menüpunkt oder Operations-Tab in dein Archon ein (externe Ansichten laufen strikt isoliert in einer Sandbox).
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--ds-text-muted)]">Platzierung im Menü</span>
                    <Select
                      value={surfaceSlotDraft}
                      onChange={(e) => setSurfaceSlotDraft(e.target.value as "none" | "sidebar" | "operations_tab")}
                      className="h-8 text-xs"
                    >
                      <option value="none">Kein Menüpunkt (nur Workflow/Tool)</option>
                      <option value="sidebar">Linke Seitenleiste (eigener Menüpunkt)</option>
                      <option value="operations_tab">Operations (eigener Tab)</option>
                    </Select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--ds-text-muted)]">Menü-Titel</span>
                    <Input
                      value={surfaceLabelDraft}
                      onChange={(e) => setSurfaceLabelDraft(e.target.value)}
                      placeholder={selected.manifest.name}
                      className="h-8 text-xs"
                    />
                  </label>
                </div>
                {!(selected.manifest.builtin && selected.manifest.ui?.surface?.embed_mode === "native_route") && (
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--ds-text-muted)]">Ansichts-URL (lokal / Sandbox-iframe)</span>
                    <Input
                      value={surfaceUrlDraft}
                      onChange={(e) => setSurfaceUrlDraft(e.target.value)}
                      placeholder="http://127.0.0.1:8188"
                      className="h-8 font-mono font-sans! text-xs"
                    />
                  </label>
                )}
              </div>

              {/* Adapter & Verbindung */}
              <div className="space-y-2.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--ds-text-primary)]">Adapter &amp; Laufzeit</span>
                  <Badge tone="info">
                    {ADAPTER_LABELS[selected.manifest.adapter.type] ?? selected.manifest.adapter.type}
                    {selected.manifest.adapter.protocol ? ` · ${selected.manifest.adapter.protocol}` : ""}
                  </Badge>
                </div>
                {selected.manifest.adapter.type === "cli" ? (
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--ds-text-muted)]">Befehl (Argv)</span>
                    <Input value={commandDraft} onChange={(e) => setCommandDraft(e.target.value)} className="h-8 font-mono font-sans! text-xs" />
                  </label>
                ) : selected.manifest.adapter.type !== "core_hook" ? (
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--ds-text-muted)]">
                      {selected.manifest.adapter.type === "python_module" ? "Modulpfad" : selected.manifest.adapter.type === "wasm" ? "WASM-Datei" : "Endpoint / Broker-URL"}
                    </span>
                    <Input value={endpointDraft} onChange={(e) => setEndpointDraft(e.target.value)} className="h-8 font-mono font-sans! text-xs" />
                  </label>
                ) : null}

                {(selected.manifest.adapter.type === "mqtt" || selected.manifest.adapter.type === "ros2") && (
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--ds-text-muted)]">
                      {selected.manifest.adapter.type === "mqtt" ? "MQTT-Topic" : "ROS 2 Topic / Action"}
                    </span>
                    <Input value={topicDraft} onChange={(e) => setTopicDraft(e.target.value)} className="h-8 font-mono font-sans! text-xs" />
                  </label>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--ds-text-muted)]">Timeout (Sek.)</span>
                    <Input type="number" min={5} max={3600} value={timeoutDraft} onChange={(e) => setTimeoutDraft(e.target.value)} className="h-8 text-xs" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs">
                    <span className="text-[var(--ds-text-muted)]">Netzwerk-Policy</span>
                    <Select value={networkDraft} onChange={(e) => setNetworkDraft(e.target.value as "none" | "local" | "allowlist")} className="h-8 text-xs">
                      <option value="none">none (Offline / Zero-Egress)</option>
                      <option value="local">local (127.0.0.1 / Docker-Netz)</option>
                      <option value="allowlist">allowlist (Egress-Firewall)</option>
                    </Select>
                  </label>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* ==================== SPALTE 3 (RECHTS): BANNER, QUELLE & README ==================== */}
        <aside className="flex h-full min-h-0 flex-col overflow-y-auto rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)]">
          {selected && (
            <div className="flex min-h-full flex-col">
              {/* Banner oben drüber mit Logo/Icon */}
              <div
                className="relative flex flex-col gap-2 px-4 py-5 text-white"
                style={{
                  background: `linear-gradient(135deg, ${bannerColor} 0%, #0f172a 100%)`,
                }}
              >
                <div className="flex items-center gap-3">
                  {selected.manifest.ui?.logo_url ? (
                    <img
                      src={selected.manifest.ui.logo_url}
                      alt={selected.manifest.name}
                      className="h-12 w-12 rounded-xl bg-white/95 object-contain p-1.5 shadow"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 text-2xl backdrop-blur-xs">
                      {selected.manifest.ui?.icon || "🧩"}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold leading-tight">{selected.manifest.name}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-white/85">
                      <span className="rounded bg-white/20 px-1.5 py-0.5 font-mono font-sans!">v{selected.manifest.version || "1.0.0"}</span>
                      <span className="rounded bg-white/20 px-1.5 py-0.5">{selected.manifest.license || "MIT"}</span>
                      <span className="rounded bg-white/20 px-1.5 py-0.5">{selectedTheme.label}</span>
                    </div>
                  </div>
                </div>
                <p className="text-xs leading-snug text-white/90">{selected.manifest.description}</p>
              </div>

              {/* Metadaten, Quelle & Schnittstellen */}
              <div className="flex flex-1 flex-col space-y-3 p-4 text-xs">
                <div className="space-y-1.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3">
                  <div className="font-bold text-[var(--ds-text-primary)]">Quelle &amp; Schnittstellen</div>
                  {selected.manifest.source?.repo_url && (
                    <a
                      href={selected.manifest.source.repo_url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 truncate text-xs font-medium text-[var(--ds-accent)] hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      {selected.manifest.source.repo_url}
                    </a>
                  )}
                  {selected.manifest.source?.homepage && (
                    <a
                      href={selected.manifest.source.homepage}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 truncate text-xs font-medium text-[var(--ds-accent)] hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      {selected.manifest.source.homepage}
                    </a>
                  )}
                  <div className="flex flex-wrap gap-1 pt-1">
                    {(selected.manifest.expose_as ?? []).map((tKey) => (
                      <Badge key={tKey} tone="neutral">
                        {tKey}
                      </Badge>
                    ))}
                    {(selected.core_hook_info?.wired_hooks ?? []).map((h) => (
                      <Badge key={h} tone="info">
                        hook:{h}
                      </Badge>
                    ))}
                  </div>
                  <div className="pt-1 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                    SHA-256: {selected.sha256.slice(0, 24)}…
                  </div>
                </div>

                {/* Gerenderte README / GitHub-Dokumentation */}
                <div className="flex flex-1 flex-col space-y-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/30 p-3">
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--ds-border)] pb-2">
                    <span className="flex items-center gap-1.5 font-bold text-[var(--ds-text-primary)]">
                      <BookOpen className="h-4 w-4 text-[var(--ds-accent)]" />
                      Dokumentation (README)
                    </span>
                    {selected.manifest.source?.repo_url && (
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => void loadReadme(selected.manifest.id, true)}
                        disabled={readmeLoading}
                        title="Original-README direkt vom GitHub-Repository laden"
                      >
                        <RefreshCw className={cn("h-3 w-3", readmeLoading && "animate-spin")} />
                        GitHub README
                      </Button>
                    )}
                  </div>
                  {readmeLoading ? (
                    <p className="py-4 text-center text-xs text-[var(--ds-text-muted)]">Lade Dokumentation…</p>
                  ) : (
                    <div className="text-xs leading-relaxed">
                      <MarkdownView text={readmeMd} />
                    </div>
                  )}
                  {readmeSource && (
                    <div className="truncate border-t border-[var(--ds-border)] pt-1.5 font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                      Quelle: {readmeSource}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>

      <AexCreateImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onCreated={(newId) => {
          setNotice(`Extension „${newId}“ erfolgreich hinzugefügt.`);
          void loadCatalog(newId);
        }}
      />
    </PageShell>
  );
}

export default PluginsView;
