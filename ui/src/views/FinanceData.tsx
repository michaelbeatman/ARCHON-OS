/**
 * FinanceData — füllt das Rechnungswesen mit echten Daten.
 *
 * Warum: FinanceView.tsx ist eine Markup-Kopie des ausgeloggten Zustands.
 * Die Tabellen (Belege, Verträge, Mahnwesen) wurden im Original von
 * static/js/finance_controller.js per fetch + innerHTML gebaut — im Capture
 * stehen nur "Lade ..."-Zeilen, die Badges zeigen 0.00 EUR / 0.
 *
 * Zuordnung (aus finance_controller.js):
 *   finance-receipts-tbody   <- /api/operations/receipts?limit=100
 *   finance-contracts-tbody  <- /api/operations/esign/contracts?limit=50
 *   finance-dunning-tbody    <- /api/operations/dunning/invoices
 *   finance-kpi-* (Analytics) <- aus den Belegen berechnet
 *
 * Regeln:
 *  - Jeder fetch hat einen eigenen AbortController mit 7000 ms. Ein hängender
 *    Endpunkt darf die anderen Panels nicht mit in den Timeout ziehen.
 *  - Kein dangerouslySetInnerHTML, kein iframe. Zeilen sind echtes React
 *    (Portal in das jeweilige tbody), Capture-Zeilen werden nur ausgeblendet,
 *    nie gelöscht.
 *  - Leerzustände sind ehrlich: 0 Belege heißt "Keine Belege erfasst",
 *    404/502/Timeout stehen als Text im Panel — keine Demo-Werte.
 */
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const FETCH_TIMEOUT_MS = 7000;

type Receipt = {
  receipt_id: string;
  source?: string;
  sender?: string;
  merchant?: string;
  receipt_date?: string;
  amount_gross?: number | string;
  currency?: string;
  tax_amount?: number | string;
  tax_rate_pct?: number | string;
  category?: string;
  payment_method?: string;
  status?: string;
  image_path?: string;
  created_at?: string;
};

type Contract = {
  submission_id?: string;
  title?: string;
  signer_name?: string;
  signer_email?: string;
  status?: string;
  sign_url?: string;
  created_at?: string;
  completed_at?: string;
};

type Invoice = {
  invoice_id: string;
  customer_name?: string;
  customer_email?: string;
  due_date?: string;
  amount_gross?: number | string;
  status?: string;
  is_overdue?: boolean;
  overdue_days?: number;
  recommended_level?: number;
};

type Panel<T> =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ok"; data: T };

type FetchResult<T> = { ok: true; data: T } | { ok: false; error: string };

/** Ein Request, ein eigener AbortController — hart nach 7000 ms abgebrochen. */
async function fetchJson<T>(url: string): Promise<FetchResult<T>> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, credentials: "same-origin" });
    if (!res.ok) {
      const msg =
        res.status === 401
          ? "Login erforderlich (401)"
          : res.status === 403
            ? "Keine Berechtigung (403)"
            : res.status === 404
              ? "Endpunkt nicht gefunden (404)"
              : res.status === 502
                ? "Backend nicht erreichbar (502)"
                : `Fehler ${res.status}`;
      return { ok: false, error: msg };
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      return { ok: false, error: "Zeitüberschreitung (2,5 s)" };
    }
    return { ok: false, error: e instanceof Error ? e.message : "Netzwerkfehler" };
  } finally {
    window.clearTimeout(timer);
  }
}

/** Container suchen: die Basis-Ansicht rendert erst nach dem Mount (250 ms / max 8 s). */
function useElement(id: string): HTMLElement | null {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    let alive = true;
    setEl(null);
    const find = () => {
      const node = document.getElementById(id);
      if (node && alive) {
        setEl(node);
        return true;
      }
      return false;
    };
    if (find()) return () => void (alive = false);
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 250);
    const stop = window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
      window.clearTimeout(stop);
    };
  }, [id]);
  return el;
}

/** Capture-Zeilen ausblenden (nie entfernen), eigene Zeilen am data-Merkmal erkennen. */
function hideCapture(container: HTMLElement, marker: string) {
  [...container.childNodes].forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node.textContent || "").trim()) node.textContent = "";
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (el.hasAttribute(marker)) return;
    el.style.display = "none";
  });
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
}

function setText(id: string, value: string) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function statusChip(status?: string): { label: string; cls: string } {
  if (status === "approved") {
    return {
      label: "Freigegeben",
      cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    };
  }
  if (status === "rejected") {
    return { label: "Abgelehnt", cls: "bg-rose-500/10 text-rose-500 border-rose-500/20" };
  }
  return { label: "Prüfung offen", cls: "bg-amber-500/10 text-amber-500 border-amber-500/20" };
}

