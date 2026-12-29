/* Mission Control Dashboard — echte Komponente (P5a, 14.12.2026).
 *
 * Ersetzt die Demo-Kopie (DashboardView-Capture mit Demo-Gates/-Toasts).
 * Layout/CSS der Vorlage (docs/dashboard-studien) bleiben, alle Daten und
 * Aktionen sind live:
 *   GET  /api/system/health, /api/guardian/stats, /api/hermes/profiles,
 *        /api/operations/approvals/requests, /api/operations/kanban/tasks,
 *        /api/operations/governance/audit-log?limit=8,
 *        /api/mission-control/state (sparkline_data) — je 2,5s-Timeout
 *   POST /api/operations/approvals/requests/{id}/approve {approver_id}
 *   POST /api/operations/approvals/requests/{id}/reject  {rejected_by, reason}
 * Polling 15s wie in der Vorlage; Segmente Cockpit/Kanban/Audit filtern
 * die Zonen echt; Katalog-Aufgaben/Agenten navigieren in die Zielansicht.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { buildTokenBuckets, formatDataSince, TOKEN_RESOLUTION_MAX, type TokenResolution } from "@/lib/tokenBuckets";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { useI18n } from "@/lib/i18n";
import { approveRequest } from "@/views/approvals/approveRequest";
import { HumanInteractionTile } from "@/views/foryou/HumanInteractionTile";
import { Button, PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

const css = `
  :scope{
    --papier:var(--ds-bg-subtle); --karte:var(--ds-bg-surface); --tinte:var(--ds-text-primary); --muted:var(--ds-text-muted);
    --linie:var(--ds-border); --moos:#18181B; --moos-dunkel:#09090B;
    --sand:var(--ds-bg-subtle); --sandkopf:var(--ds-bg-subtle); --gelb:#EED65B; --gelb-text:#5F520E;
    --gruen:#DDE7D8; --gruen-text:#314A35; --rot:#B45046; --rot-bg:#F3DCD7;
    --petrol:#47687E; --petrol-bg:#DCE6EC; --mulde:var(--ds-bg-subtle);
    --radius:12px;
    display:flex; flex-direction:column; height:100%; min-height:0;
    background:var(--papier); color:var(--tinte);
    font-family:var(--ds-font-sans);
    font-size:14px; line-height:1.45; overflow:auto;
  }
  *{box-sizing:border-box}
  .top{height:80px;min-height:80px;max-height:80px;display:flex;align-items:center;justify-content:space-between;
    padding:0 24px;background:var(--karte);border-bottom:1px solid var(--linie)}
  .titleblock h1{margin:0;font-size:24px;font-weight:800;letter-spacing:-.02em}
  .titleblock p{margin:2px 0 0;font-size:12px;color:var(--muted);font-weight:500}
  .live-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#2E7D32;margin-left:10px;vertical-align:middle;animation:puls 2s infinite}
  @keyframes puls{0%,100%{opacity:1}50%{opacity:.35}}
  .icon-group{display:flex;align-items:center;gap:8px}
  .seg{display:flex;background:var(--papier);border-radius:10px;padding:2px;gap:2px}
  .seg button{border:0;background:transparent;color:var(--muted);font:inherit;font-size:12px;font-weight:700;
    padding:6px 12px;border-radius:8px;cursor:pointer}
  .seg button[aria-pressed="true"]{background:var(--karte);color:var(--tinte);box-shadow:inset 0 0 0 1px var(--linie)}
  .seg button:hover{color:var(--tinte)}
  .seg button:focus-visible,.iconbtn:focus-visible,.kpi:focus-visible,.gate-btn:focus-visible,.toggle:focus-visible{outline:3px solid var(--petrol);outline-offset:2px}
  .iconbtn{width:40px;height:40px;border-radius:10px;border:0;background:transparent;color:var(--tinte);
    font-size:17px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
  .iconbtn:hover{background:var(--sand)}
  .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  .shell-inner{display:flex;gap:16px;padding:16px 24px 24px;max-width:1440px;margin:0 auto;align-items:stretch;width:100%;flex:1;min-height:0}
  .katalog{width:215px;min-width:215px;background:var(--karte);border-radius:16px;padding:16px 12px 12px;
    display:flex;flex-direction:column;gap:8px;transition:width .18s ease,min-width .18s ease}
  .eingeklappt .katalog{width:64px;min-width:64px}
  .eingeklappt .nur-offen{display:none}
  .katalog-kopf{display:flex;align-items:center;justify-content:space-between;padding:0 4px 8px;border-bottom:1px solid var(--linie)}
  .katalog-kopf strong{font-size:12px;text-transform:uppercase;letter-spacing:.08em}
  .toggle{border:0;background:var(--papier);border-radius:8px;font:inherit;font-weight:700;font-size:12px;
    padding:4px 8px;cursor:pointer;color:var(--tinte)}
  .toggle:hover{background:var(--sand)}
  .klist h2{font-size:12px;margin:12px 4px 6px;display:flex;justify-content:space-between;align-items:center}
  .klist h2 .n{font-size:12px;color:var(--muted);font-weight:700}
  .agent,.aufgabe{display:flex;align-items:center;gap:8px;padding:8px;border-radius:8px;font-size:12px;cursor:pointer;border:0;background:transparent;font:inherit;color:inherit;text-align:left;width:100%}
  .agent:hover,.aufgabe:hover{background:var(--papier)}
  .punkt{width:8px;height:8px;border-radius:50%;flex:none}
  .gruen-p{background:var(--moos)} .gelb-p{background:#C9A900} .rot-p{background:var(--rot)}
  .watchdog{margin-top:auto;background:var(--papier);border-radius:10px;padding:8px;font-size:12px;
    display:flex;justify-content:space-between;align-items:center;color:var(--muted);font-weight:700}
  .watchdog .ok{color:var(--tinte);display:flex;align-items:center;gap:6px}
  .puls{width:8px;height:8px;border-radius:50%;background:var(--moos);animation:puls 2s infinite}
  @keyframes puls{0%,100%{opacity:1}50%{opacity:.35}}
  .inhalt{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;gap:16px}
  .karte{background:var(--karte);border-radius:var(--radius);padding:16px;min-width:0}
  .zone1-kopf{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
  .zone1-kopf h2{margin:0;font-size:14px}
  .zone1-kopf p{margin:2px 0 0;font-size:12px;color:var(--muted)}
  .gate{border-top:1px solid var(--linie);padding:12px 0;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
  .gate:last-child{border-bottom:1px solid var(--linie)}
  .gate-info{flex:1;min-width:200px}
  .gate-info strong{display:block;font-size:13px}
  .gate-info span{font-size:12px;color:var(--muted)}
  .wartezeit{font-size:12px;font-weight:800;color:#8E3A33;background:var(--rot-bg);border-radius:999px;padding:3px 10px;white-space:nowrap}
  .wartezeit.ok{color:var(--tinte);background:var(--gruen)}
  .gate-btn{font:inherit;font-size:12px;font-weight:700;border-radius:8px;padding:8px 16px;cursor:pointer;border:0}
  .gate-btn.frei{background:var(--moos);color:#fff}
  .gate-btn.frei:hover{background:var(--moos-dunkel)}
  .gate-btn.stop{background:transparent;color:var(--rot);box-shadow:inset 0 0 0 1px var(--rot)}
  .gate-btn.stop:hover{background:var(--rot-bg)}
  .gate-btn:disabled{opacity:.55;cursor:wait}
  .gate-reason{flex-basis:100%;display:flex;gap:8px;align-items:center}
  .gate-reason input{flex:1;font:inherit;font-size:12px;border:1px solid var(--linie);border-radius:8px;padding:8px 10px;background:var(--karte);color:var(--tinte)}
  .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
  .kpi{background:var(--karte);border-radius:var(--radius);height:72px;padding:8px 16px;
    display:flex;flex-direction:column;justify-content:center;cursor:pointer;text-align:left;font:inherit;color:inherit;width:100%;border:0}
  .kpi:hover{box-shadow:inset 0 0 0 2px var(--moos)}
  .kpi .l{font-size:12px;color:var(--muted);font-weight:600}
  .kpi .w{font-size:16px;font-weight:800;display:flex;justify-content:space-between;align-items:baseline;gap:8px}
  .kpi .w small{font-size:12px;color:var(--muted);font-weight:600}
  .balken{height:4px;background:var(--mulde);border-radius:999px;margin-top:6px;overflow:hidden}
  .balken i{display:block;height:100%;background:var(--moos);border-radius:999px}
  .mulde{background:var(--mulde);border-radius:var(--radius);padding:12px 16px;box-shadow:inset 0 2px 6px rgba(0,0,0,.08)}
  .process{display:grid;grid-template-columns:1fr 1fr;gap:16px;font-size:12px}
  .process .lbl{font-size:12px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);font-weight:800}
  .process strong{font-size:12px}
  .token{background:var(--karte);border-radius:var(--radius);padding:12px 16px}
  .token-kopf{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;margin-bottom:8px}
  .token-kopf strong{font-size:12px}
  .token-kopf span{color:var(--muted);font-size:12px}
  .token-res{display:inline-flex;align-items:center;gap:8px;font-size:12px;color:var(--muted)}
  .token-res input[type="range"]{width:84px;accent-color:var(--moos);cursor:pointer}
  .token-res b{color:var(--tinte);font-weight:700;min-width:52px}
  .band{width:100%;height:48px;display:block}
  .token-hinweis{margin:6px 0 0;color:var(--muted);font-size:12px}
  .grid12{display:grid;grid-template-columns:repeat(12,1fr);gap:16px;flex:1;min-height:280px;align-items:stretch}
  .kanban{grid-column:span 8;background:var(--karte);border-radius:var(--radius);padding:16px;display:flex;flex-direction:column}
  .audit{grid-column:span 4;background:var(--karte);border-radius:var(--radius);padding:16px;display:flex;flex-direction:column;min-height:280px}
  .kanban h2,.audit h2{margin:0 0 2px;font-size:13px}
  .sub{font-size:12px;color:var(--muted);margin:0 0 12px}
  .spalten{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;min-width:0;flex:1;align-items:stretch}
  .spalte{border-radius:10px;padding:8px;min-height:150px;min-width:0}
  .spalte h3{margin:0 0 8px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;
    display:flex;justify-content:space-between;align-items:center;border-radius:6px;padding:4px 8px}
  .spalte h3 .c{background:var(--ds-bg-surface);border-radius:999px;padding:0 8px;font-size:12px}
  .spalte{background:var(--ds-bg-subtle)} .spalte h3{color:var(--tinte)}
  .mini{background:var(--papier);border-radius:8px;padding:8px;font-size:12px;box-shadow:inset 0 0 0 1px var(--linie);margin-bottom:6px}
  .mini strong{display:block;font-size:12px}
  .mini span{color:var(--muted);font-size:12px}
  .feed{background:var(--mulde);border-radius:10px;box-shadow:inset 0 2px 6px rgba(0,0,0,.08);
    padding:8px;font-family:${MONO};font-size:12px;
    flex:1;overflow:auto;display:flex;flex-direction:column;gap:4px;min-height:200px}
  .feed div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .feed .ok{color:var(--tinte)} .feed .warn{color:var(--ds-warning)} .feed .err{color:var(--ds-danger)}
  .toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(20px);background:var(--tinte);color:var(--ds-bg-page);
    font-size:13px;font-weight:600;border-radius:10px;padding:10px 20px;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;z-index:50}
  .toast.zeigen{opacity:1;transform:translateX(-50%) translateY(0)}
  @media (max-width:1000px){.kpis{grid-template-columns:repeat(2,1fr)}.kanban{grid-column:span 12}.audit{grid-column:span 12}.process{grid-template-columns:1fr}}
`;

type Rec = Record<string, unknown>;
const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
const sStr = (r: Rec, k: string): string => (typeof r[k] === "string" ? (r[k] as string) : r[k] == null ? "" : String(r[k]));
const sNum = (r: Rec, k: string): number => {
  const n = typeof r[k] === "number" ? (r[k] as number) : parseFloat(sStr(r, k));
  return Number.isFinite(n) ? n : 0;
};

interface Gate {
  id: string;
  titel: string;
  info: string;
  wartezeit: string;
  ok: boolean;
  contentHash?: string;
}
interface Kpi {
  l: string;
  w: string;
  s: string;
  balken: number;
  detail: [string, string];
}
interface Spalte {
  cls: string;
  titel: string;
  n: number;
  karten: Array<{ title: string; meta: string }>;
}

const SPALTEN_DEFS = [
  { key: "todo", cls: "s-todo", titel: "To-Do" },
  { key: "in_progress", cls: "s-prog", titel: "In Arbeit" },
  { key: "review", cls: "s-rev", titel: "Review" },
  { key: "blocked", cls: "s-block", titel: "Blockiert" },
  { key: "done", cls: "s-done", titel: "Fertig" },
];

function activeActor(): string {
  const w = window as unknown as {
    authManager?: { currentUser?: { username?: string } };
    archonCurrentUser?: { username?: string };
  };
  return w.authManager?.currentUser?.username || w.archonCurrentUser?.username || "admin";
}

function navigate(path: string) {
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function DashboardView() {
  const { t } = useI18n();
  const [live, setLive] = useState(false);
  const [kpis, setKpis] = useState<Kpi[]>([]);
  const [gates, setGates] = useState<Gate[]>([]);
  const [feed, setFeed] = useState<Array<{ cls: string; t: string }>>([]);
  const [spalten, setSpalten] = useState<Spalte[]>([]);
  const [agenten, setAgenten] = useState<Array<{ name: string; cls: string }>>([]);
  const [aufgaben, setAufgaben] = useState<Array<{ name: string; cls: string }>>([]);
  const [watchdog, setWatchdog] = useState("");
  const [spark, setSpark] = useState<number[]>([]);
  const [sparkSessions, setSparkSessions] = useState<Array<{ ts: number; tokens: number }>>([]);
  const [sparkTrend, setSparkTrend] = useState<Array<{ date: string; tokens: number }>>([]);
  const [sparkSince, setSparkSince] = useState<string | undefined>(undefined);
  const [sparkRes, setSparkRes] = useState<TokenResolution>(0);
  const [sparkResManual, setSparkResManual] = useState(false);
  const [sys, setSys] = useState({ slots: "", slotsSub: "", tokens: "", puffer: "", tpm: "", peak: "" });
  const [eingeklappt, setEingeklappt] = useState(false);
  const [toast, setToast] = useState("");
  const [detail, setDetail] = useState<[string, string] | null>(null);
  const [segment, setSegment] = useState<"cockpit" | "kanban" | "audit">("cockpit");
  const [rejectFor, setRejectFor] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [gateBusy, setGateBusy] = useState<string | null>(null);
  const toastTimer = useRef<number>(0);
  const loadRef = useRef<() => Promise<void>>(async () => undefined);

  const zeigen = useCallback((txt: string) => {
    setToast(txt);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2600);
  }, []);

  useEffect(() => {
    let alive = true;
    const j = (url: string) => {
      const ctl = new AbortController();
      const to = window.setTimeout(() => ctl.abort(), 2500);
      return fetch(url, { headers: { Accept: "application/json" }, signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .finally(() => window.clearTimeout(to));
    };

    const load = async () => {
      const [health, guardian, profiles, approvals, kanban, audit, mcState] = (await Promise.all([
        j("/api/system/health"),
        j("/api/guardian/stats"),
        j("/api/hermes/profiles"),
        j("/api/operations/approvals/requests"),
        j("/api/operations/kanban/tasks"),
        j("/api/operations/governance/audit-log?limit=8"),
        j("/api/mission-control/state"),
      ])) as [Rec | Rec[] | null, Rec | null, Rec | null, Rec | null, Rec | null, Rec | null, Rec | null];
      if (!alive) return;

      const healthRec = asRec(health);
      const profs: Rec[] = Array.isArray(profiles) ? profiles : Array.isArray(asRec(profiles).profiles) ? (asRec(profiles).profiles as Rec[]) : [];
      const aktiv = profs.filter((x) => sStr(x, "runtime_status") === "active" || sStr(x, "runtime_status") === "running").length;
      const gesamt = profs.length;
      const svc = asRec(healthRec.services);
      const svcVals = Object.values(svc) as Rec[];
      const up = svcVals.filter((x) => sStr(x, "status") === "up").length;
      const all = Object.keys(svc).length || 1;
      const stabil = Math.round((up / all) * 1000) / 10;
      const tokens = sNum(asRec(guardian), "grand_total_tokens");
      const cost = sNum(asRec(guardian), "grand_total_cost");

      setKpis([
        {
          l: t("dashboard.kpi_fleet", "Flottenlast"),
          w: t("dashboard.kpi_fleet_value", "{active} / {total} aktiv", { active: aktiv, total: gesamt }),
          s: t("dashboard.kpi_fleet_sub", "{total} Profile", { total: gesamt }),
          balken: gesamt ? Math.round((aktiv / gesamt) * 100) : 0,
          detail: [t("dashboard.kpi_fleet", "Flottenlast"), t("dashboard.kpi_fleet_detail", "Live: {active} von {total} Profilen aktiv.", { active: aktiv, total: gesamt })],
        },
        {
          l: t("dashboard.kpi_tpm", "Durchsatz"),
          w: `${(tokens / 1000).toFixed(1)}k`,
          s: t("dashboard.kpi_tpm_sub", "Tokens gesamt"),
          balken: Math.min(100, Math.round(tokens / 20000)),
          detail: [t("dashboard.kpi_tpm", "Durchsatz"), t("dashboard.kpi_tpm_detail", "Live: {tokens} Tokens laut Guardian.", { tokens: tokens.toLocaleString("de-DE") })],
        },
        {
          l: t("dashboard.kpi_cost", "Kosten"),
          w: `${cost.toFixed(2)} €`,
          s: "Guardian",
          balken: Math.min(100, Math.round(cost * 10)),
          detail: [t("dashboard.kpi_cost", "Kostenwächter"), t("dashboard.kpi_cost_detail", "Live: {cost} € Gesamtkosten laut Guardian.", { cost: cost.toFixed(2) })],
        },
        {
          l: t("dashboard.kpi_stability", "Stabilität"),
          w: t("dashboard.kpi_stability_value", "{pct} % nominal", { pct: stabil }),
          s: t("dashboard.kpi_stability_sub", "{up}/{all} Dienste", { up, all }),
          balken: Math.round(stabil),
          detail: [
            t("dashboard.kpi_stability", "Stabilität"),
            t("dashboard.kpi_stability_detail", "Live: {up} von {all} Diensten melden \"up\" ({names}).", { up, all, names: Object.keys(svc).join(", ") }),
          ],
        },
      ]);

      const reqs: Rec[] = Array.isArray(asRec(approvals).requests) ? (asRec(approvals).requests as Rec[]) : [];
      const pending = reqs.filter((r) => ["pending", "first_approved", "escalated", "escalated_blocked"].includes(sStr(r, "status")));
      setGates(
        pending.length
          ? pending.slice(0, 5).map((r) => ({
              id: sStr(r, "id") || "?",
              titel: sStr(r, "title") || t("dashboard.gate_fallback", "Freigabe"),
              info: sStr(r, "reason") || `${t("dashboard.request_label", "Anfrage")} ${sStr(r, "id")}`,
              wartezeit: r.age_minutes != null ? t("dashboard.waiting_minutes", "wartet {m} Min.", { m: sStr(r, "age_minutes") }) : "",
              ok: sNum(r, "age_minutes") < 15,
              contentHash: sStr(r, "content_hash") || undefined,
            }))
          : [
              {
                id: "-",
                titel: t("dashboard.gates_empty", "Keine offenen Freigaben"),
                info: t("dashboard.gates_empty_hint", "Alle HITL-Gates sind entschieden."),
                wartezeit: "",
                ok: true,
              },
            ],
      );

      const cols = asRec(asRec(kanban).columns);
      setSpalten(
        SPALTEN_DEFS.map((m) => {
          const list: Rec[] = Array.isArray(cols[m.key]) ? (cols[m.key] as Rec[]) : [];
          return {
            cls: m.cls,
            titel: m.titel,
            n: list.length,
            karten: list.slice(0, 3).map((c) => ({
              title: sStr(c, "title") || "—",
              meta: sStr(c, "agent_name") || sStr(c, "assignee_name") || sStr(c, "status"),
            })),
          };
        }),
      );

      const entries: Rec[] = Array.isArray(asRec(audit).entries) ? (asRec(audit).entries as Rec[]) : [];
      if (entries.length) {
        setFeed(
          entries.slice(0, 8).map((e) => {
            const ts = (sStr(e, "timestamp") || "").replace(/[-:TZ]/g, "").slice(0, 13).replace(/^(\d{8})(\d{4})/, "$1-$2");
            const cls = sStr(e, "category") === "security" ? "err" : sStr(e, "action").includes("fail") ? "warn" : "ok";
            return { cls, t: `${ts} ${sStr(e, "agent_id") || "system"} · ${sStr(e, "action") || sStr(e, "category")}` };
          }),
        );
      }

      const aktive = profs.filter((x) => sStr(x, "runtime_status") === "active" || sStr(x, "runtime_status") === "running");
      const quelle = (aktive.length ? aktive : profs).slice(0, 4);
      setAgenten(quelle.map((x, i) => ({ name: sStr(x, "name") || sStr(x, "id") || "Profil", cls: i < 2 ? "gruen-p" : i === 2 ? "gelb-p" : "rot-p" })));

      const offen = ["in_progress", "review", "blocked", "todo"].flatMap((k) => (Array.isArray(cols[k]) ? (cols[k] as Rec[]) : []));
      const fertig = Array.isArray(cols.done) ? (cols.done as Rec[]) : [];
      setAufgaben([...offen, ...fertig].slice(0, 3).map((tk, i) => ({ name: sStr(tk, "title") || "Aufgabe", cls: i === 0 ? "gelb-p" : i === 1 ? "gruen-p" : "rot-p" })));

      setWatchdog(health ? t("dashboard.watchdog_up", "{up}/{all} Dienste erreichbar", { up, all }) : t("dashboard.watchdog_none", "keine Antwort (< 2,5 s)"));
      const healthOk = !!health;

      const laufend = (Array.isArray(cols.in_progress) ? (cols.in_progress as Rec[]) : []).length;
      const g = asRec(guardian);
      setSys({
        slots: t("dashboard.slots_value", "{n} / 10 belegt", { n: laufend }),
        slotsSub: t("dashboard.slots_sub", "laufende Tasks aus Kanban (in_progress)"),
        tokens: `${(tokens / 1000).toFixed(1)}k / ${sNum(g, "context_limit") ? sNum(g, "context_limit").toLocaleString("de-DE") : "—"}`,
        puffer: sNum(g, "context_limit") ? t("dashboard.buffer_limit_reported", "Limit gemeldet") : t("dashboard.buffer_not_reported", "Limit nicht gemeldet"),
        tpm: tokens ? `Ø ${(tokens / Math.max(1, sNum(g, "grand_total_calls") || 1) / 1000).toFixed(1)}k/${t("dashboard.per_call", "Aufruf")}` : t("dashboard.no_tokens", "keine Tokens erfasst"),
        peak: sStr(g, "last_activity_str"),
      });
      void healthOk;

      const mcRec = asRec(mcState);
      const mcTel = asRec(mcRec.telemetry);
      const sparkRaw = mcTel.sparkline_data ?? mcRec.sparkline_data;
      setSpark(Array.isArray(sparkRaw) ? sparkRaw.map((v) => (typeof v === "number" ? v : parseFloat(String(v)) || 0)) : []);

      const gSessions: Rec[] = Array.isArray(g.sessions) ? (g.sessions as Rec[]) : [];
      const parsedSess = gSessions
        .map((s) => ({ ts: sNum(s, "last_seen_ts"), tokens: sNum(s, "total_tokens") }))
        .filter((s) => s.ts > 0 && s.tokens > 0);
      setSparkSessions(parsedSess);
      const gTrend: Rec[] = Array.isArray(g.history) ? (g.history as Rec[]) : Array.isArray(g.trend) ? (g.trend as Rec[]) : [];
      setSparkSince(sStr(g, "data_since") || (gTrend[0] ? sStr(gTrend[0], "date") : undefined));
      setSparkTrend(gTrend.map((pt) => ({ date: sStr(pt, "date"), tokens: sNum(pt, "tokens") })));

      if (!sparkResManual) {
        const nowSec = Date.now() / 1000;
        const has2h = parsedSess.some((s) => s.ts >= nowSec - 7200);
        const has24h = parsedSess.some((s) => s.ts >= nowSec - 86400);
        if (!has2h && has24h) setSparkRes(1);
        else if (!has2h && !has24h && gTrend.length > 0) setSparkRes(2);
      }
      setLive(true);
    };

    loadRef.current = load;
    void load();
    const iv = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 45000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [t]);

  const healthOk = !/keine Antwort/.test(watchdog);

  const decideGate = async (id: string, decision: "approve" | "reject") => {
    if (decision === "reject" && !rejectReason.trim()) {
      zeigen(t("dashboard.reject_reason_required", "Bitte eine Begründung für die Ablehnung eingeben."));
      return;
    }
    setGateBusy(id);
    try {
      if (decision === "approve") {
        const targetGate = gates.find((g) => g.id === id);
        await approveRequest(id, targetGate?.contentHash);
      } else {
        const r = await fetch(`/api/operations/approvals/requests/${encodeURIComponent(id)}/reject`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rejected_by: activeActor(), reason: rejectReason.trim() }),
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
      }
      zeigen(
        decision === "approve"
          ? t("dashboard.gate_approved", "Gate {id} freigegeben", { id })
          : t("dashboard.gate_rejected", "Gate {id} abgelehnt", { id }),
      );
      setRejectFor(null);
      setRejectReason("");
      await loadRef.current();
    } catch (err) {
      zeigen(`${t("dashboard.gate_failed", "Freigabe fehlgeschlagen")}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setGateBusy(null);
    }
  };

  const sparkBuckets = buildTokenBuckets({ resolution: sparkRes, sessions: sparkSessions, history: sparkTrend, dataSince: sparkSince, days: 14 });
  // Ohne Sitzungen in den letzten 2 Stunden zeigt die 10-Minuten-Ansicht die Kurve aus Mission Control.
  const sparkFallback = sparkRes === 0 && spark.length > 0 && !sparkBuckets.some((b) => b.tokens > 0);
  const sparkMissing = sparkFallback ? 0 : sparkBuckets.filter((b) => b.missing).length;
  const sparkSeries = sparkFallback ? spark : sparkBuckets.slice(sparkMissing).map((b) => b.tokens / 1000);

  const sparkResMeta = [
    { label: t("dashboard.token_res_10min", "10 Min"), unit: "k/10m" },
    { label: t("dashboard.token_res_hours", "Stunden"), unit: "k/Std" },
    { label: t("dashboard.token_res_days", "Tage"), unit: "k/Tag" },
    { label: t("dashboard.token_res_weeks", "Wochen"), unit: "k/Woche" },
    { label: t("dashboard.token_res_months", "Monate"), unit: "k/Monat" },
    { label: t("dashboard.token_res_years", "Jahre"), unit: "k/Jahr" },
  ][sparkRes] ?? { label: "", unit: "k" };
  const sparkMax = Math.max(...sparkSeries, 0);
  const sparkPeak = sparkMax.toFixed(1);
  const sparkAvg = sparkSeries.length ? (sparkSeries.reduce((a, b) => a + b, 0) / sparkSeries.length).toFixed(1) : "0.0";
  // Jeder Abschnitt hat gleich viel Platz; Abschnitte ohne Aufzeichnung bleiben links schraffiert.
  const sparkStep = 300 / Math.max(1, sparkMissing + sparkSeries.length);
  const sparkStart = sparkMissing * sparkStep;
  const sparkLine = (() => {
    if (sparkSeries.length === 0) return "";
    const y = (v: number) => (sparkMax > 0 ? (48 - (v / sparkMax) * 44).toFixed(1) : "48");
    const mid = sparkSeries.map((v, i) => `L${(sparkStart + (i + 0.5) * sparkStep).toFixed(1)},${y(v)}`);
    return `M${sparkStart.toFixed(1)},${y(sparkSeries[0] ?? 0)} ${mid.join(" ")} L300,${y(sparkSeries[sparkSeries.length - 1] ?? 0)}`;
  })();

  const showZones = segment === "cockpit";
  const showKanban = segment === "cockpit" || segment === "kanban";
  const showAudit = segment === "cockpit" || segment === "audit";

  const segItems: TabItem<typeof segment>[] = [
    { id: "cockpit", label: t("dashboard.seg_cockpit", "Cockpit") },
    { id: "kanban", label: t("dashboard.seg_kanban", "Kanban") },
    { id: "audit", label: t("dashboard.seg_audit", "Audit") },
  ];

  return (
    <PageShell
      id="view-mission-control"
      noScroll
      padded={false}
      className={eingeklappt ? "eingeklappt" : undefined}
      header={
        <PageHeader
          title="Mission Control"
          subtitle={t("dashboard.subtitle", "Echtzeit-Telemetrie, Flottenlast & HITL-Freigaben · Werte live aus der API")}
          statusDot={live ? "success" : undefined}
          onHelp={() => openContextHelp("dashboard")}
          helpTitle={t("dashboard.help_title", "Hilfe")}
          actions={
            <>
              <Tabs
                variant="segmented"
                items={segItems}
                value={segment}
                onChange={setSegment}
                aria-label={t("dashboard.view_switch_label", "Ansicht wechseln")}
              />
              <SyncHeaderButton
                title={t("dashboard.sync_title", "Inhalte aktualisieren (Sync)")}
                onClick={() => {
                  void loadRef.current();
                  zeigen(t("dashboard.sync_done", "Sync abgeschlossen — Live-Daten aktualisiert"));
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                id="btn-settings"
                title={t("dashboard.settings_title", "Einstellungen")}
                aria-label={t("dashboard.settings_label", "Einstellungen")}
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent("archon:open-dialog", { detail: { name: "openSystemSettingsModal", args: [] } }),
                  )
                }
              >
                ⚙
              </Button>
            </>
          }
        />
      }
    >
      <style>{"@scope (#view-mission-control) {" + css + "}"}</style>

      <div className="shell-inner">
        <aside className="katalog" aria-label={t("dashboard.catalog_label", "Katalog")}>
          <div className="katalog-kopf">
            <strong className="nur-offen">{t("dashboard.catalog", "Katalog")}</strong>
            <button
              className="toggle"
              id="btn-katalog"
              type="button"
              title={t("dashboard.catalog_toggle_title", "Katalog ein- oder ausklappen (215 ↔ 64 px)")}
              aria-expanded={!eingeklappt}
              onClick={() => setEingeklappt((v) => !v)}
            >
              {eingeklappt ? "▶" : "◀"}
            </button>
          </div>
          <div className="klist nur-offen">
            <h2>
              {t("dashboard.active_agents", "Aktive Agenten")} <span className="n">{live ? t("dashboard.agents_active_count", "{count} aktiv", { count: agenten.length }) : "…"}</span>
            </h2>
            {agenten.map((a, i) => (
              <button type="button" className="agent" key={`ag-${i}`} onClick={() => navigate("/app/agenten-kader")}>
                <span className={`punkt ${a.cls}`} /> {a.name}
              </button>
            ))}
            {live && !agenten.length && <div className="agent" style={{ cursor: "default" }}><span className="punkt gelb-p" /> {t("dashboard.no_active_profiles", "keine aktiven Profile")}</div>}
            <h2>
              {t("dashboard.active_tasks", "Aktive Aufgaben")} <span className="n">{live ? t("dashboard.tasks_open_count", "{count} offen", { count: aufgaben.length }) : "…"}</span>
            </h2>
            {aufgaben.map((a, i) => (
              <button type="button" className="aufgabe" key={`au-${i}`} onClick={() => navigate("/app/operations")}>
                <span className={`punkt ${a.cls}`} /> {a.name}
              </button>
            ))}
            {live && !aufgaben.length && <div className="aufgabe" style={{ cursor: "default" }}><span className="punkt gelb-p" /> {t("dashboard.no_open_tasks", "keine offenen Aufgaben")}</div>}
          </div>
          <div className="watchdog nur-offen">
            <span>Watchdog</span>
            <span className={healthOk ? "ok" : "warn"}><span className="puls" />{live ? watchdog : t("dashboard.loading", "lädt…")}</span>
          </div>
        </aside>

        <main className="inhalt">
          {showZones && <HumanInteractionTile onNavigate={navigate} />}

          {/* Nur bei offenen Richtlinien-Anfragen: „Keine offenen Freigaben“ würde der Kachel darüber widersprechen. */}
          {showZones && gates.some((g) => g.id !== "-") && (
            <section className="karte" id="zone-freigaben" aria-label={t("dashboard.gates_label", "Freigaben und Blockaden")}>
              <div className="zone1-kopf">
                <div>
                  <h2>{t("dashboard.gates_title", "Freigaben & Blockaden")}</h2>
                  <p>{t("dashboard.gates_sub", "Offene HITL-Freigaben, direkt aus der API")}</p>
                </div>
              </div>
              {gates.map((g) => (
                <div className="gate" key={g.id}>
                  <div className="gate-info">
                    <strong>{g.titel}</strong>
                    <span>{g.info}</span>
                  </div>
                  {g.wartezeit && <span className={g.ok ? "wartezeit ok" : "wartezeit"}>{g.wartezeit}</span>}
                  {g.id !== "-" && (
                    <>
                      <button className="gate-btn frei" type="button" disabled={gateBusy === g.id} onClick={() => void decideGate(g.id, "approve")}>
                        {t("dashboard.gate_approve", "Freigeben")}
                      </button>
                      <button
                        className="gate-btn stop"
                        type="button"
                        disabled={gateBusy === g.id}
                        onClick={() => {
                          setRejectFor(rejectFor === g.id ? null : g.id);
                          setRejectReason("");
                        }}
                      >
                        {t("dashboard.gate_reject", "Ablehnen")}
                      </button>
                    </>
                  )}
                  {rejectFor === g.id && (
                    <div className="gate-reason">
                      <input
                        type="text"
                        value={rejectReason}
                        placeholder={t("dashboard.reject_reason_ph", "Begründung (Pflicht)")}
                        aria-label={t("dashboard.reject_reason_ph", "Begründung (Pflicht)")}
                        onChange={(e) => setRejectReason(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void decideGate(g.id, "reject");
                        }}
                      />
                      <button className="gate-btn stop" type="button" disabled={gateBusy === g.id} onClick={() => void decideGate(g.id, "reject")}>
                        {t("dashboard.reject_confirm", "Ablehnen bestätigen")}
                      </button>
                      <button
                        className="gate-btn"
                        type="button"
                        onClick={() => setRejectFor(null)}
                        style={{ background: "transparent", boxShadow: "inset 0 0 0 1px var(--linie)", color: "var(--tinte)" }}
                      >
                        {t("view.crm.cancel", "Abbrechen")}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {showKanban && (
            <div className="kanban" id="zone-kanban">
              <h2>{t("dashboard.kanban_title", "Laufendes")}</h2>
              <p className="sub">{t("dashboard.kanban_sub", "Aktuelle Aufgaben · Klick öffnet Projekte & Kanban")}</p>
              <div className="spalten">
                {spalten.map((s) => (
                  <div className={"spalte " + s.cls} key={s.cls}>
                    <h3>{s.titel} <span className="c">{s.n}</span></h3>
                    {s.karten.length === 0 ? (
                      <div className="mini"><span>—</span></div>
                    ) : (
                      s.karten.map((c, i) => (
                        <div className="mini" key={i} role="button" tabIndex={0} onClick={() => navigate("/app/operations")} onKeyDown={(e) => { if (e.key === "Enter") navigate("/app/operations"); }} style={{ cursor: "pointer" }}>
                          <strong>{c.title}</strong>
                          <span>{c.meta}</span>
                        </div>
                      ))
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {showZones && (
            <div className="kpis" role="list" aria-label={t("dashboard.kpis_label", "Kosten & Kennzahlen")}>
              {kpis.map((k) => (
                <button className="kpi" type="button" role="listitem" key={k.l} onClick={() => setDetail(k.detail)}>
                  <span className="l">{k.l}</span>
                  <span className="w">{k.w} <small>{k.s}</small></span>
                  <span className="balken"><i style={{ width: k.balken + "%" }} /></span>
                </button>
              ))}
            </div>
          )}

          {showZones && (
            <div className="token" aria-label={t("dashboard.token_label", "Token-Aktivität")}>
              <div className="token-kopf">
                <strong>{t("dashboard.token_title", "Token-Aktivität (Budgets)")}</strong>
                <label className="token-res" title={t("dashboard.token_res_title", "Auflösung der Zeitreihe: 10 Min / Stunden / Tage / Wochen / Monate / Jahre")}>
                  <span>{t("dashboard.token_res_label", "Auflösung")}</span>
                  <input
                    type="range"
                    min={0}
                    max={TOKEN_RESOLUTION_MAX}
                    step={1}
                    value={sparkRes}
                    onChange={(e) => {
                      setSparkRes(Number(e.target.value) as TokenResolution);
                      setSparkResManual(true);
                    }}
                    aria-label={t("dashboard.token_res_label", "Auflösung")}
                  />
                  <b>{sparkResMeta.label}</b>
                </label>
                <span>
                  {live
                    ? `Ø ${sparkAvg}${sparkResMeta.unit} · Peak ${sparkPeak}${sparkResMeta.unit}`
                    : "…"}
                </span>
              </div>
              <svg className="band" viewBox="0 0 300 48" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <pattern id="token-luecke" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="6" stroke="var(--muted)" strokeWidth={1} />
                  </pattern>
                </defs>
                {sparkMissing > 0 && <rect x={0} y={0} width={sparkStart} height={48} fill="url(#token-luecke)" opacity=".5" />}
                {sparkLine && <path d={`${sparkLine} L300,48 L${sparkStart.toFixed(1)},48 Z`} fill="#5F7A5E" opacity=".18" />}
                {sparkLine && <path d={sparkLine} fill="none" stroke="#3E5340" strokeWidth={2} strokeLinecap="round" />}
              </svg>
              {live && sparkMissing > 0 && (
                <p className="token-hinweis">
                  {sparkSince
                    ? t("dashboard.token_data_since", "Schraffiert: keine Daten, Aufzeichnung ab {date}", { date: formatDataSince(sparkSince) })
                    : t("dashboard.token_no_records", "Schraffiert: noch keine Daten aufgezeichnet")}
                </p>
              )}
            </div>
          )}

          {(showZones || showAudit) && (
            <details className="karte" open={segment === "audit"}>
              <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>{t("dashboard.tech_details", "Technikwerte & Live-Audit")}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    navigate("/app/telemetrie");
                  }}
                  style={{ fontSize: 12, fontWeight: 500, color: "var(--muted)", background: "transparent", border: 0, cursor: "pointer" }}
                >
                  Protokolle öffnen →
                </button>
              </summary>
              <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 12 }}>
                {showZones && (
                  <div className="mulde" aria-label={t("dashboard.process_label", "Aktiver Prozess")}>
                    <div className="process">
                      <div>
                        <div className="lbl">Tool Concurrency</div>
                        <strong>{live ? sys.slots : "…"}</strong>
                        <br />
                        <span style={{ fontSize: "var(--fs-xs)", color: "var(--muted)" }}>{live ? sys.slotsSub : ""}</span>
                      </div>
                      <div>
                        <div className="lbl">{t("dashboard.context_pressure", "Max. Kontext-Druck")}</div>
                        <strong>{live ? sys.tokens : "…"}</strong>
                        <br />
                        <span style={{ fontSize: "var(--fs-xs)", color: "var(--muted)" }}>{live ? sys.puffer : ""}</span>
                      </div>
                    </div>
                  </div>
                )}
                {showAudit && (
                  <div className="audit" id="zone-audit" style={{ gridColumn: "span 12" }}>
                    <h2>{t("dashboard.audit_title", "Live-Audit")}</h2>
                    <p className="sub">{t("dashboard.audit_sub", "Governance-Audit-Log · neueste zuerst")}</p>
                    <div className="feed" aria-label={t("dashboard.audit_label", "Audit-Feed")}>
                      {feed.length === 0 && <div>{live ? t("dashboard.audit_empty", "Keine Audit-Einträge") : t("dashboard.loading", "lädt…")}</div>}
                      {feed.map((f, i) => (
                        <div className={f.cls} key={`${f.t}-${i}`}>{f.t}</div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </details>
          )}
        </main>
      </div>

      <div id="toast" className={toast ? "toast zeigen" : "toast"} role="status" aria-live="polite">
        {toast}
      </div>

      {detail ? (
        <div
          onClick={() => setDetail(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 60, display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ border: 0, borderRadius: 16, padding: 24, maxWidth: 420, background: "#fff", color: "#09090B", boxShadow: "0 20px 40px rgba(0,0,0,.25)" }}
          >
            <h3 style={{ margin: "0 0 8px" }}>{detail[0]}</h3>
            <p style={{ fontSize: 13, color: "#63636B" }}>{detail[1]}</p>
            <button
              type="button"
              onClick={() => setDetail(null)}
              style={{ font: "inherit", fontWeight: 700, background: "#18181B", color: "#fff", border: 0, borderRadius: 8, padding: "8px 16px", cursor: "pointer" }}
            >
              {t("view.crm.close", "Schließen")}
            </button>
          </div>
        </div>
      ) : null}
    </PageShell>
  );
}

export default DashboardView;
