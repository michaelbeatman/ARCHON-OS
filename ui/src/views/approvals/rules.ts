import type { ApprovalPolicy, ApprovalRequestItem } from "@/lib/api";

export type RuleDomain = "finance" | "email" | "system";

export const DOMAIN_LABEL: Record<RuleDomain, string> = { finance: "Geld", email: "E-Mail", system: "Sicherheit" };

interface RuleCopy {
  label: string;
  hint: string;
  unit?: "€" | "%" | "Std";
}

export const RULES: Record<string, RuleCopy> = {
  finance_auto_approval_max: { label: "Bis zu diesem Betrag selbst entscheiden", hint: "Kleinere Beträge werden ohne Rückfrage verbucht", unit: "€" },
  finance_four_eyes_min: { label: "Zweite Person ab", hint: "Dann müssen zwei zustimmen", unit: "€" },
  finance_timeout_hours: { label: "Erinnern nach", hint: "Danach geht es an dich oder deine Vertretung", unit: "Std" },
  email_require_approval: { label: "E-Mails nach außen freigeben", hint: "Nichts geht ohne dein Ja raus" },
  email_timeout_hours: { label: "An E-Mails erinnern nach", hint: "Wartet ein Entwurf länger, kommt eine Erinnerung", unit: "Std" },
  email_whitelist_domains: { label: "Ohne Rückfrage erlaubt an", hint: "Vertraute Domains, mit Komma getrennt" },
  system_require_approval_keys: { label: "Neue API-Schlüssel bestätigen", hint: "Gilt für Schlüssel mit Schreibrechten" },
  system_emergency_bypass: { label: "Notfall-Bypass", hint: "Derzeit ohne Wirkung: noch nicht gebaut" },
  system_timeout_hours: { label: "An IT-Freigaben erinnern nach", hint: "Danach wird eskaliert", unit: "Std" },
};

export function ruleCopy(policy: ApprovalPolicy): RuleCopy {
  const known = RULES[policy.policy_key ?? ""];
  if (known) return known;
  const key = policy.policy_key ?? "";
  return { label: policy.label || key, hint: policy.description || "", unit: /percent|pct/.test(key) ? "%" : /eur|amount/.test(key) ? "€" : /hours/.test(key) ? "Std" : undefined };
}

export const isSwitch = (policy: ApprovalPolicy): boolean => ["true", "false"].includes(String(policy.policy_value ?? "").toLowerCase());

export function euro(value: number): string {
  return `${value.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}

const valueOf = (policies: ReadonlyArray<ApprovalPolicy>, key: string): string => policies.find((p) => p.policy_key === key)?.policy_value ?? "";

/** Beispielbeträge rund um die beiden Grenzen. */
export function amountExamples(auto: number, four: number): Array<{ amount: number; text: string; kind: "direct" | "ask" | "two" }> {
  const low = Math.max(1, Math.floor(auto * 0.8));
  const mid = Math.round((auto + four) / 2);
  const high = Math.round(four * 1.8);
  const out: Array<{ amount: number; text: string; kind: "direct" | "ask" | "two" }> = [];
  if (auto > 0) out.push({ amount: low, text: "wird direkt verbucht", kind: "direct" });
  if (four > auto) out.push({ amount: mid, text: "du wirst gefragt", kind: "ask" });
  out.push({ amount: high, text: "zwei müssen zustimmen", kind: "two" });
  return out;
}

/** Warum diese Freigabe bei dir liegt. Ohne passende Regel bleibt der Satz weg. */
export function whyAsked(request: ApprovalRequestItem, policies: ReadonlyArray<ApprovalPolicy>): string {
  const amount = Number(request.amount ?? 0);
  const auto = Number(valueOf(policies, "finance_auto_approval_max"));
  const four = Number(valueOf(policies, "finance_four_eyes_min"));
  if (request.domain === "finance" && amount > 0) {
    if (four > 0 && amount >= four) return `Du wirst gefragt, weil der Betrag ${euro(four)} erreicht. Dann müssen zwei zustimmen.`;
    if (auto >= 0 && amount >= auto) return `Du wirst gefragt, weil der Betrag nicht unter deiner Grenze von ${euro(auto)} liegt.`;
  }
  if (request.domain === "email" && valueOf(policies, "email_require_approval") === "true") return "Du wirst gefragt, weil E-Mails nach außen deine Freigabe brauchen.";
  if (String(request.id).startsWith("gate-")) return "Du wirst gefragt, weil dafür zusätzliche Rechte nötig sind.";
  return "";
}

/** „noch 22 Std“, „noch 40 Min“ oder „überfällig“. */
export function timeLeft(expiresAt: number, now: number): string {
  if (!expiresAt) return "";
  const minutes = Math.round((expiresAt - now) / 60_000);
  if (minutes <= 0) return "überfällig";
  return minutes < 90 ? `noch ${minutes} Min` : `noch ${Math.round(minutes / 60)} Std`;
}
