/** Aus technischen Aktionsnamen wird ein Satz. Unbekanntes bleibt lesbar stehen. */
import type { AuditLogEntry } from "@/lib/api";

const ACTIONS: Record<string, string> = {
  shutdown_hook: "Archon sauber beendet",
  startup_hook: "Archon gestartet",
  chain_head_anchor: "Stand der Prüfkette festgehalten",
  llm_call_dispatched: "Modell aufgerufen",
  llm_dispatch_failed: "Modellaufruf fehlgeschlagen",
  local_model_unverified: "Lokales Modell nicht bestätigt",
  fleet_self_healing_loop_failed: "Selbstheilung der Dienste fehlgeschlagen",
  loop_external_alarm: "Hintergrunddienst meldet Alarm",
  PROMPT_INJECTION_BLOCKED: "Verdächtige Anweisung abgewehrt",
  input_blocked: "Eingabe abgewiesen",
  backup_restored: "Sicherung zurückgespielt",
  snapshot_restored: "Früheren Stand zurückgeholt",
  decision_saved: "Beschluss gespeichert",
  decision_resolved: "Entscheidung getroffen",
  approve: "Freigabe erteilt",
  deny: "Freigabe abgelehnt",
  reject: "Abgelehnt",
  grant: "Recht erteilt",
  payment_approved: "Zahlung freigegeben",
  payment_rejected: "Zahlung abgelehnt",
  settings_saved: "Einstellung geändert",
  privacy_routing_updated: "Datenschutz-Weiterleitung geändert",
  tenant_switched: "Mandant gewechselt",
  rbac_denied: "Zugriff verweigert",
  document_converted: "Dokument umgewandelt",
  verfahrensdokumentation_pdf_exported: "Verfahrensdokumentation als PDF erstellt",
};

const CATEGORIES: Record<string, string> = {
  llm_dispatch: "Modell",
  config: "Einstellung",
  api_keys: "Schlüssel",
  agents: "Agent",
  finance: "Geld",
  email: "E-Mail",
  kanban: "Aufgabe",
  boardroom: "Boardroom",
  security: "Sicherheit",
  privacy: "Datenschutz",
  recovery: "Selbstheilung",
  shutdown: "System",
  chain_anchor: "Prüfkette",
  chat_input: "Chat",
  backup: "Sicherung",
  governance: "Regeln",
  operations: "Betrieb",
  system: "System",
};

export const categoryLabel = (category?: string): string => CATEGORIES[(category || "system").toLowerCase()] ?? category ?? "System";

export function auditSentence(entry: Pick<AuditLogEntry, "action" | "event_type" | "payload_parsed" | "provider" | "model">): string {
  const action = entry.action || entry.event_type || "";
  const payload = (entry.payload_parsed ?? {}) as Record<string, unknown>;
  if (action.startsWith("llm_dispatch_blocked")) return "Modellaufruf gestoppt";
  const known = ACTIONS[action];
  const subject = String(payload.title || payload.subject || "");
  if (action === "llm_call_dispatched") {
    const model = String(entry.model || payload.model || "");
    return model ? `Modell aufgerufen: ${model}` : known!;
  }
  const text = known ?? (action ? action.replace(/_/g, " ") : "Eintrag");
  return subject ? `${text}: ${subject}` : text;
}
