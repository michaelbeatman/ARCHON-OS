/* EU-AI-Act-/GoBD-Compliance-Panel nativ (P5c, 14.12.2026) — ersetzt das
 * Classic-M49-Studio (eu_ai_act_studio.js) als Tab in der
 * Approval-Policies-Ansicht (statt als injizierte Modal-Kachel).
 *
 * Verträge:
 *   GET    /api/v1/governance/ai-act/inventory → {inventory[]}
 *   GET    /api/v1/governance/ai-act/stats     → {stats{total_agents, high_risk_count, transparency_risk_count, soul_hashes_pinned}}
 *   GET    /api/v1/governance/ai-act/guardrails → {guardrails{all_guardrails_passed, violations[]}}
 *   GET|POST /api/v1/governance/ai-act/literacy-register (+DELETE /{id})
 *   GET    /api/v1/governance/compliance/snapshot → {snapshot{...}}
 *   GET    /api/v1/governance/compliance/verfahrensdokumentation.pdf?company_id=
 */

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy } from "../settings/SettingsKit";

type Rec = Record<string, unknown>;
const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
const sStr = (r: Rec, k: string): string =>
  typeof r[k] === "string" ? (r[k] as string) : r[k] == null ? "" : String(r[k]);
const sNum = (r: Rec, k: string): number => {
  const n = typeof r[k] === "number" ? (r[k] as number) : parseFloat(sStr(r, k));
  return Number.isFinite(n) ? n : 0;
};

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-amber-500";

type Tab = "inventory" | "literacy" | "pdf";

function tierBadge(tier: string, t: (k: string, f: string) => string): { text: string; cls: string } {
  if (tier === "HIGH_RISK")
    return { text: t("ui.eu_ai_act_studio.badge_high_risk", "HIGH RISK (Anh. III)"), cls: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)]" };
  if (tier === "SPECIFIC_TRANSPARENCY")
    return { text: t("ui.eu_ai_act_studio.badge_transparency", "TRANSPARENZ (Art. 50)"), cls: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)]" };
  return { text: t("ui.eu_ai_act_studio.badge_minimal", "MINIMAL (Art. 95)"), cls: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)]" };
}

