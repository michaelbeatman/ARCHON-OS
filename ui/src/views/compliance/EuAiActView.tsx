import { useCallback, useEffect, useState } from "react";
import { FileDown, RefreshCw, Scale, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, KpiTile } from "@/components/ui";
import { apiFetch } from "@/lib/api";

interface AiActStats {
  total_systems?: number;
  high_risk_count?: number;
  literacy_entries?: number;
  compliance_score?: number;
}

interface AiActSystemRow {
  id: string;
  name?: string;
  risk_class?: string;
  purpose?: string;
  art50_transparency?: boolean;
}

export function EuAiActView() {
  const [stats, setStats] = useState<AiActStats>({});
  const [systems, setSystems] = useState<AiActSystemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, inv] = await Promise.allSettled([
        apiFetch<AiActStats>("/api/v1/governance/ai-act/stats"),
        apiFetch<{ items?: AiActSystemRow[]; systems?: AiActSystemRow[] }>("/api/v1/governance/ai-act/inventory"),
      ]);
      if (s.status === "fulfilled") setStats(s.value || {});
      if (inv.status === "fulfilled") {
        const rows = inv.value.items || inv.value.systems || [];
        setSystems(Array.isArray(rows) ? rows : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "EU-AI-Act Daten nicht ladbar.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
            <Scale className="h-4 w-4 text-[var(--accent-primary)]" />
            EU AI Act & GoBD Compliance Studio
          </h1>
          <p className="text-[11px] text-[var(--text-muted)]">
            Risikoklassifizierung (Annex III), Art.-4-Kompetenzregister, Art.-50-Transparenz & 1-Klick-Verfahrensdoku
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => void load()} disabled={loading}>
            <RefreshCw className="h-3.5 w-3.5" />
            Aktualisieren
          </Button>
          <a
            href="/api/v1/governance/compliance/verfahrensdokumentation.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            <FileDown className="h-3.5 w-3.5" />
            GoBD / EU-AI-Act PDF
          </a>
        </div>
      </header>

      {error && <p className="text-xs text-[var(--status-danger)]">{error}</p>}

      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <KpiTile label="Registrierte Systeme" value={String(stats.total_systems ?? systems.length)} icon={<ShieldCheck className="h-4 w-4" />} />
        <KpiTile label="High-Risk (Annex III)" value={String(stats.high_risk_count ?? 0)} icon={<Scale className="h-4 w-4" />} />
        <KpiTile label="Art.-4 Schulungen" value={String(stats.literacy_entries ?? 0)} icon={<ShieldCheck className="h-4 w-4" />} />
        <KpiTile label="Compliance-Score" value={`${stats.compliance_score ?? 100}%`} icon={<ShieldCheck className="h-4 w-4" />} />
      </div>

      <Card className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-3.5">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
          <span className="text-xs font-bold text-[var(--text-primary)]">KI-System-Inventar</span>
          <Badge tone="neutral">{systems.length}</Badge>
        </div>
        <div className="flex-1 space-y-2 overflow-y-auto pr-1">
          {systems.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">Keine Systemeinträge gefunden.</p>
          ) : (
            systems.map((sys) => {
              const high = String(sys.risk_class || "").toUpperCase().includes("HIGH");
              return (
                <div
                  key={sys.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">{sys.name || sys.id}</div>
                    {sys.purpose && <div className="text-[11px] text-[var(--text-muted)]">{sys.purpose}</div>}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {sys.art50_transparency && <Badge tone="info">Art. 50</Badge>}
                    <Badge tone={high ? "danger" : "success"}>{sys.risk_class || "MINIMAL"}</Badge>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}

export default EuAiActView;
