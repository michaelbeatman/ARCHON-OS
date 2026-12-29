/** Protokoll in normalen Sätzen: ein Eintrag aus dem Audit-Log wird zu „Archon wurde beendet“. */

export interface AuditLike {
  id?: number | string;
  agent_id?: string;
  action?: string;
  category?: string;
  event_type?: string;
  timestamp?: string;
  payload?: string;
  payload_json?: string;
}

const EXACT: Record<string, string> = {
  shutdown_hook: "Archon wurde beendet",
  shutdown: "Archon wurde beendet",
  shutdown_incomplete: "Archon wurde unvollständig beendet",
  startup: "Archon wurde gestartet",
  startup_hook: "Archon wurde gestartet",
  chain_head_anchor: "Protokollkette gesichert",
  model_response_accepted: "Modellantwort angenommen",
  model_response_rejected: "Modellantwort abgelehnt",
  model_response_conflict: "Modellantwort widersprüchlich",
  fleet_self_healing_loop_failed: "Selbstheilung der Agenten fehlgeschlagen",
  local_model_unverified: "Lokales Modell nicht bestätigt",
  login_success: "Angemeldet",
  login_failed: "Anmeldung fehlgeschlagen",
  logout: "Abgemeldet",
  account_locked: "Konto gesperrt",
  api_key_create: "Zugang für andere Programme angelegt",
  api_key_revoke: "Zugang für andere Programme entzogen",
  api_key_delete: "Zugang für andere Programme gelöscht",
  api_key_rotate: "Zugang für andere Programme erneuert",
  tenant_switched: "Firma gewechselt",
  webhook_received: "Nachricht von außen empfangen",
  webhook_delivered: "Nachricht nach außen gesendet",
  webhook_duplicate_ignored: "Doppelte Nachricht von außen übersprungen",
  inbound_quarantined: "Eingang in Quarantäne gelegt",
  prompt_injection_quarantine: "Verdächtiger Text in Quarantäne gelegt",
  sender_trust_toggled: "Vertrauen für Absender geändert",
  approval_escalation: "Freigabe weitergegeben",
  approval_delegation: "Vertretung geändert",
  delegation_settings: "Übergaberegeln geändert",
  status_forced: "Status ohne Prüfung gesetzt",
  taint_hitl_resolved: "Sicherheitsfrage entschieden",
  zero_egress_firewall_blocked: "Verbindung nach außen gesperrt",
  blocked_hitl: "Aktion wartet auf deine Freigabe",
  blocked_physical_safety: "Aktion aus Sicherheitsgründen gesperrt",
  tool_policy_denied: "Werkzeug durch Regel gesperrt",
  predecision_denied: "Aufgabe vor dem Start gestoppt",
  image_generate: "Bild erzeugt",
  voice_tts: "Text vorgelesen",
};

const WORDS: Record<string, string> = {
  approve: "freigegeben", approved: "freigegeben", reject: "abgelehnt", rejected: "abgelehnt",
  create: "angelegt", created: "angelegt", update: "geändert", updated: "geändert", delete: "gelöscht", deleted: "gelöscht",
  start: "gestartet", started: "gestartet", stop: "gestoppt", stopped: "gestoppt", failed: "fehlgeschlagen", success: "erfolgreich",
  completed: "abgeschlossen", restore: "wiederhergestellt", restored: "wiederhergestellt", backup: "Sicherung", task: "Aufgabe",
  policy: "Regel", approval: "Freigabe", settings: "Einstellungen", config: "Einstellungen", agent: "Agent", workflow: "Workflow",
  file: "Datei", email: "E-Mail", user: "Benutzer", login: "Anmeldung", budget: "Budget", model: "Modell", plugin: "Plugin",
  blocked: "gesperrt", sent: "gesendet", received: "empfangen", changed: "geändert", enabled: "eingeschaltet", disabled: "ausgeschaltet",
  profile: "Agent", document: "Dokument", exported: "exportiert", imported: "importiert", run: "Lauf", timeout: "Zeit abgelaufen",
};

export const AUDIT_AREAS: Record<string, string> = {
  shutdown: "System", system: "System", chain_anchor: "Protokoll", governance: "Freigabe", security: "Sicherheit", auth: "Anmeldung",
  llm: "Modell", llm_dispatch: "Modell", config: "Einstellung", settings: "Einstellung", api_keys: "Zugänge", api_key: "Zugänge",
  agent: "Agent", agents: "Agent", finance: "Finanzen", email: "E-Mail", kanban: "Aufgabe", workflow: "Workflow", approval: "Freigabe",
};

export function auditArea(category?: string): string {
  const key = (category ?? "").toLowerCase();
  return AUDIT_AREAS[key] ?? (key ? key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "System");
}

/** Bekannte Kürzel als Satz, unbekannte Wort für Wort übersetzt. Nie eine erfundene Aussage. */
export function auditSentence(entry: AuditLike): string {
  const raw = (entry.action || entry.event_type || entry.category || "").trim();
  if (!raw) return "Eintrag ohne Beschreibung";
  const key = raw.toLowerCase();
  if (EXACT[key]) return EXACT[key];
  if (/[äöüß ]/i.test(raw)) return raw;
  const words = key.split(/[._\-:]+/).filter(Boolean);
  const text = (words.every((w) => WORDS[w]) ? words.map((w) => WORDS[w]) : words).join(" ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export type AuditLevel = "ok" | "warn" | "bad";

export function auditLevel(entry: AuditLike): AuditLevel {
  const a = `${entry.action ?? ""} ${entry.event_type ?? ""}`.toLowerCase();
  if (/fail|error|locked|incomplete|tamper/.test(a)) return "bad";
  if (/block|denied|reject|quarant|timeout|bypass/.test(a)) return "warn";
  return "ok";
}

export function auditClock(timestamp?: string): string {
  const d = timestamp ? new Date(timestamp) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "";
}

export interface AuditGroup {
  key: string;
  text: string;
  time: string;
  count: number;
  level: AuditLevel;
  entry: AuditLike;
}

/** Fasst direkt aufeinanderfolgende gleiche Sätze zu einer Zeile zusammen (neueste zuerst). */
export function groupAudit(entries: readonly AuditLike[]): AuditGroup[] {
  const out: AuditGroup[] = [];
  for (const entry of entries) {
    const text = auditSentence(entry);
    const last = out[out.length - 1];
    if (last && last.text === text && last.entry.agent_id === entry.agent_id) {
      last.count += 1;
      continue;
    }
    out.push({ key: String(entry.id ?? out.length), text, time: auditClock(entry.timestamp), count: 1, level: auditLevel(entry), entry });
  }
  return out;
}
