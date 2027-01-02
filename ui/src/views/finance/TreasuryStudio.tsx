/* Treasury-Studio nativ (P4, 14.12.2026) — ersetzt static/js/treasury_studio.js
 * (M103) innerhalb der Finance-Ansicht.
 *
 * Vertrag:
 *   GET    /api/v2/treasury/overview → {accounts[], pending_approvals[],
 *          transactions[], liquidity_by_currency{}, liquidity_by_type{},
 *          spend_by_category{}, passkey_payments_required, total_spent}
 *   POST   /api/v2/treasury/accounts {passkey_proof_token, name, account_type, currency, balance, identifier}
 *   DELETE /api/v2/treasury/accounts/{id} (Header x-passkey-proof)
 *   POST   /api/v2/treasury/payments/request {account_id, direction, amount, category, recipient, purpose, is_agent_request, requested_by}
 *   POST   /api/v2/treasury/payments/{id}/approve {passkey_proof_token}
 *   POST   /api/v2/treasury/payments/{id}/reject {reason}
 *
 * Passkey-HITL wie Classic: nur wenn overview.passkey_payments_required
 * UND window.requirePasskeyForHitl existiert, wird ein Proof angefordert
 * (in der React-App derzeit kein Provider gemountet — der Server bleibt
 * die durchsetzende Stelle). "Passkey-Regeln" öffnet das Modal auf users
 * (sessionStorage-Intent wie in P1g).
 */

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { confirmAction, promptAction } from "@/components/ui/confirm";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy, LoadingBlock } from "../settings/SettingsKit";

type Rec = Record<string, unknown>;

const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
const sStr = (r: Rec, k: string): string => (typeof r[k] === "string" ? (r[k] as string) : r[k] == null ? "" : String(r[k]));
const sNum = (r: Rec, k: string): number => {
  const n = typeof r[k] === "number" ? (r[k] as number) : parseFloat(sStr(r, k));
  return Number.isFinite(n) ? n : 0;
};

const TYPE_LABELS: Record<string, string> = {
  bank: "Bankkonto",
  paypal: "PayPal",
  stripe: "Stripe",
  crypto_treasury: "Krypto (Watch-Only)",
  crypto_agent_allowance: "Agent-Allowance (x402)",
};

const CUSTODY_LABELS: Record<string, string> = {
  passkey_hitl: "Handy-Passkey / HITL",
  watch_only: "Nur lesend (Watch-Only)",
  allowance_capped: "Gedeckelt (Cap + Allowlist)",
};

const CATEGORIES = [
  "LLM / API",
  "Ads & Marketing",
  "Lieferanten / E-Commerce",
  "Software & Abos",
  "Steuern & Gebuehren",
  "Honorar / Service",
  "Einnahme / Umsatz",
  "Sonstiges",
];

const inputCls =
  "rounded border border-[var(--border)] bg-[var(--page-bg)] px-2 py-1 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--ds-accent)]";

async function apiJson(url: string, opts: RequestInit = {}): Promise<Rec> {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(opts.headers as Record<string, string> | undefined) },
    ...opts,
  });
  const data = (await res.json().catch(() => ({}))) as Rec;
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `HTTP ${res.status}`);
  return data;
}

interface PasskeyResult {
  verified?: boolean;
  proof_token?: string;
  proof?: { proof_token?: string };
}

