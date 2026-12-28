/* Settings-Suchindex (P1f, 13.12.2026) — native Ablösung von
 * static/js/settings_search.js (CURATED_SETTINGS + DOM-Scan).
 *
 * Der Classic-Index scannte gerenderte DOM-Karten aller Tabs; im React-
 * Modal ist nur der aktive Tab gemountet, daher ist der Index hier
 * kuratiert-statisch (gleiche Scoring-Gewichte wie das Original:
 * Titel 15, Keywords 12, Sektion 6, Beschreibung 4). Einträge, deren
 * elementId nativ (noch) nicht existiert, fallen beim Sprung auf die
 * Tab-Ebene zurück (jumpToSetting im Modal).
 */

export interface SearchEntry {
  tab: string;
  elementId: string;
  title: string;
  section: string;
  description: string;
  keywords: string[];
}

export interface TabMeta {
  name: string;
  color: string;
}

export const TAB_META: Record<string, TabMeta> = {
  kernel: { name: "HERMES CORE", color: "text-[var(--ds-accent)]" },
  jev: { name: "PREDECISION (JEV)", color: "text-amber-500" },
  memory: { name: "2ND BRAIN (MEMORY)", color: "text-[var(--ds-accent)]" },
  "email-guard": { name: "INJECTION GUARD", color: "text-rose-500" },
  validate: { name: "QUALITY GATE", color: "text-cyan-500" },
  cost: { name: "COST GUARD", color: "text-emerald-500" },
  services: { name: "CONTAINER & DIENSTE", color: "text-amber-500" },
  routing: { name: "PROVIDER & GATEWAY", color: "text-[var(--ds-accent)]" },
  keys: { name: "API-KEYS & ACCESS", color: "text-rose-500" },
  credentials: { name: "CREDENTIALS & SCOPES", color: "text-teal-500" },
  frameworks: { name: "METHODIKEN", color: "text-blue-500" },
  comm: { name: "KOMMUNIKATION", color: "text-teal-500" },
  design: { name: "DESIGN", color: "text-pink-500" },
  corporate: { name: "CORPORATE & VORLAGEN", color: "text-sky-500" },
  users: { name: "BENUTZER & ROLLEN", color: "text-sky-500" },
  update: { name: "SYSTEM-UPDATE", color: "text-orange-500" },
};