export function CompliancePanel() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>("inventory");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Inventory
  const [inventory, setInventory] = useState<Rec[]>([]);
  const [stats, setStats] = useState<Rec>({});
  const [guardPassed, setGuardPassed] = useState<boolean | null>(null);
  const [guardViolations, setGuardViolations] = useState(0);
  const [riskFilter, setRiskFilter] = useState("ALL");
  const [invLoading, setInvLoading] = useState(false);

  // Literacy
  const [entries, setEntries] = useState<Rec[]>([]);
  const [litPerson, setLitPerson] = useState("");
  const [litRole, setLitRole] = useState("");
  const [litModule, setLitModule] = useState(t("ui.eu_ai_act_studio.default_module", "Art. 4 EU AI Act & HITL-Freigabe"));
  const [litBusy, setLitBusy] = useState(false);

  // PDF/Snapshot
  const [snapshot, setSnapshot] = useState<Rec | null>(null);
  const [snapLoading, setSnapLoading] = useState(false);

  const loadInventory = async () => {
    setInvLoading(true);
    setError(null);
    try {
      const [inv, st, gd] = await Promise.all([
        apiFetch<Rec>("/api/v1/governance/ai-act/inventory"),
        apiFetch<Rec>("/api/v1/governance/ai-act/stats"),
        apiFetch<Rec>("/api/v1/governance/ai-act/guardrails"),
      ]);
      setInventory(Array.isArray(inv.inventory) ? (inv.inventory as Rec[]) : []);
      setStats(asRec(st.stats));
      const g = asRec(gd.guardrails);
      setGuardPassed(g.all_guardrails_passed === true);
      setGuardViolations(Array.isArray(g.violations) ? g.violations.length : 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInvLoading(false);
    }
  };

  const loadLiteracy = async () => {
    setError(null);
    try {
      const data = await apiFetch<Rec>("/api/v1/governance/ai-act/literacy-register");
      setEntries(Array.isArray(data.entries) ? (data.entries as Rec[]) : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const loadSnapshot = async () => {
    setSnapLoading(true);
    setError(null);
    try {
      const data = await apiFetch<Rec>("/api/v1/governance/compliance/snapshot");
      setSnapshot(asRec(data.snapshot));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSnapLoading(false);
    }
  };

  useEffect(() => {
    if (tab === "inventory") void loadInventory();
    else if (tab === "literacy") void loadLiteracy();
    else void loadSnapshot();
    // Tabwechsel lädt jeweils frisch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const addLiteracy = async () => {
    if (!litPerson.trim()) return;
    setLitBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/v1/governance/ai-act/literacy-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          person_name: litPerson.trim(),
          role: litRole.trim() || "Operator",
          training_module: litModule.trim(),
        }),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setLitPerson("");
      setLitRole("");
      setNotice(t("view.approvals.literacy_added", "Kompetenznachweis eingetragen."));
      void loadLiteracy();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLitBusy(false);
    }
  };

  const deleteLiteracy = async (id: string) => {
    if (!window.confirm(t("ui.eu_ai_act_studio.confirm_remove", "Diesen Art.-4-Kompetenznachweis wirklich löschen?"))) return;
    setLitBusy(true);
    try {
      const r = await fetch(`/api/v1/governance/ai-act/literacy-register/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setNotice(t("view.approvals.literacy_deleted", "Kompetenznachweis gelöscht."));
      void loadLiteracy();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLitBusy(false);
    }
  };

  const filteredInventory = inventory.filter((it) => riskFilter === "ALL" || sStr(it, "risk_tier") === riskFilter);
  const snapCompany = snapshot ? asRec(snapshot.company) : {};
  const snapAudit = snapshot ? asRec(snapshot.audit_chain) : {};
  const snapDbs = snapshot ? asRec(asRec(snapshot.db_isolation).databases) : {};
  const tenantId = snapshot ? sStr(snapshot, "tenant_id") : "";

  const KPI = ({ label, value, cls = "" }: { label: string; value: string; cls?: string }) => (
    <div className="rounded-lg border border-[var(--border)] p-2.5">
      <div className="text-xs uppercase opacity-65">{label}</div>
      <div className={`mt-0.5 font-mono font-sans! text-base font-bold ${cls}`}>{value}</div>
    </div>
  );

  const filterBtn = (id: string, label: string, activeCls: string) => (
    <button
      key={id}
      type="button"
      onClick={() => setRiskFilter(id)}
      className={`cursor-pointer rounded border border-[var(--border)] px-2.5 py-1 ${riskFilter === id ? `font-bold ${activeCls}` : ""}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-1.5 text-[var(--ds-warning)]">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-wide">
              {t("ui.eu_ai_act_studio.modal_title", "EU AI Act Compliance-Engine & GoBD-Verfahrensdokumentation (M49)")}
            </h2>
            <p className="text-xs opacity-70">
              {t("ui.eu_ai_act_studio.modal_subtitle", "Verordnung (EU) 2024/1689 (Art. 4, 6, Anhang III, Art. 50) · GoBD Rz. 151 ff. · SHA-256 Merkle-Beweis")}
            </p>
          </div>
        </div>
        <a
          href={`/api/v1/governance/compliance/verfahrensdokumentation.pdf?company_id=${encodeURIComponent(tenantId)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg bg-gradient-to-r from-red-600 to-amber-500 px-4 py-2 text-xs font-bold text-white shadow transition hover:opacity-95"
        >
          {t("ui.eu_ai_act_studio.quick_pdf_btn", "GoBD + EU AI Act PDF herunterladen")}
        </a>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-2">
        {(
          [
            ["inventory", t("ui.eu_ai_act_studio.tab_inventory", "1. KI-Risikoregister & SOUL-Hashes")],
            ["literacy", t("ui.eu_ai_act_studio.tab_literacy", "2. Art. 4 KI-Kompetenznachweis")],
            ["pdf", t("ui.eu_ai_act_studio.tab_pdf", "3. Verfahrensdokumentation & GoBD-Prüfung")],
          ] as Array<[Tab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              tab === id ? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] font-bold" : "border-[var(--border)] hover:border-[var(--ds-border)]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <Banner tone="danger" title={error} onDismiss={() => setError(null)} />}
      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}

      {tab === "inventory" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <KPI label={t("ui.eu_ai_act_studio.kpi_total", "Spezialisten gesamt")} value={String(sNum(stats, "total_agents"))} />
            <KPI label={t("ui.eu_ai_act_studio.kpi_high_risk", "Anhang III High-Risk")} value={String(sNum(stats, "high_risk_count"))} cls="text-[var(--ds-danger)]" />
            <KPI label={t("ui.eu_ai_act_studio.kpi_transparency", "Art. 50 Transparenz")} value={String(sNum(stats, "transparency_risk_count"))} cls="text-[var(--ds-warning)]" />
            <KPI label={t("ui.eu_ai_act_studio.kpi_soul_pinned", "SOUL-SHA256 gepinnt")} value={String(sNum(stats, "soul_hashes_pinned"))} />
            <div className={`rounded-lg border p-2.5 ${guardPassed ? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]" : "border-[var(--ds-border)]"}`}>
              <div className="text-xs uppercase opacity-65">{t("ui.eu_ai_act_studio.kpi_guardrails", "Pflicht-Guardrails")}</div>
              <div className={`mt-0.5 font-mono font-sans! text-xs font-bold ${guardPassed ? "text-[var(--ds-success)]" : "text-[var(--ds-warning)]"}`}>
                {invLoading
                  ? "…"
                  : guardPassed
                    ? t("ui.eu_ai_act_studio.guardrails_verified", "VERIFIZIERT")
                    : t("ui.eu_ai_act_studio.guardrails_notices", "{count} Hinweise", { count: guardViolations })}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="mr-1 opacity-70">{t("ui.eu_ai_act_studio.filter_label", "Filter:")}</span>
            {filterBtn("ALL", t("ui.eu_ai_act_studio.filter_all", "Alle ({count})", { count: inventory.length }), "border-[var(--ds-border)]")}
            {filterBtn("HIGH_RISK", t("ui.eu_ai_act_studio.filter_high", "Anhang III High-Risk"), "border-[var(--ds-border)]")}
            {filterBtn("SPECIFIC_TRANSPARENCY", t("ui.eu_ai_act_studio.filter_transparency", "Art. 50 Transparenz"), "border-[var(--ds-border)]")}
            {filterBtn("MINIMAL_RISK", t("ui.eu_ai_act_studio.filter_minimal", "Art. 95 Minimal"), "border-[var(--ds-border)]")}
          </div>
          <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-black/5 text-xs dark:bg-white/5">
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_specialist", "Spezialist")}</th>
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_domain", "Domäne")}</th>
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_risk_tier", "Risikoklasse")}</th>
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_oversight", "Aufsichts-Gate")}</th>
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_soul", "SOUL-SHA256")}</th>
                </tr>
              </thead>
              <tbody>
                {invLoading ? (
                  <tr>
                    <td colSpan={5} className="p-4 text-center opacity-60">
                      {t("ui.eu_ai_act_studio.loading_msg", "Lade Live-Compliance-Daten...")}
                    </td>
                  </tr>
                ) : filteredInventory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-4 text-center opacity-60">
                      {t("view.approvals.compliance_inventory_empty", "Keine Spezialisten in dieser Risikoklasse.")}
                    </td>
                  </tr>
                ) : (
                  filteredInventory.map((it, i) => {
                    const badge = tierBadge(sStr(it, "risk_tier"), t);
                    return (
                      <tr key={sStr(it, "agent_id") || i} className="border-b border-[var(--border)] transition hover:bg-black/5 dark:hover:bg-white/5">
                        <td className="p-2">
                          <div className="font-semibold">{sStr(it, "agent_name")}</div>
                          <div className="font-mono font-sans! text-xs opacity-65">{sStr(it, "agent_id")}</div>
                        </td>
                        <td className="p-2 opacity-80">{sStr(it, "category")}</td>
                        <td className="p-2">
                          <span className={`rounded border px-2 py-0.5 font-mono font-sans! text-xs font-semibold ${badge.cls}`}>{badge.text}</span>
                        </td>
                        <td className="p-2 text-xs">{sStr(it, "human_oversight_measure").split("(")[0]}</td>
                        <td className="p-2 font-mono font-sans! text-xs opacity-80">{sStr(it, "soul_sha256").slice(0, 14)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "literacy" && (
        <div className="space-y-3">
          <div className="space-y-2 rounded-lg border border-[var(--border)] p-3">
            <div className="font-semibold">
              {t("ui.eu_ai_act_studio.lit_form_title", "Neuen KI-Kompetenznachweis nach Art. 4 EU AI Act protokollieren (revisionssicher via GoBD-Hashkette)")}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <input className={inputCls} placeholder={t("ui.eu_ai_act_studio.ph_person", "Name / Funktionsträger")} aria-label={t("ui.eu_ai_act_studio.ph_person", "Name / Funktionsträger")} value={litPerson} disabled={litBusy} onChange={(e) => setLitPerson(e.target.value)} />
              <input className={inputCls} placeholder={t("ui.eu_ai_act_studio.ph_role", "Rolle (z. B. GF / Operator)")} aria-label={t("ui.eu_ai_act_studio.ph_role", "Rolle (z. B. GF / Operator)")} value={litRole} disabled={litBusy} onChange={(e) => setLitRole(e.target.value)} />
              <input className={inputCls} placeholder={t("ui.eu_ai_act_studio.ph_module", "Schulungs-/Einweisungsmodul")} aria-label={t("ui.eu_ai_act_studio.ph_module", "Schulungs-/Einweisungsmodul")} value={litModule} disabled={litBusy} onChange={(e) => setLitModule(e.target.value)} />
              <Button size="sm" variant="primary" onClick={() => void addLiteracy()} disabled={litBusy || !litPerson.trim()} className="bg-amber-600 hover:bg-amber-500">
                <Busy pending={litBusy}>{t("ui.eu_ai_act_studio.lit_add_btn", "Nachweis eintragen")}</Busy>
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-black/5 text-xs dark:bg-white/5">
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_person", "Person / Funktion")}</th>
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_role", "Rolle")}</th>
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_module", "Kompetenzmodul")}</th>
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_valid_until", "Gültig bis")}</th>
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_cert_hash", "Zertifikats-SHA256")}</th>
                  <th className="p-2 font-semibold">{t("ui.eu_ai_act_studio.col_action", "Aktion")}</th>
                </tr>
              </thead>
              <tbody>
                {entries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-4 text-center opacity-60">
                      {t("view.approvals.literacy_empty", "Noch keine Kompetenznachweise eingetragen.")}
                    </td>
                  </tr>
                ) : (
                  entries.map((e, i) => (
                    <tr key={sStr(e, "id") || i} className="border-b border-[var(--border)]">
                      <td className="p-2 font-semibold">{sStr(e, "person_name")}</td>
                      <td className="p-2">{sStr(e, "role")}</td>
                      <td className="p-2">{sStr(e, "training_module")}</td>
                      <td className="p-2 font-mono font-sans!">{sStr(e, "valid_until")}</td>
                      <td className="p-2 font-mono font-sans! text-xs">{sStr(e, "certificate_sha256").slice(0, 14)}</td>
                      <td className="p-2">
                        <button
                          type="button"
                          disabled={litBusy}
                          onClick={() => void deleteLiteracy(sStr(e, "id"))}
                          className="cursor-pointer rounded border border-[var(--border)] px-2 py-0.5 text-xs transition hover:border-[var(--ds-border)] disabled:opacity-50"
                        >
                          {t("ui.eu_ai_act_studio.remove_btn", "Entfernen")}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "pdf" && (
        <div className="space-y-3">
          {snapLoading || !snapshot ? (
            <p className="p-4 font-mono font-sans! text-xs opacity-60">{t("ui.eu_ai_act_studio.loading_msg", "Lade Live-Compliance-Daten...")}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3.5">
                <div>
                  <div className="text-sm font-bold">
                    {t("ui.eu_ai_act_studio.pdf_title", "Prüferfertige Verfahrensdokumentation (GoBD Rz. 151 ff. + EU AI Act)")}
                  </div>
                  <div className="mt-0.5 opacity-75">
                    {t("ui.eu_ai_act_studio.pdf_tenant", "Aktiver Mandant:")} <strong>{sStr(snapCompany, "name") || tenantId}</strong> ·{" "}
                    {t("ui.eu_ai_act_studio.pdf_doc_id", "Dokument-ID:")} <span className="font-mono font-sans!">{sStr(snapshot, "document_id")}</span>
                  </div>
                </div>
                <a
                  href={`/api/v1/governance/compliance/verfahrensdokumentation.pdf?company_id=${encodeURIComponent(tenantId)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-gradient-to-r from-red-600 to-amber-500 px-4 py-2 text-xs font-bold text-white shadow"
                >
                  {t("ui.eu_ai_act_studio.pdf_export_btn", "1-Klick PDF-Export starten")}
                </a>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 rounded-lg border border-[var(--border)] p-3">
                  <div className="text-xs font-bold tracking-wider uppercase opacity-70">
                    {t("ui.eu_ai_act_studio.merkle_title", "GoBD Merkle-Hashkette (M21)")}
                  </div>
                  <div>
                    {t("ui.eu_ai_act_studio.status_label", "Status:")}{" "}
                    <strong className={snapAudit.valid === true ? "text-[var(--ds-success)]" : "text-[var(--ds-danger)]"}>
                      {snapAudit.valid === true
                        ? t("ui.eu_ai_act_studio.merkle_valid", "MATHEMATISCH UNVERSEHRT")
                        : t("ui.eu_ai_act_studio.merkle_check", "PRÜFUNG ERFORDERLICH")}
                    </strong>
                  </div>
                  <div>
                    {t("ui.eu_ai_act_studio.checked_blocks", "Geprüfte Blöcke:")}{" "}
                    <span className="font-mono font-sans!">{sStr(snapAudit, "checked_blocks") || sStr(snapAudit, "total_entries") || "0"}</span>
                  </div>
                  <div className="font-mono font-sans! text-xs break-all opacity-75">
                    {t("ui.eu_ai_act_studio.head_hash", "Head-Hash:")} {sStr(snapAudit, "head_hash")}
                  </div>
                </div>
                <div className="space-y-1.5 rounded-lg border border-[var(--border)] p-3">
                  <div className="text-xs font-bold tracking-wider uppercase opacity-70">
                    {t("ui.eu_ai_act_studio.db_iso_title", "Physische Mandanten-DB-Isolation (M43)")}
                  </div>
                  <table className="w-full text-left text-xs">
                    <tbody>
                      {Object.entries(snapDbs).map(([k, v]) => {
                        const row = asRec(v);
                        return (
                          <tr key={k} className="border-b border-[var(--border)]">
                            <td className="py-1 font-mono font-sans! font-semibold">{k}</td>
                            <td className="py-1">{sStr(row, "mode")}</td>
                            <td className="py-1 text-right font-mono font-sans!">{(sNum(row, "size_bytes") / 1024).toFixed(1)} KB</td>
                          </tr>
                        );
                      })}
                      {Object.keys(snapDbs).length === 0 && (
                        <tr>
                          <td className="py-1 opacity-60">{t("view.approvals.snapshot_no_dbs", "Keine Datenbank-Informationen im Snapshot.")}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default CompliancePanel;
