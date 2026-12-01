import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  FileJson,
  FileSpreadsheet,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import {
  ApiError,
  apiFetch,
  apiFetchBlob,
  type AuditLogEntry,
  type AuditLogResponse,
  type AuditVerifyResponse,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState, Input, Skeleton } from "@/components/ui";
import { AuditDetailModal } from "./AuditDetailModal";
import {
  AUDIT_CATEGORIES,
  classifyAuditTone,
  formatAuditPayloadSummary,
  triggerBlobDownload,
} from "./shared";

export function AuditLogTab() {
  const { t } = useI18n();

  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState<boolean>(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditCategory, setAuditCategory] = useState<string>("all");
  const [auditSearch, setAuditSearch] = useState<string>("");
  const [debouncedAuditSearch, setDebouncedAuditSearch] = useState<string>("");
  const [auditVerifyState, setAuditVerifyState] = useState<{
    status: "idle" | "verifying" | "valid" | "corrupted" | "error";
    text: string;
  }>({ status: "idle", text: "Kette ungeprüft" });
  const [auditExporting, setAuditExporting] = useState<boolean>(false);
  const [selectedAuditEntry, setSelectedAuditEntry] = useState<AuditLogEntry | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedAuditSearch(auditSearch.trim()), 280);
    return () => window.clearTimeout(timer);
  }, [auditSearch]);

  const fetchAuditEntries = useCallback(
    async (signal?: AbortSignal) => {
      setAuditLoading(true);
      setAuditError(null);
      const params = new URLSearchParams({ limit: "100" });
      if (auditCategory && auditCategory !== "all") params.set("category", auditCategory);
      if (debouncedAuditSearch) params.set("search", debouncedAuditSearch);
      try {
        const data = await apiFetch<AuditLogResponse>(
          `/api/operations/governance/audit-log?${params.toString()}`,
          { signal },
        );
        setAuditEntries(Array.isArray(data.entries) ? data.entries : []);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setAuditError(
          err instanceof ApiError ? `HTTP ${err.status}: ${err.message}` : "Audit-Log konnte nicht geladen werden.",
        );
      } finally {
        setAuditLoading(false);
      }
    },
    [auditCategory, debouncedAuditSearch],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchAuditEntries(controller.signal);
    return () => controller.abort();
  }, [fetchAuditEntries]);

  const handleVerifyAuditChain = useCallback(async () => {
    setAuditVerifyState({ status: "verifying", text: "Prüfe Hash-Kette..." });
    try {
      const data = await apiFetch<AuditVerifyResponse>("/api/operations/governance/audit-log/verify", {
        method: "POST",
      });
      const ver = data.verification;
      if (ver?.valid) {
        setAuditVerifyState({ status: "valid", text: `Kette intakt (${ver.total_records ?? 0} Blöcke)` });
      } else {
        setAuditVerifyState({
          status: "corrupted",
          text: `Kompromittiert bei #${ver?.corrupted_id ?? "?"}${ver?.reason ? ` (${ver.reason})` : ""}`,
        });
      }
    } catch (err) {
      setAuditVerifyState({
        status: "error",
        text: err instanceof ApiError ? `Verifikation fehlgeschlagen (${err.status})` : "Verifikation fehlgeschlagen",
      });
    }
  }, []);

  const handleExportAudit = useCallback(async (format: "json" | "csv") => {
    setAuditExporting(true);
    try {
      const blob = await apiFetchBlob(`/api/operations/governance/audit-log/export?format=${format}`);
      const stamp = Math.floor(Date.now() / 1000);
      triggerBlobDownload(blob, `archon_gobd_iso27001_audit_${stamp}.${format}`);
    } catch (err) {
      setAuditError(err instanceof ApiError ? `Export fehlgeschlagen: ${err.message}` : "Export fehlgeschlagen");
    } finally {
      setAuditExporting(false);
    }
  }, []);

  return (
    <>
      <Card className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-[var(--status-success-bg)] text-[var(--status-success)] border border-[var(--status-success-border)] flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xs sm:text-sm font-mono font-bold uppercase tracking-wider text-[var(--text-primary)]">
                  {t("view.log_stream.audit_title", "GoBD / ISO 27001 Audit-Log")}
                </h2>
                <Badge
                  tone={
                    auditVerifyState.status === "valid"
                      ? "success"
                      : auditVerifyState.status === "corrupted" || auditVerifyState.status === "error"
                        ? "danger"
                        : "neutral"
                  }
                >
                  {auditVerifyState.text}
                </Badge>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {t(
                  "view.log_stream.audit_subtitle",
                  "Lückenlose SHA-256 Hash-Kette für System-, Rollen-, API-Key- & Finanzaktionen",
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <Button size="sm" variant="secondary" disabled={auditExporting} onClick={() => void handleExportAudit("json")}>
              <FileJson className="w-3.5 h-3.5" />
              JSON
            </Button>
            <Button size="sm" variant="secondary" disabled={auditExporting} onClick={() => void handleExportAudit("csv")}>
              <FileSpreadsheet className="w-3.5 h-3.5" />
              CSV
            </Button>
            <Button size="sm" variant="secondary" disabled={auditLoading} onClick={() => void fetchAuditEntries()}>
              <RefreshCw className={cn("w-3.5 h-3.5", auditLoading && "animate-spin")} />
              Aktualisieren
            </Button>
            <Button
              size="sm"
              variant="success"
              disabled={auditVerifyState.status === "verifying"}
              onClick={() => void handleVerifyAuditChain()}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Kette verifizieren
            </Button>
          </div>
        </div>

        <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {AUDIT_CATEGORIES.map((cat) => {
              const active = auditCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setAuditCategory(cat.id)}
                  className={cn(
                    "px-2.5 py-1 rounded-[var(--radius-sm)] text-xs font-mono transition-colors cursor-pointer",
                    active
                      ? "bg-[var(--text-primary)] text-[var(--surface-canvas)] font-semibold"
                      : "bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {t(cat.i18nKey, cat.fallback)}
                </button>
              );
            })}
          </div>

          <div className="w-64 max-w-full">
            <Input
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder={t("view.log_stream.ph_audit_search", "Aktion, Agent, Payload filtern...")}
              leadingIcon={<Search className="w-3.5 h-3.5" />}
              className="font-mono"
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto archon-scroll bg-[var(--surface-canvas)] p-3 select-text">
          {auditError && (
            <EmptyState
              icon={<ShieldAlert className="w-4 h-4 text-[var(--status-danger)]" />}
              title="Audit-Log konnte nicht geladen werden"
              description={auditError}
              action={
                <Button size="xs" onClick={() => void fetchAuditEntries()}>
                  Erneut laden
                </Button>
              }
            />
          )}

          {!auditError && auditLoading && auditEntries.length === 0 && (
            <div className="space-y-2 p-3">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          )}

          {!auditError && !auditLoading && auditEntries.length === 0 && (
            <EmptyState icon={<ShieldCheck className="w-4 h-4" />} title="Keine passenden Audit-Transaktionen gefunden" />
          )}

          {!auditError && auditEntries.length > 0 && (
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] overflow-hidden">
              <table className="w-full text-left font-mono text-xs border-collapse">
                <thead>
                  <tr className="bg-[var(--surface-muted)] border-b border-[var(--border-subtle)] text-[var(--text-muted)] text-[11px]">
                    <th className="py-2.5 px-3 font-semibold"># ID</th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t("view.log_stream.audit_col_timestamp", "Zeitstempel")}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t("view.log_stream.audit_col_category", "Kategorie")}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t("view.log_stream.audit_col_agent", "Agent / Initiator")}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t("view.log_stream.audit_col_action", "Aktion & Prüfpfad")}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">
                      {t("view.log_stream.audit_col_hash", "SHA-256 Block-Hash")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {auditEntries.map((entry) => {
                    const hashFull = entry.hash || entry.current_hash || "";
                    const hashShort = hashFull ? `${hashFull.slice(0, 16)}...` : "GENESIS";
                    const ts = entry.timestamp ? entry.timestamp.replace("T", " ").slice(0, 19) : "--";
                    return (
                      <tr
                        key={String(entry.id)}
                        onClick={() => setSelectedAuditEntry(entry)}
                        title="Klicken für vollständigen GoBD-Revisionsnachweis"
                        className="hover:bg-[var(--surface-muted)] transition-colors cursor-pointer"
                      >
                        <td className="py-2.5 px-3 font-bold text-[var(--text-primary)]">#{entry.id}</td>
                        <td className="py-2.5 px-3 text-[11px] text-[var(--text-muted)] whitespace-nowrap">{ts}</td>
                        <td className="py-2.5 px-3">
                          <Badge tone={classifyAuditTone(entry.category)}>
                            {(entry.category || "system").toUpperCase()}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[var(--status-info)]">
                          {entry.agent_id || "system"}
                        </td>
                        <td className="py-2.5 px-3 text-[var(--text-primary)]">
                          <span className="px-1.5 py-0.5 rounded-[var(--radius-xs)] bg-[var(--surface-muted)] font-bold text-[10px] mr-1.5">
                            {entry.action || entry.event_type || "--"}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            {formatAuditPayloadSummary(entry)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] font-semibold text-[var(--status-success)] whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-success)]" />
                            {hashShort}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      {selectedAuditEntry && (
        <AuditDetailModal entry={selectedAuditEntry} onClose={() => setSelectedAuditEntry(null)} />
      )}
    </>
  );
}