export const SEARCH_INDEX: SearchEntry[] = [
  // --- Aus CURATED_SETTINGS (Classic) übernommen ---
  {
    tab: "kernel",
    elementId: "hermes-cfg-language",
    title: "Systemsprache (Language / Lokalisierung)",
    section: "3. Anzeige, Streaming & Benutzeroberfläche",
    description: "Zentrale Oberflächen- und Dialogsprache für Archon OS (Deutsch, English, Español, Français, Português, Русский, 日本語, 한국어, 简体中文).",
    keywords: ["sprache", "language", "deutsch", "englisch", "german", "english", "spanisch", "französisch", "portugiesisch", "russisch", "japanisch", "koreanisch", "chinesisch", "i18n", "lokalisierung", "übersetzung", "systemsprache"],
  },
  {
    tab: "kernel",
    elementId: "hermes-sec-13",
    title: "Spracherkennung (STT) & Sprachausgabe (Voice / TTS)",
    section: "13. Spracherkennung & Sprachausgabe",
    description: "Audio-Transkription (Groq Whisper) und automatische Sprachausgabe (Edge-TTS, ElevenLabs). Audio-Sprache und Stimmen-Modell.",
    keywords: ["voice", "stimme", "audio", "tts", "stt", "whisper", "vorlesen", "mikrofon", "sprache", "speech"],
  },
  {
    tab: "kernel",
    elementId: "hermes-cfg-model-default",
    title: "Standard LLM-Modell & Provider-Routing",
    section: "1. Standard-Modell & Provider-Routing",
    description: "Zentrales KI-Gehirn für autonome Aufgaben (z. B. z-ai/glm-5.3, Claude 3.5 Sonnet, Gemini 2.5 Flash, GPT-4o).",
    keywords: ["modell", "model", "llm", "glm", "claude", "gemini", "gpt", "provider", "openrouter", "standardmodell", "ki-modell"],
  },
  {
    tab: "kernel",
    elementId: "hermes-sec-2",
    title: "Kontextfenster, Token-Limits & Kompression",
    section: "2. Kontextfenster & Token-Limits",
    description: "Maximale Kontextgröße in Tokens, Max Output Tokens, Reasoning-Tiefe und automatische Kontextkompression.",
    keywords: ["kontext", "context", "tokens", "limits", "kompression", "reasoning", "fenster", "max_tokens"],
  },
  {
    tab: "users",
    elementId: "auth-mode-toggle",
    title: "Authentifizierungs-Modus (Einzelplatz vs. Multi-User)",
    section: "Benutzer & Rollen (RBAC)",
    description: "Schaltet zwischen barrierefreiem Einzelplatz-Modus (ohne Login-Zwang) und sicherem Multi-User-Betrieb mit RBAC um.",
    keywords: ["auth", "login", "passwort", "einzelplatz", "multi-user", "anmeldung", "sicherheit", "schalter", "modus", "authentifizierung"],
  },
  {
    tab: "users",
    elementId: "settings-users-table-body",
    title: "Benutzerverwaltung & Rollen (Admin, Operator, Viewer)",
    section: "Benutzer & Rollen (RBAC)",
    description: "Benutzerkonten anlegen, bearbeiten oder löschen. Rechte vergeben: Admin (Vollzugriff), Operator (Tasks & CRM), Viewer (Nur-Lesen).",
    keywords: ["user", "benutzer", "account", "rolle", "admin", "operator", "viewer", "rechte", "rbac", "mitarbeiter", "kennwort"],
  },
  {
    tab: "users",
    elementId: "settings-passkey-panel",
    title: "Passkey / WebAuthn HITL-Verifizierung",
    section: "Benutzer & Rollen (RBAC)",
    description: "Passkeys pro Benutzer und Adresse (Desktop & Handy) registrieren, testen und für kritische Freigaben erzwingen.",
    keywords: ["passkey", "webauthn", "fido2", "hitl", "biometrie", "windows hello", "touch id", "face id", "yubikey", "handy", "desktop"],
  },
  {
    tab: "users",
    elementId: "settings-mobile-access",
    title: "Sicherer mobiler Zugang (Tailscale Serve)",
    section: "Benutzer & Rollen (RBAC)",
    description: "Tailscale installieren, HTTPS-Zertifikate aktivieren, private Handy-Adresse eintragen und .env-Snippet für Docker kopieren.",
    keywords: ["tailscale", "handy", "mobil", "mobile", "smartphone", "passkey", "https", "magicdns", "serve", "funnel", "docker", "proxy", "fernzugriff", "app"],
  },
  {
    tab: "keys",
    elementId: "settings-tab-keys",
    title: "API-Keys & Externe Provider-Zugänge",
    section: "API-Keys & Access",
    description: "Verwaltung von API-Keys für OpenAI, Anthropic, OpenRouter, DeepSeek, Groq, Google Gemini, Perplexity und interne Archon API-Schlüssel.",
    keywords: ["api", "key", "keys", "token", "openai", "anthropic", "openrouter", "groq", "deepseek", "gemini", "zugang", "passwort", "secret", "schlüssel"],
  },
  {
    tab: "services",
    elementId: "settings-tab-services",
    title: "Container & Hintergrunddienste",
    section: "Container & Dienste",
    description: "Status und Steuerung aller Docker-Container (ARCHON-OS, Watchdog, Hermes Daemon, SearXNG, DB, Ports 8501, 8420).",
    keywords: ["docker", "container", "watchdog", "daemon", "dienst", "dienste", "port", "status", "restart", "cpu", "ram", "neustart"],
  },
  {
    tab: "routing",
    elementId: "settings-tab-routing",
    title: "Provider-Routing & Fallback-Ketten",
    section: "Provider & Gateway",
    description: "LLM-Routing-Strategien, Ausweich-Provider bei Rate-Limits, Latenzoptimierung und Gateway-Endpunkte.",
    keywords: ["routing", "gateway", "fallback", "provider", "ausweich", "latenz", "rate-limit", "openrouter", "ausfallschutz"],
  },
  {
    tab: "kernel",
    elementId: "sec4-zero-egress-governance-card",
    title: "Zero-Egress, Privacy-Router Hard-Block & SHA-256 LLM-Dispatch-Kette",
    section: "Sicherheit & Zero-Egress (Modul 32)",
    description: "Harter Fail-Closed Block bei Offline-Lokalmodell für Finanzen/Verträge/CRM, isoliertes Docker-Worker-Netz ohne Internet-Route (Internal=true) und SHA-256-Protokollierung jedes LLM-Calls.",
    keywords: ["zero-egress", "zero egress", "privacy-router", "hard-block", "hard block", "dsgvo", "lokal", "ollama", "sha-256", "hashkette", "audit-log", "llm-dispatch", "worker", "internal", "docker-netzwerk", "crm", "finanzen", "verträge"],
  },
  {
    tab: "comm",
    elementId: "settings-tab-comm",
    title: "Kommunikation (Telegram, SMTP, Webhooks)",
    section: "Kommunikations-Gateways",
    description: "Telegram-Bot Anbindung, SMTP/E-Mail-Server, n8n-Workflow-Automatisierung und Webhook-Empfänger.",
    keywords: ["telegram", "bot", "mail", "email", "smtp", "postfach", "n8n", "webhook", "nachrichten", "benachrichtigung"],
  },
  {
    tab: "update",
    elementId: "settings-tab-update",
    title: "System-Update & Git-Synchronisation",
    section: "System-Update",
    description: "Prüfen auf neue Updates aus dem GitHub Repository, automatische System-Snapshots und Rollback-Wiederherstellung.",
    keywords: ["update", "git", "snapshot", "backup", "pull", "version", "wiederherstellen", "upgrade", "sicherung", "stand"],
  },
  {
    tab: "design",
    elementId: "settings-tab-design",
    title: "Design, Theme & Erscheinungsbild",
    section: "Design System",
    description: "Farbschemata (Dark Mode, Light Mode), Akzentfarben, Typografie, Sidebar-Layout und visuelle Dichte.",
    keywords: ["design", "theme", "dark mode", "light mode", "farbe", "color", "akzent", "layout", "ui", "aussehen", "schrift"],
  },
  {
    tab: "kernel",
    elementId: "settings-tab-kernel",
    title: "Autonomie-Level & Modul-Freigaben (36 Module)",
    section: "Autonomie & Governance",
    description: "Human-in-the-Loop (HITL) Bestätigungen, Berechtigungsgrenzen für Dateizugriffe, Shell-Befehle und Web-Recherche.",
    keywords: ["autonomie", "freigabe", "hitl", "bestätigung", "sicherheit", "zero-trust", "berechtigung", "module", "grenzen"],
  },
  {
    tab: "jev",
    elementId: "settings-tab-jev",
    title: "Plugins, MCP Server & JEV-Kostenoptimierung",
    section: "Plugins & Erweiterungen",
    description: "Model Context Protocol (MCP) Server, Tool-Pruning, FastPath-Cache und Token-Kostenoptimierer.",
    keywords: ["plugin", "plugins", "mcp", "jev", "kosten", "cost", "pruning", "fastpath", "erweiterung", "tools"],
  },
  // --- Feldebene (native Tabs) ---
  {
    tab: "jev",
    elementId: "setting-jev-enabled",
    title: "PreDecision Fast-Routing aktivieren (JEV)",
    section: "PREDECISION",
    description: "Ultraschneller System-1 Vorfilter für Befehle und dynamisches Tool-Pruning zur Token-Ersparnis.",
    keywords: ["predecision", "jev", "fast-routing", "vorfilter", "typesafe", "guardrails"],
  },
  {
    tab: "jev",
    elementId: "setting-jev-key",
    title: "JEV API-Key",
    section: "PREDECISION",
    description: "Zugangsschlüssel für den TypeSafe-AI-/OpenRouter-Endpunkt des PreDecision-Filters.",
    keywords: ["jev", "api-key", "schlüssel", "typesafe", "openrouter"],
  },
  {
    tab: "memory",
    elementId: "setting-memory-vault",
    title: "Obsidian Vault Pfad (Memory)",
    section: "2ND BRAIN",
    description: "Ziel-Verzeichnis der Obsidian-Konsolidierung (Second Brain) für Learnings und Gesprächs-Notizen.",
    keywords: ["memory", "obsidian", "vault", "gedächtnis", "second brain", "konsolidierung"],
  },
  {
    tab: "memory",
    elementId: "setting-memory-threshold",
    title: "Memory Eviction-Schwelle & Halbwertszeit",
    section: "2ND BRAIN",
    description: "Relevanz-Schwelle und zeitlicher Zerfall (Decay) für verblasste Gedächtnis-Einträge.",
    keywords: ["decay", "zerfall", "eviction", "schwelle", "halbwertszeit", "relevanz", "vergessen"],
  },
  {
    tab: "email-guard",
    elementId: "setting-guard-sensitivity",
    title: "Injection Guard Sicherheitsstufe",
    section: "INJECTION GUARD",
    description: "Regex- und Heuristik-Scan eingehender Nachrichten auf Prompt-Injection (moderat/strikt/Audit).",
    keywords: ["injection", "guard", "prompt-injection", "sicherheit", "email", "scan", "sensitivity"],
  },
  {
    tab: "validate",
    elementId: "setting-validate-min-score",
    title: "Quality Gate Mindest-Score",
    section: "QUALITY GATE",
    description: "Halluzinations-Prüfung von KI-Antworten vor der Freigabe — Schwelle und Aktion bei Unterschreitung.",
    keywords: ["validate", "quality gate", "halluzination", "score", "qualität", "prüfung"],
  },
  {
    tab: "cost",
    elementId: "sysset-guard-daily-budget",
    title: "Tägliches Ausgabenlimit (Cost Guard)",
    section: "COST GUARD",
    description: "Harte Budget-Schwellen für Kontextlänge, Historie und Tageskosten über alle Agenten (Guardian).",
    keywords: ["cost", "budget", "kosten", "limit", "tagesbudget", "token", "guardian"],
  },
  {
    tab: "credentials",
    elementId: "settings-tab-credentials",
    title: "Credentials & Scopes (Provider-Keys)",
    section: "CREDENTIALS",
    description: "Ausgehende Provider-Keys verwalten (nur Maske), OmniRoute-Scope setzen, eingehende Archon-Tokens rotieren/widerrufen.",
    keywords: ["credentials", "provider-keys", "omniroute", "scope", "zugangsdaten", "maske"],
  },
  {
    tab: "services",
    elementId: "settings-monitoring",
    title: "Lebenszeichen & Alertmanager",
    section: "CONTAINER & DIENSTE",
    description: "Lebenszeichen an einen Empfänger außerhalb (Dead-Man-Switch) und Stand des Alertmanagers.",
    keywords: ["lebenszeichen", "heartbeat", "dead-man-switch", "alertmanager", "alarm", "überwachung", "monitoring", "uptime kuma", "healthchecks", "server", "24/7"],
  },
  {
    tab: "services",
    elementId: "setting-workspace-dir",
    title: "Workspace Hauptverzeichnis",
    section: "CONTAINER & DIENSTE",
    description: "Aktives Arbeitsverzeichnis des Systems (Anzeige) und Hermes-Konfigurationspfad.",
    keywords: ["workspace", "verzeichnis", "pfad", "hermes", "config"],
  },
  {
    tab: "frameworks",
    elementId: "setting-framework-instruction",
    title: "Framework System-Instruktion bearbeiten",
    section: "METHODIKEN",
    description: "Boardroom-Denk-Frameworks (35 Methodiken) mit Namen, Kategorie und Instruktion verwalten.",
    keywords: ["framework", "methodik", "boardroom", "instruktion", "debattieren"],
  },
  {
    tab: "comm",
    elementId: "setting-smtp-host",
    title: "SMTP Server / Host",
    section: "KOMMUNIKATION",
    description: "E-Mail-Versand über eigenen SMTP-Server, automatischer Bericht- und Approval-Versand.",
    keywords: ["smtp", "mail", "email", "server", "host", "versand"],
  },
  {
    tab: "comm",
    elementId: "setting-telegram-token",
    title: "Telegram Bot Token",
    section: "KOMMUNIKATION",
    description: "Bot-Token und erlaubte Chat-IDs für den Telegram-2-Way-Stream (Hermes-Profil telegram_bot).",
    keywords: ["telegram", "bot-token", "botfather", "chat-id", "messenger"],
  },
  {
    tab: "comm",
    elementId: "setting-n8n-url",
    title: "n8n Webhook Base URL",
    section: "KOMMUNIKATION",
    description: "n8n Workflow Automation Mesh — Webhook-Trigger und Daten-Pipelines auf Port 5678.",
    keywords: ["n8n", "webhook", "workflow", "automation", "mesh"],
  },
  {
    tab: "corporate",
    elementId: "corp-company-select",
    title: "Firma auswählen & Stammdaten (Corporate)",
    section: "CORPORATE & VORLAGEN",
    description: "Firmen-Stammdaten, Design-Farben und das Formular-/Vorlagen-Studio für Rechnungen und Briefe.",
    keywords: ["corporate", "firma", "stammdaten", "vorlage", "template", "rechnung", "logo"],
  },
  {
    tab: "kernel",
    elementId: "settings-tab-kernel",
    title: "Hermes Core Konfiguration (YAML)",
    section: "HERMES CORE",
    description: "Zentrale Hermes-Einstellungen des aktiven Profils: Modell, Streaming, Tools, Browser, Display und mehr.",
    keywords: ["hermes", "core", "yaml", "konfiguration", "profil", "kernel"],
  },
];

export interface SearchMatch {
  entry: SearchEntry;
  score: number;
}

/** Scoring wie Classic performSearch: Titel 15, Keywords 12, Sektion 6, Beschreibung 4. */
export function searchSettings(query: string): SearchMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/).filter(Boolean);
  const matches: SearchMatch[] = [];
  for (const entry of SEARCH_INDEX) {
    let score = 0;
    const title = entry.title.toLowerCase();
    const desc = entry.description.toLowerCase();
    const section = entry.section.toLowerCase();
    const keywords = entry.keywords.map((k) => k.toLowerCase());
    for (const word of words) {
      if (title.includes(word)) score += 15;
      if (keywords.some((k) => k.includes(word))) score += 12;
      if (section.includes(word)) score += 6;
      if (desc.includes(word)) score += 4;
    }
    if (score > 0) matches.push({ entry, score });
  }
  matches.sort((a, b) => b.score - a.score);
  return matches;
}