function dunningChip(inv: Invoice): { label: string; cls: string } {
  if (inv.status === "paid") {
    return {
      label: "Bezahlt",
      cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    };
  }
  if (inv.status === "dunning_3") {
    return { label: "Letzte Mahnung (3)", cls: "bg-rose-500/15 text-rose-500 border-rose-500/30" };
  }
  if (inv.status === "dunning_2") {
    return {
      label: "Mahnung (2)",
      cls: "bg-orange-500/15 text-orange-500 border-orange-500/30",
    };
  }
  if (inv.status === "dunning_1") {
    return {
      label: "Erinnerung (1)",
      cls: "bg-amber-500/15 text-amber-500 border-amber-500/30",
    };
  }
  if (inv.is_overdue) {
    return {
      label: `${inv.overdue_days ?? 0} Tage überfällig`,
      cls: "bg-amber-500/20 text-amber-600 border-amber-500/30",
    };
  }
  return { label: "In Zahlungsfrist", cls: "bg-slate-500/10 text-[var(--muted-foreground)] border-[var(--border)]" };
}

const EMPTY_ROW = "py-8 text-center text-xs text-[var(--muted-foreground)]";
const CELL = "py-2.5 px-3 font-mono text-[11px] whitespace-nowrap text-[var(--muted-foreground)]";