export function TreasuryStudio() {
  const { t } = useI18n();
  const [overview, setOverview] = useState<Rec | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [catFilter, setCatFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Formular: Konto
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState("bank");
  const [accCur, setAccCur] = useState("EUR");
  const [accBal, setAccBal] = useState("");
  const [accId, setAccId] = useState("");
  // Formular: Transaktion
  const [txAccountId, setTxAccountId] = useState("");
  const [txDir, setTxDir] = useState("out");
  const [txAmt, setTxAmt] = useState("");
  const [txCat, setTxCat] = useState(CATEGORIES[7]);
  const [txRec, setTxRec] = useState("");
  const [txPur, setTxPur] = useState("");
  const [txAgent, setTxAgent] = useState(false);

  const passkeyRequired = overview?.passkey_payments_required === true;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson("/api/v2/treasury/overview");
      setOverview(data);
      const accounts = Array.isArray(data.accounts) ? (data.accounts as Rec[]) : [];
      setTxAccountId((prev) => prev || (accounts[0] ? sStr(accounts[0], "id") : ""));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Proof nur anfordern, wenn Pflicht aktiv UND Provider existiert (Classic-Parität). */
  const requirePasskey = async (label: string, refId: string): Promise<{ verified: boolean; proof_token: string | null } | null> => {
    if (!passkeyRequired) return { verified: true, proof_token: null };
    const fn = (window as unknown as { requirePasskeyForHitl?: unknown }).requirePasskeyForHitl;
    if (typeof fn !== "function") return { verified: true, proof_token: null };
    try {
      const pk = (await (fn as (a: string, l: string, s: boolean, r: string) => Promise<PasskeyResult | null>)(
        "payments",
        label,
        false,
        refId,
      )) as PasskeyResult | null;
      if (!pk?.verified) return null;
      return { verified: true, proof_token: pk.proof_token || pk.proof?.proof_token || null };
    } catch {
      return null;
    }
  };

  const openPasskeySettings = () => {
    try {
      sessionStorage.setItem("archon:settings-intent-tab", "users");
    } catch {
      /* Intent optional */
    }
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openSystemSettingsModal", args: ["users"] } }));
  };

  const addAccount = async () => {
    const name = accName.trim();
    if (!name) {
      setError(t("view.finance.treasury_account_name_required", "Bitte Kontoname eingeben."));
      return;
    }
    setBusyId("acc-add");
    setError(null);
    try {
      const pk = await requirePasskey(t("view.finance.treasury_account_save_label", "Treasury-Konto speichern"), name);
      if (!pk) return;
      await apiJson("/api/v2/treasury/accounts", {
        method: "POST",
        body: JSON.stringify({
          passkey_proof_token: pk.proof_token,
          name,
          account_type: accType,
          currency: accCur || "EUR",
          balance: Number(accBal || 0),
          identifier: accId,
        }),
      });
      setAccName("");
      setAccBal("");
      setAccId("");
      setNotice(t("view.finance.treasury_account_saved", "Konto/Wallet gespeichert."));
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const deleteAccount = async (acc: Rec) => {
    const accIdVal = sStr(acc, "id");
    const ok = await confirmAction({
      title: t("view.finance.treasury_account_delete_title", "Konto/Wallet entfernen?"),
      description: t("view.finance.treasury_account_delete_confirm", "Konto/Wallet wirklich entfernen?"),
      confirmLabel: t("common.delete", "Entfernen"),
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(`del-${accIdVal}`);
    setError(null);
    try {
      const pk = await requirePasskey(t("view.finance.treasury_account_delete_label", "Treasury-Konto entfernen"), accIdVal);
      if (!pk) return;
      const headers: Record<string, string> = {};
      if (pk.proof_token) headers["x-passkey-proof"] = pk.proof_token;
      await apiJson(`/api/v2/treasury/accounts/${encodeURIComponent(accIdVal)}`, { method: "DELETE", headers });
      setNotice(t("view.finance.treasury_account_deleted", "Konto/Wallet entfernt."));
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const submitPayment = async () => {
    const amount = Number(txAmt || 0);
    if (!txAccountId || amount <= 0) {
      setError(t("view.finance.treasury_payment_invalid", "Bitte Konto und gültigen Betrag wählen."));
      return;
    }
    setBusyId("tx-submit");
    setError(null);
    try {
      await apiJson("/api/v2/treasury/payments/request", {
        method: "POST",
        body: JSON.stringify({
          account_id: txAccountId,
          direction: txDir,
          amount,
          category: txCat || "Sonstiges",
          recipient: txRec,
          purpose: txPur,
          is_agent_request: txAgent,
          requested_by: txAgent ? "agent:treasury_bot" : "user",
        }),
      });
      setTxAmt("");
      setTxRec("");
      setTxPur("");
      setNotice(t("view.finance.treasury_payment_recorded", "Transaktion erfasst."));
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const approvePayment = async (tx: Rec) => {
    const txId = sStr(tx, "id");
    setBusyId(`appr-${txId}`);
    setError(null);
    try {
      const pk = await requirePasskey(t("view.finance.treasury_approve_label", "Zahlung freigeben"), txId);
      if (!pk) return;
      await apiJson(`/api/v2/treasury/payments/${encodeURIComponent(txId)}/approve`, {
        method: "POST",
        body: JSON.stringify({ passkey_proof_token: pk.proof_token }),
      });
      setNotice(t("view.finance.treasury_approved", "Zahlung freigegeben."));
      void load();
    } catch (err) {
      setError(`${t("view.finance.treasury_approve_failed", "Freigabe fehlgeschlagen")}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusyId(null);
    }
  };

  const rejectPayment = async (tx: Rec) => {
    const txId = sStr(tx, "id");
    const reason =
      (await promptAction({
        title: t("view.finance.treasury_reject_title", "Zahlung ablehnen"),
        description: t("view.finance.treasury_reject_reason", "Begründung für Ablehnung (optional):"),
        placeholder: t("view.finance.treasury_reject_placeholder", "Begründung (optional)"),
        confirmLabel: t("view.finance.treasury_reject_action", "Ablehnen"),
      })) || "Abgelehnt";
    setBusyId(`rej-${txId}`);
    setError(null);
    try {
      await apiJson(`/api/v2/treasury/payments/${encodeURIComponent(txId)}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setNotice(t("view.finance.treasury_rejected", "Zahlung abgelehnt."));
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return <LoadingBlock t={t} label={t("view.finance.treasury_loading", "Lade Treasury-Übersicht...")} />;
  }
  if (error && !overview) {
    return <Banner tone="danger" title={`${t("view.finance.treasury_load_failed", "Treasury konnte nicht geladen werden")}: ${error}`} />;
  }
  if (!overview) return null;

  const accounts = Array.isArray(overview.accounts) ? (overview.accounts as Rec[]) : [];
  const pending = Array.isArray(overview.pending_approvals) ? (overview.pending_approvals as Rec[]) : [];
  const txs = Array.isArray(overview.transactions) ? (overview.transactions as Rec[]) : [];
  const liqCur = asRec(overview.liquidity_by_currency);
  const liqType = asRec(overview.liquidity_by_type);
  const spendCat = asRec(overview.spend_by_category);

  const liqSummary = Object.keys(liqCur).length
    ? Object.entries(liqCur)
        .map(([c, v]) => `${Number(v).toFixed(2)} ${c}`)
        .join(" · ")
    : "0.00 EUR";
  const filteredTxs = catFilter === "all" ? txs : txs.filter((tx) => (sStr(tx, "category") || "Sonstiges") === catFilter);
  const spendEntries = Object.entries(spendCat).sort((a, b) => Number(b[1]) - Number(a[1]));
  const maxCatSpend = Math.max(1, ...spendEntries.map(([, v]) => Number(v) || 0));

  return (
    <div className="space-y-3 pb-4">
      {error && <Banner tone="danger" title={error} onDismiss={() => setError(null)} />}
      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}

      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs ${
          passkeyRequired
            ? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)]"
            : "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)]"
        }`}
      >
        <div>
          <b>{passkeyRequired ? t("view.finance.treasury_passkey_active", "Handy-Passkey & HITL-Schutz aktiv:") : t("view.finance.treasury_passkey_hint", "Hinweis:")}</b>{" "}
          {passkeyRequired
            ? t("view.finance.treasury_passkey_active_desc", "Agenten können keine Zahlungen oder Limit-Änderungen selbst ausführen. Jede Zahlung erfordert deine Passkey-Freigabe.")
            : t("view.finance.treasury_passkey_hint_desc", "Passkey-Pflicht für Zahlungen ist aktuell in den Benutzer-Settings optional/ausgeschaltet. Aktiviere sie unter Settings -> Benutzer für maximalen Schutz.")}
        </div>
        <button
          type="button"
          onClick={openPasskeySettings}
          className="cursor-pointer rounded-lg border border-current px-2.5 py-1 font-mono font-sans! text-xs hover:opacity-80"
        >
          {t("view.finance.treasury_passkey_rules", "Passkey-Regeln")}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <div className="font-mono font-sans! text-xs text-[var(--text-muted)] uppercase">{t("view.finance.treasury_kpi_liquidity", "Gesamtliquidität")}</div>
          <div className="mt-1 text-base font-black">{liqSummary}</div>
          <div className="mt-0.5 text-xs text-[var(--text-muted)]">
            {t("view.finance.treasury_kpi_accounts", "{count} verbundene Konten/Wallets", { count: accounts.length })}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <div className="font-mono font-sans! text-xs text-[var(--text-muted)] uppercase">{t("view.finance.treasury_kpi_fiat", "Bank + PayPal / Stripe")}</div>
          <div className="mt-1 text-base font-black">
            {(sNum(liqType, "bank") + sNum(liqType, "paypal") + sNum(liqType, "stripe")).toFixed(2)}
          </div>
          <div className="mt-0.5 text-xs text-[var(--text-muted)]">{t("view.finance.treasury_kpi_fiat_hint", "Fiat-Schienen")}</div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <div className="font-mono font-sans! text-xs text-[var(--text-muted)] uppercase">{t("view.finance.treasury_kpi_crypto", "Krypto-Wallets")}</div>
          <div className="mt-1 text-base font-black">
            {(sNum(liqType, "crypto_treasury") + sNum(liqType, "crypto_agent_allowance")).toFixed(2)}
          </div>
          <div className="mt-0.5 text-xs text-[var(--text-muted)]">{t("view.finance.treasury_kpi_crypto_hint", "Treasury + Agent-Allowance")}</div>
        </div>
        <div className={`rounded-xl border p-3 ${pending.length ? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]" : "border-[var(--border)] bg-[var(--card)]"}`}>
          <div className="font-mono font-sans! text-xs text-[var(--text-muted)] uppercase">{t("view.finance.treasury_kpi_pending", "Offene Freigaben")}</div>
          <div className={`mt-1 text-base font-black ${pending.length ? "text-[var(--ds-warning)]" : ""}`}>{pending.length}</div>
          <div className="mt-0.5 text-xs text-[var(--text-muted)]">
            {t("view.finance.treasury_kpi_spent", "Ausgaben gesamt: {amount}", { amount: sNum(overview, "total_spent").toFixed(2) })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <section className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <div className="flex items-center justify-between">
            <h3 className="font-mono font-sans! text-xs font-bold tracking-wider uppercase">
              {t("view.finance.treasury_pending_title", "Offene Zahlungsfreigaben (HITL / Passkey)")}
            </h3>
            <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
              {t("view.finance.treasury_pending_count", "{count} wartend", { count: pending.length })}
            </span>
          </div>
          <div className="max-h-[260px] space-y-2 overflow-y-auto">
            {pending.length === 0 ? (
              <div className="py-4 text-center text-xs text-[var(--text-muted)]">
                {t("view.finance.treasury_pending_empty", "Keine offenen Zahlungsfreigaben.")}
              </div>
            ) : (
              pending.map((tx) => {
                const txId = sStr(tx, "id");
                return (
                  <div key={txId} className="space-y-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--page-bg)] p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">
                        {sNum(tx, "amount").toFixed(2)} {sStr(tx, "currency")} → {sStr(tx, "recipient") || t("view.finance.treasury_recipient_fallback", "Empfänger")}
                      </span>
                      <span className="rounded bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 font-mono font-sans! text-xs text-[var(--ds-warning)]">{sStr(tx, "category")}</span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {sStr(tx, "purpose") || t("view.finance.treasury_purpose_fallback", "Ohne Verwendungszweck")} ·{" "}
                      {t("view.finance.treasury_requested_by", "Angefordert von:")} <b>{sStr(tx, "requested_by")}</b>
                    </div>
                    <div className="font-mono font-sans! text-xs text-[var(--ds-warning)]">{sStr(tx, "policy_note")}</div>
                    <div className="flex gap-2 pt-1">
                      <Button size="sm" variant="primary" onClick={() => void approvePayment(tx)} disabled={busyId === `appr-${txId}`}>
                        <Busy pending={busyId === `appr-${txId}`}>{t("view.finance.treasury_approve", "Mit Passkey freigeben")}</Busy>
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => void rejectPayment(tx)} disabled={busyId === `rej-${txId}`} className="border-[var(--ds-border)] text-[var(--ds-danger)] hover:bg-[var(--ds-bg-subtle)]">
                        {t("view.finance.treasury_reject", "Ablehnen")}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        <section className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <h3 className="font-mono font-sans! text-xs font-bold tracking-wider uppercase">
            {t("view.finance.treasury_spend_title", "Wofür Geld ausgegeben wurde")}
          </h3>
          <div className="space-y-2">
            {spendEntries.length === 0 ? (
              <div className="py-4 text-center text-xs text-[var(--text-muted)]">
                {t("view.finance.treasury_spend_empty", "Noch keine ausgeführten Ausgaben erfasst.")}
              </div>
            ) : (
              spendEntries.map(([cat, val]) => {
                const pct = Math.max(4, Math.round((Number(val) / maxCatSpend) * 100));
                return (
                  <div key={cat} className="space-y-0.5 text-xs">
                    <div className="flex justify-between font-mono font-sans! text-xs">
                      <span>{cat}</span>
                      <b>{Number(val).toFixed(2)}</b>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--page-bg)]">
                      <div className="h-full rounded-full bg-[var(--ds-accent)]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <section className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <h3 className="font-mono font-sans! text-xs font-bold tracking-wider uppercase">
            {t("view.finance.treasury_accounts_title", "Konten, PayPal & Krypto-Wallets")}
          </h3>
          <div className="max-h-[210px] space-y-1.5 overflow-y-auto">
            {accounts.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)]">{t("view.finance.treasury_accounts_empty", "Noch keine Konten/Wallets angelegt.")}</div>
            ) : (
              accounts.map((a) => {
                const aid = sStr(a, "id");
                return (
                  <div key={aid} className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--page-bg)] p-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-semibold">
                        {sStr(a, "name")}{" "}
                        <span className="font-mono font-sans! text-xs text-[var(--ds-accent)]">[{(TYPE_LABELS[sStr(a, "account_type")] ?? sStr(a, "account_type")) || "—"}]</span>
                      </div>
                      <div className="truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
                        {CUSTODY_LABELS[sStr(a, "custody_mode")] ?? sStr(a, "custody_mode")}
                        {sStr(a, "identifier") ? ` · ${sStr(a, "identifier")}` : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono font-sans! font-bold">
                        {sNum(a, "balance").toFixed(2)} {sStr(a, "currency")}
                      </span>
                      <button
                        type="button"
                        aria-label={t("view.finance.treasury_account_delete", "Konto entfernen")}
                        onClick={() => void deleteAccount(a)}
                        disabled={busyId === `del-${aid}`}
                        className="cursor-pointer text-xs text-[var(--ds-danger)] hover:text-[var(--ds-danger)]"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--border)] pt-2 text-xs md:grid-cols-3">
            <input id="tr-acc-name" placeholder={t("view.finance.treasury_acc_name_ph", "Kontoname (z. B. Geschäftskonto)")} className={inputCls} value={accName} onChange={(e) => setAccName(e.target.value)} />
            <select id="tr-acc-type" aria-label={t("view.finance.treasury_acc_type", "Kontoart")} className={`${inputCls} cursor-pointer`} value={accType} onChange={(e) => setAccType(e.target.value)}>
              <option value="bank">{TYPE_LABELS.bank}</option>
              <option value="paypal">{TYPE_LABELS.paypal}</option>
              <option value="stripe">{TYPE_LABELS.stripe}</option>
              <option value="crypto_treasury">{TYPE_LABELS.crypto_treasury}</option>
              <option value="crypto_agent_allowance">{TYPE_LABELS.crypto_agent_allowance}</option>
            </select>
            <input id="tr-acc-cur" placeholder="EUR/USD/USDC" aria-label={t("view.finance.treasury_acc_currency", "Währung")} className={`${inputCls} font-mono font-sans!`} value={accCur} onChange={(e) => setAccCur(e.target.value)} />
            <input id="tr-acc-bal" type="number" step="0.01" placeholder={t("view.finance.treasury_acc_balance_ph", "Kontostand")} aria-label={t("view.finance.treasury_acc_balance", "Kontostand")} className={`${inputCls} font-mono font-sans!`} value={accBal} onChange={(e) => setAccBal(e.target.value)} />
            <input id="tr-acc-id" placeholder={t("view.finance.treasury_acc_identifier_ph", "IBAN / E-Mail / Wallet")} aria-label={t("view.finance.treasury_acc_identifier", "Kennung")} className={inputCls} value={accId} onChange={(e) => setAccId(e.target.value)} />
            <Button size="sm" variant="primary" id="tr-acc-add" onClick={() => void addAccount()} disabled={busyId === "acc-add"}>
              <Busy pending={busyId === "acc-add"}>{t("view.finance.treasury_acc_add", "+ Konto/Wallet")}</Busy>
            </Button>
          </div>
        </section>

        <section className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <h3 className="font-mono font-sans! text-xs font-bold tracking-wider uppercase">
            {t("view.finance.treasury_tx_title", "Zahlung / Ausgabe / Eingang erfassen")}
          </h3>
          <div className="grid grid-cols-2 gap-1.5 text-xs md:grid-cols-3">
            <select id="tr-tx-acc" aria-label={t("view.finance.treasury_tx_account", "Konto")} className={`${inputCls} cursor-pointer`} value={txAccountId} onChange={(e) => setTxAccountId(e.target.value)}>
              {accounts.length === 0 && <option value="">{t("view.finance.treasury_no_accounts", "Kein Konto vorhanden")}</option>}
              {accounts.map((a) => (
                <option key={sStr(a, "id")} value={sStr(a, "id")}>
                  {sStr(a, "name")} ({sStr(a, "currency")})
                </option>
              ))}
            </select>
            <select id="tr-tx-dir" aria-label={t("view.finance.treasury_tx_direction", "Richtung")} className={`${inputCls} cursor-pointer`} value={txDir} onChange={(e) => setTxDir(e.target.value)}>
              <option value="out">{t("view.finance.treasury_tx_out", "Ausgabe (Zahlung)")}</option>
              <option value="in">{t("view.finance.treasury_tx_in", "Einnahme (Gutschrift)")}</option>
            </select>
            <input id="tr-tx-amt" type="number" step="0.01" placeholder={t("view.finance.treasury_tx_amount_ph", "Betrag")} aria-label={t("view.finance.treasury_tx_amount_ph", "Betrag")} className={`${inputCls} font-mono font-sans!`} value={txAmt} onChange={(e) => setTxAmt(e.target.value)} />
            <select id="tr-tx-cat" aria-label={t("view.finance.treasury_tx_category", "Kategorie")} className={`${inputCls} cursor-pointer`} value={txCat} onChange={(e) => setTxCat(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input id="tr-tx-rec" placeholder={t("view.finance.treasury_tx_recipient_ph", "Empfänger / Anbieter")} aria-label={t("view.finance.treasury_tx_recipient_ph", "Empfänger / Anbieter")} className={inputCls} value={txRec} onChange={(e) => setTxRec(e.target.value)} />
            <input id="tr-tx-pur" placeholder={t("view.finance.treasury_tx_purpose_ph", "Verwendungszweck")} aria-label={t("view.finance.treasury_tx_purpose_ph", "Verwendungszweck")} className={inputCls} value={txPur} onChange={(e) => setTxPur(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" id="tr-tx-agent" checked={txAgent} onChange={(e) => setTxAgent(e.target.checked)} />
              <span className="text-xs text-[var(--text-muted)]">
                {t("view.finance.treasury_tx_agent_test", "Als Agent-Anfrage testen (landet bei Passkey/HITL in Freigabe)")}
              </span>
            </label>
            <Button size="sm" variant="primary" id="tr-tx-submit" onClick={() => void submitPayment()} disabled={busyId === "tx-submit"}>
              <Busy pending={busyId === "tx-submit"}>{t("view.finance.treasury_tx_submit", "Erfassen")}</Busy>
            </Button>
          </div>
        </section>
      </div>

      <section className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono font-sans! text-xs font-bold tracking-wider uppercase">
            {t("view.finance.treasury_ledger_title", "Transaktions-Ledger (SHA-256 Audit-Chain)")}
          </h3>
          <select id="tr-ledger-cat" aria-label={t("view.finance.treasury_ledger_filter", "Kategorie filtern")} className={`${inputCls} cursor-pointer`} value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
            <option value="all">{t("view.finance.treasury_all_categories", "Alle Kategorien")}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="max-h-[260px] space-y-1.5 overflow-y-auto">
          {filteredTxs.length === 0 ? (
            <div className="py-3 text-center text-xs text-[var(--text-muted)]">
              {t("view.finance.treasury_ledger_empty", "Keine Transaktionen in dieser Kategorie.")}
            </div>
          ) : (
            filteredTxs.map((tx, i) => (
              <div key={sStr(tx, "id") || i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--page-bg)] p-2 text-xs">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-mono font-sans! font-bold ${sStr(tx, "direction") === "in" ? "text-[var(--ds-success)]" : "text-[var(--ds-danger)]"}`}>
                      {sStr(tx, "direction") === "in" ? "+" : "-"}
                      {sNum(tx, "amount").toFixed(2)} {sStr(tx, "currency")}
                    </span>
                    <span className="truncate font-semibold">{sStr(tx, "recipient") || "—"}</span>
                    <span className="rounded border border-[var(--border)] px-1.5 py-0.5 font-mono font-sans! text-xs">{sStr(tx, "category")}</span>
                    {tx.passkey_verified === true && (
                      <span className="rounded bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 font-mono font-sans! text-xs text-[var(--ds-success)]">Passkey</span>
                    )}
                  </div>
                  <div className="truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
                    {sStr(tx, "purpose")} · {t("view.finance.treasury_status_label", "Status:")} {sStr(tx, "status")} · Hash: {sStr(tx, "entry_hash").slice(0, 12)}
                  </div>
                </div>
                <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">{sStr(tx, "created_at").replace("T", " ").slice(0, 19)}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

export default TreasuryStudio;