export function FinanceData() {
  const receiptsHost = useElement("finance-receipts-tbody");
  const contractsHost = useElement("finance-contracts-tbody");
  const dunningHost = useElement("finance-dunning-tbody");

  const [receipts, setReceipts] = useState<Panel<Receipt[]>>({ state: "loading" });
  const [contracts, setContracts] = useState<Panel<Contract[]>>({ state: "loading" });
  const [dunning, setDunning] = useState<Panel<Invoice[]>>({ state: "loading" });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Laden: drei unabhängige Requests, drei unabhängige Controller.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [r, c, d] = await Promise.all([
        fetchJson<{ receipts?: Receipt[] }>("/api/operations/receipts?limit=100"),
        fetchJson<{ contracts?: Contract[] }>("/api/operations/esign/contracts?limit=50"),
        fetchJson<{ invoices?: Invoice[] }>("/api/operations/dunning/invoices"),
      ]);
      if (!alive) return;
      setReceipts(
        r.ok ? { state: "ok", data: Array.isArray(r.data.receipts) ? r.data.receipts : [] } : { state: "error", message: r.error },
      );
      setContracts(
        c.ok
          ? { state: "ok", data: Array.isArray(c.data.contracts) ? c.data.contracts : [] }
          : { state: "error", message: c.error },
      );
      setDunning(
        d.ok ? { state: "ok", data: Array.isArray(d.data.invoices) ? d.data.invoices : [] } : { state: "error", message: d.error },
      );
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Kopfzahlen (Badges, KPI-Kacheln) — nur Blattknoten, keine React-Kinder.
  useEffect(() => {
    if (receipts.state !== "ok") {
      if (receipts.state === "error") {
        setText("finance-receipt-count-badge", "Belege: n/a");
        setText("finance-total-amount-badge", "-- EUR");
        setText("finance-kpi-total", "-- EUR");
        setText("finance-kpi-approved", "-- EUR");
        setText("finance-kpi-pending", "--");
      }
      return;
    }
    const list = receipts.data;
    const total = list.reduce((s, r) => s + num(r.amount_gross), 0);
    const approved = list
      .filter((r) => r.status === "approved")
      .reduce((s, r) => s + num(r.amount_gross), 0);
    const pending = list.filter((r) => r.status !== "approved" && r.status !== "rejected").length;
    setText("finance-receipt-count-badge", `${list.length} Belege`);
    setText("finance-total-amount-badge", `${total.toFixed(2)} EUR`);
    setText("finance-kpi-total", `${total.toFixed(2)} EUR`);
    setText("finance-kpi-approved", `${approved.toFixed(2)} EUR`);
    setText("finance-kpi-pending", String(pending));
    setText("finance-filtered-count", String(list.length));
  }, [receipts]);

  useEffect(() => {
    if (contracts.state === "ok") setText("finance-contracts-count", String(contracts.data.length));
  }, [contracts]);

  useEffect(() => {
    if (dunning.state === "ok") setText("finance-dunning-count", String(dunning.data.length));
  }, [dunning]);

  // Capture-Platzhalter ausblenden, sobald unser Portalinhalt steht.
  useEffect(() => {
    if (receiptsHost) hideCapture(receiptsHost, "data-archon-fin");
  }, [receiptsHost, receipts]);
  useEffect(() => {
    if (contractsHost) hideCapture(contractsHost, "data-archon-fin");
  }, [contractsHost, contracts]);
  useEffect(() => {
    if (dunningHost) hideCapture(dunningHost, "data-archon-fin");
  }, [dunningHost, dunning]);

  // Beleg-Inspektor: Auswahl füllt die Felder der rechten Spalte.
  useEffect(() => {
    if (receipts.state !== "ok" || !selectedId) return;
    const r = receipts.data.find((x) => x.receipt_id === selectedId);
    if (!r) return;
    const empty = document.getElementById("finance-detail-empty");
    const content = document.getElementById("finance-detail-content");
    if (empty) empty.classList.add("hidden");
    if (content) content.classList.remove("hidden");
    const setVal = (id: string, v: string) => {
      const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
      if (el) el.value = v;
    };
    setVal("finance-edit-merchant", r.merchant || "");
    setVal("finance-edit-amount", String(num(r.amount_gross)));
    setVal("finance-edit-tax", String(num(r.tax_amount)));
    setVal("finance-edit-payment", r.payment_method || "");
    setVal("finance-edit-date", r.receipt_date || "");
    const cat = document.getElementById("finance-edit-category") as HTMLSelectElement | null;
    if (cat && r.category) {
      const opt = [...cat.options].find((o) => o.textContent?.trim() === r.category);
      if (opt) cat.value = opt.value;
    }
    const img = document.getElementById("finance-detail-img") as HTMLImageElement | null;
    const link = document.getElementById("finance-detail-img-link") as HTMLAnchorElement | null;
    const url = `/api/operations/receipts/${encodeURIComponent(r.receipt_id)}/image`;
    if (img) img.src = url;
    if (link) link.href = url;
    const chip = statusChip(r.status);
    const badge = document.getElementById("finance-detail-status-badge");
    if (badge) {
      badge.textContent = chip.label;
      badge.className = `px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${chip.cls}`;
    }
  }, [selectedId, receipts]);

  const receiptRows =
    receipts.state === "ok" && receipts.data.length > 0
      ? receipts.data.map((r) => {
          const chip = statusChip(r.status);
          const active = r.receipt_id === selectedId;
          return (
            <tr
              key={r.receipt_id}
              data-archon-fin="receipts"
              onClick={() => setSelectedId(r.receipt_id)}
              className={`cursor-pointer transition ${active ? "bg-sky-500/10" : "hover:bg-[var(--secondary)]/40"}`}
            >
              <td className={CELL}>{r.receipt_date || "—"}</td>
              <td className="py-2.5 px-3 font-semibold text-[var(--foreground)] truncate max-w-[160px]">
                {r.merchant || "Unbekannter Händler"}
              </td>
              <td className="py-2.5 px-3">
                <span className="px-2 py-0.5 rounded bg-[var(--secondary)] text-[10px] font-medium text-[var(--foreground)]">
                  {r.category || "Sonstiges"}
                </span>
              </td>
              <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--foreground)] whitespace-nowrap">
                {num(r.amount_gross).toFixed(2)} {r.currency || "EUR"}
              </td>
              <td className="py-2.5 px-3 whitespace-nowrap">
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${chip.cls}`}>
                  {chip.label}
                </span>
              </td>
              <td className="py-2.5 px-3 text-center text-[11px] font-mono text-[var(--muted-foreground)]">
                {r.source || "—"}
              </td>
            </tr>
          );
        })
      : null;

  let receiptsBody: ReactNode = null;
  if (receipts.state === "loading") {
    receiptsBody = (
      <tr data-archon-fin="state">
        <td colSpan={6} className={EMPTY_ROW}>
          Lade Belege …
        </td>
      </tr>
    );
  } else if (receipts.state === "error") {
    receiptsBody = (
      <tr data-archon-fin="state">
        <td colSpan={6} className={`${EMPTY_ROW} text-rose-500`}>
          Belege nicht ladbar: {receipts.message}
        </td>
      </tr>
    );
  } else if (receipts.state === "ok" && receipts.data.length === 0) {
    receiptsBody = (
      <tr data-archon-fin="state">
        <td colSpan={6} className={EMPTY_ROW}>
          Keine Belege erfasst. Neue Belege entstehen über den Upload oder das Telegram-Postfach.
        </td>
      </tr>
    );
  } else {
    receiptsBody = receiptRows;
  }

  let contractsBody: ReactNode = null;
  if (contracts.state === "loading") {
    contractsBody = (
      <tr data-archon-fin="state">
        <td colSpan={6} className={EMPTY_ROW}>
          Lade Verträge …
        </td>
      </tr>
    );
  } else if (contracts.state === "error") {
    contractsBody = (
      <tr data-archon-fin="state">
        <td colSpan={6} className={`${EMPTY_ROW} text-rose-500`}>
          Verträge nicht ladbar: {contracts.message}
        </td>
      </tr>
    );
  } else if (contracts.state === "ok" && contracts.data.length === 0) {
    contractsBody = (
      <tr data-archon-fin="state">
        <td colSpan={6} className={EMPTY_ROW}>
          Noch keine Verträge angelegt.
        </td>
      </tr>
    );
  } else if (contracts.state === "ok") {
    contractsBody = contracts.data.map((c, i) => {
      const done = c.status === "completed";
      const signUrl = /^https?:\/\//i.test(c.sign_url || "") ? c.sign_url : "";
      return (
        <tr key={c.submission_id || `${i}-${c.title || "vertrag"}`} data-archon-fin="contracts" className="hover:bg-[var(--secondary)]/40 transition">
          <td className="py-2.5 px-3 font-semibold text-[var(--foreground)]">{c.title || "Vertrag"}</td>
          <td className="py-2.5 px-3 text-[var(--foreground)]">{c.signer_name || "—"}</td>
          <td className={CELL}>{c.signer_email || "—"}</td>
          <td className="py-2.5 px-3 whitespace-nowrap">
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                done
                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                  : "bg-amber-500/10 text-amber-500 border-amber-500/20"
              }`}
            >
              {done ? "Unterzeichnet" : "Ausstehend"}
            </span>
          </td>
          <td className={CELL}>{c.created_at || "—"}</td>
          <td className="py-2.5 px-3 text-right">
            {signUrl ? (
              <a href={signUrl} target="_blank" rel="noopener noreferrer" className="text-sky-500 hover:underline font-mono text-[11px]">
                Signieren →
              </a>
            ) : (
              <span className="text-[var(--muted-foreground)]">—</span>
            )}
          </td>
        </tr>
      );
    });
  }

  let dunningBody: ReactNode = null;
  if (dunning.state === "loading") {
    dunningBody = (
      <tr data-archon-fin="state">
        <td colSpan={6} className={EMPTY_ROW}>
          Lade Ausgangsrechnungen …
        </td>
      </tr>
    );
  } else if (dunning.state === "error") {
    dunningBody = (
      <tr data-archon-fin="state">
        <td colSpan={6} className={`${EMPTY_ROW} text-rose-500`}>
          Ausgangsrechnungen nicht ladbar: {dunning.message}
        </td>
      </tr>
    );
  } else if (dunning.state === "ok" && dunning.data.length === 0) {
    dunningBody = (
      <tr data-archon-fin="state">
        <td colSpan={6} className={EMPTY_ROW}>
          Keine Ausgangsrechnungen vorhanden.
        </td>
      </tr>
    );
  } else if (dunning.state === "ok") {
    dunningBody = dunning.data.map((inv) => {
      const chip = dunningChip(inv);
      return (
        <tr key={inv.invoice_id} data-archon-fin="dunning" className="hover:bg-[var(--secondary)]/40 transition">
          <td className="py-2.5 px-3 font-mono font-bold text-sky-500 whitespace-nowrap">{inv.invoice_id}</td>
          <td className="py-2.5 px-3 font-semibold text-[var(--foreground)] truncate max-w-[140px]">
            {inv.customer_name || "—"}
          </td>
          <td className={CELL}>{inv.due_date || "—"}</td>
          <td className="py-2.5 px-3 text-right font-mono font-bold text-[var(--foreground)] whitespace-nowrap">
            {num(inv.amount_gross).toFixed(2)} EUR
          </td>
          <td className="py-2.5 px-3 whitespace-nowrap">
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${chip.cls}`}>{chip.label}</span>
          </td>
          <td className="py-2.5 px-3 text-right text-[10.5px] font-mono text-[var(--muted-foreground)]">
            Stufe {inv.recommended_level ?? 1}
          </td>
        </tr>
      );
    });
  }

  return (
    <>
      {receiptsHost ? createPortal(<>{receiptsBody}</>, receiptsHost) : null}
      {contractsHost ? createPortal(<>{contractsBody}</>, contractsHost) : null}
      {dunningHost ? createPortal(<>{dunningBody}</>, dunningHost) : null}
    </>
  );
}
