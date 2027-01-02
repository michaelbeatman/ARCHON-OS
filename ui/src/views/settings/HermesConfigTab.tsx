/* Kernel-Tab — Hermes Core Konfiguration (P1c, 12.12.2026).
 *
 * Native Portierung der generierten Capture-Tab; Vertrag aus
 * `static/js/system_settings.js` (loadHermesFormSettings/saveHermesFormSettings):
 * GET /api/hermes/settings[?path=] → {settings, available_configs, loaded_path|active_path, raw_yaml}
 * POST /api/hermes/settings ← {config_path, settings:{...flache Keys...}}
 * Felder sind datengetrieben (SECTIONS unten) und spiegeln die Classic-
 * Feld-IDs (hermes-cfg-*) sowie die Defaults aus dem Classic-Lader.
 * Der globale SOUL-Modus-Switch und der Archon-Context-Compactor (M99)
 * sind eigene Blöcke mit eigenen Endpunkten. Die Autonomie-Modul-Karten
 * (loadAutonomyModulesSettings/enrich) gehören zum memory/autonomy-Bereich
 * und bleiben vorerst Backlog (s. LEGACY_WIRING_BACKLOG.md).
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { RotateCcw, Save } from "lucide-react";
import { Button, Fold, Switch, Tabs } from "@/components/ui";
import { confirmAction } from "@/components/ui/confirm";
import { cn } from "@/lib/cn";
import { apiFetch } from "@/lib/api";
import { SUPPORTED_LOCALES, useI18n, type LocaleCode } from "@/lib/i18n";
import { Banner, Busy, CheckRow, ErrorBanner, Field, LoadingBlock, Panel } from "./SettingsKit";
import { toSettingsError, type SettingsError } from "./shared";
import { FIELD_CLASS } from "@/views/operations/NewTaskParts";

type FieldType = "text" | "number" | "float" | "select" | "checkbox";

interface FieldDef {
  key: string;
  id: string;
  labelKey: string;
  fallback: string;
  type: FieldType;
  def: string | number | boolean;
  options?: Array<{ value: string; labelKey?: string; fallback: string }>;
  step?: string;
  min?: number;
  max?: number;
  trim?: boolean;
  hintKey?: string;
  hintFallback?: string;
}

interface SectionDef {
  num: number;
  titleKey: string;
  titleFallback: string;
  badgeKey?: string;
  badgeFallback?: string;
  gridCls: string;
  fields: FieldDef[];
}

const num = (key: string, id: string, labelKey: string, fallback: string, def: number, extra?: Partial<FieldDef>): FieldDef => ({
  key, id, labelKey, fallback, type: "number", def, ...extra,
});
const txt = (key: string, id: string, labelKey: string, fallback: string, def: string, extra?: Partial<FieldDef>): FieldDef => ({
  key, id, labelKey, fallback, type: "text", def, ...extra,
});
const sel = (
  key: string,
  id: string,
  labelKey: string,
  fallback: string,
  def: string,
  options: FieldDef["options"],
): FieldDef => ({ key, id, labelKey, fallback, type: "select", def, options });
const chk = (
  key: string,
  id: string,
  labelKey: string,
  fallback: string,
  def: boolean,
  hintKey?: string,
  hintFallback?: string,
): FieldDef => ({ key, id, labelKey, fallback, type: "checkbox", def, hintKey, hintFallback });

const SECTIONS: SectionDef[] = [
  {
    num: 1,
    titleKey: "settings.kernel.1_standard_modell_provider_routing_model",
    titleFallback: "Standard-Modell & Provider-Routing (model)",
    gridCls: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3",
    fields: [
      txt("model_default", "hermes-cfg-model-default", "settings.kernel.standard_llm_modell", "Standard LLM-Modell", "z-ai/glm-5.3", { trim: true }),
      sel("model_provider", "hermes-cfg-model-provider", "settings.kernel.standard_provider", "Standard Provider", "openrouter", [
        { value: "openrouter", labelKey: "settings.kernel.openrouter_empfohlen", fallback: "OpenRouter (Empfohlen)" },
        { value: "omniroute", labelKey: "settings.kernel.omniroute_lokal_port_20128", fallback: "OmniRoute (Lokal Port 20128)" },
        { value: "google", labelKey: "settings.kernel.google_gemini_direct", fallback: "Google Gemini Direct" },
        { value: "groq", labelKey: "settings.kernel.groq_high_speed", fallback: "Groq High-Speed" },
        { value: "local", labelKey: "settings.kernel.lokale_engine", fallback: "Lokale Engine" },
      ]),
      txt("base_url", "hermes-cfg-base-url", "settings.kernel.custom_base_url_optional", "Custom Base URL (Optional)", "", { trim: true }),
    ],
  },
  {
    num: 2,
    titleKey: "settings.kernel.2_agenten_ausfuehrung_thinking_runden_limi",
    titleFallback: "Agenten-Ausführung, Thinking & Runden-Limits (agent)",
    badgeKey: "settings.kernel.sync_mit_archon_concurrency_circuit_breake",
    badgeFallback: "⇄ Sync mit Archon Concurrency & Circuit-Breaker",
    gridCls: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3",
    fields: [
      sel("reasoning_effort", "hermes-cfg-reasoning-effort", "settings.kernel.reasoning_effort", "Reasoning Effort", "medium", [
        { value: "none", labelKey: "settings.kernel.none_off_0_tokens", fallback: "None / Off (0 Tokens)" },
        { value: "off", labelKey: "settings.kernel.aus_kein_reasoning", fallback: "Aus (Kein Reasoning)" },
        { value: "minimal", labelKey: "settings.kernel.minimal_1k_tokens", fallback: "Minimal (~1k Tokens)" },
        { value: "low", labelKey: "settings.kernel.niedrig_2k_tokens", fallback: "Niedrig (~2k Tokens)" },
        { value: "medium", labelKey: "settings.kernel.mittel_4k_tokens", fallback: "Mittel (~4k Tokens)" },
        { value: "high", labelKey: "settings.kernel.hoch_8k_tokens", fallback: "Hoch (~8k Tokens)" },
        { value: "max", labelKey: "settings.kernel.maximum_16k_tokens", fallback: "Maximum (~16k Tokens)" },
      ]),
      num("max_context_tokens", "hermes-cfg-max-context-tokens", "settings.kernel.max_context_tokens", "Max Context Tokens", 32000, { min: 4000, max: 256000, step: "1000" }),
      num("max_history_messages", "hermes-cfg-max-history", "settings.kernel.max_history_messages", "Max History Messages", 20, { min: 5, max: 200 }),
      num("task_timeout_seconds", "hermes-cfg-task-timeout", "settings.kernel.task_timeout_sek", "Task Timeout (Sek.) ⇄", 60, { min: 10, max: 600, step: "5" }),
      num("max_turns", "hermes-cfg-max-turns", "settings.kernel.max_turns_zuege", "Max Turns (Züge) ⇄", 60, { min: 5, max: 200, step: "5" }),
      chk("verify_on_stop", "hermes-cfg-verify-on-stop", "settings.kernel.abschluss_verifikation_erzwingen_verify_on", "Abschluss-Verifikation erzwingen (verify_on_stop)", false, "settings.kernel.prueft_vor_beendigung_eines_tasks_automati", "Prüft vor Beendigung eines Tasks automatisch, ob alle Ziele erfüllt wurden"),
      chk("verbose", "hermes-cfg-verbose", "settings.kernel.ausfuehrliche_debug_ausgabe_verbose", "Ausführliche Debug-Ausgabe (verbose)", false, "settings.kernel.gibt_interne_tool_argumente_und_system_tra", "Gibt interne Tool-Argumente und System-Traces im Stream aus"),
    ],
  },
  {
    num: 3,
    titleKey: "settings.kernel.3_anzeige_streaming_benutzeroberflaeche_di",
    titleFallback: "Anzeige, Streaming & Benutzeroberfläche (display & streaming)",
    gridCls: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3",
    fields: [
      sel("language", "hermes-cfg-language", "settings.language", "Systemsprache", "de", [
        { value: "de", labelKey: "settings.kernel.deutsch_de", fallback: "🇩🇪 Deutsch (de)" },
        { value: "en", labelKey: "settings.kernel.english_en", fallback: "🇺🇸 English (en)" },
        { value: "es", labelKey: "settings.kernel.espa_ol_es", fallback: "🇪🇸 Español (es)" },
        { value: "fr", labelKey: "settings.kernel.fran_ais_fr", fallback: "🇫🇷 Français (fr)" },
        { value: "pt", labelKey: "settings.kernel.portugu_s_pt", fallback: "🇵🇹 Português (pt)" },
        { value: "ru", labelKey: "settings.kernel.ru", fallback: "🇷🇺 Русский (ru)" },
        { value: "ja", labelKey: "settings.kernel.ja", fallback: "🇯🇵 日本語 (ja)" },
        { value: "ko", labelKey: "settings.kernel.ko", fallback: "🇰🇷 한국어 (ko)" },
        { value: "zh", labelKey: "settings.kernel.zh", fallback: "🇨🇳 简体中文 (zh)" },
      ]),
      sel("busy_input_mode", "hermes-cfg-busy-input-mode", "settings.kernel.bei_laufendem_task_busy_input_mode", "Bei laufendem Task (busy_input_mode)", "interrupt", [
        { value: "interrupt", labelKey: "settings.kernel.interrupt_sofort_dazwischenfunken", fallback: "Interrupt (Sofort dazwischenfunken)" },
        { value: "queue", labelKey: "settings.kernel.queue_hinten_einreihen", fallback: "Queue (Hinten einreihen)" },
      ]),
      sel("tool_progress", "hermes-cfg-tool-progress", "settings.kernel.tool_fortschritt_tool_progress", "Tool-Fortschritt (tool_progress)", "all", [
        { value: "all", labelKey: "settings.kernel.alle_schritte_anzeigen_all", fallback: "Alle Schritte anzeigen (all)" },
        { value: "summary", labelKey: "settings.kernel.nur_zusammenfassung_summary", fallback: "Nur Zusammenfassung (summary)" },
        { value: "off", labelKey: "settings.kernel.ausgeblendet_off", fallback: "Ausgeblendet (off)" },
      ]),
      sel("background_process_notifications", "hermes-cfg-bg-notifications", "settings.kernel.hintergrund_meldungen", "Hintergrund-Meldungen", "all", [
        { value: "all", labelKey: "settings.kernel.alle_prozesse_all", fallback: "Alle Prozesse (all)" },
        { value: "errors", labelKey: "settings.kernel.nur_bei_fehlern_errors", fallback: "Nur bei Fehlern (errors)" },
        { value: "none", labelKey: "settings.kernel.stumm_none", fallback: "Stumm (none)" },
      ]),
      txt("timestamp_format", "hermes-cfg-timestamp-format", "settings.kernel.zeitstempel_format", "Zeitstempel-Format", "%H:%M:%S", { trim: true }),
      txt("skin", "hermes-cfg-skin", "settings.kernel.cli_skin", "CLI Skin", "coffee-shop", { trim: true }),
      txt("dashboard_theme", "hermes-cfg-dashboard-theme", "settings.kernel.hermes_dashboard_theme", "Hermes Dashboard Theme", "boring-light", { trim: true }),
      chk("reasoning_full", "hermes-cfg-reasoning-full", "settings.kernel.cot_reasoning_einblenden", "CoT-Reasoning einblenden", true),
      chk("show_cost", "hermes-cfg-show-cost", "settings.kernel.token_kosten_anzeige", "Token- & Kosten-Anzeige", true),
      chk("timestamps", "hermes-cfg-timestamps", "settings.kernel.zeitstempel_im_stream", "Zeitstempel im Stream", true),
      chk("bell_on_complete", "hermes-cfg-bell-complete", "settings.kernel.signalton_bei_abschluss", "Signalton bei Abschluss", true),
      chk("streaming_enabled", "hermes-cfg-streaming", "settings.kernel.echtzeit_token_streaming", "Echtzeit-Token-Streaming", true),
      chk("compact", "hermes-cfg-compact", "settings.kernel.kompakt_ansicht_compact", "Kompakt-Ansicht (compact)", true),
      chk("interim_assistant_messages", "hermes-cfg-interim-msg", "settings.kernel.zwischenmeldungen_interim", "Zwischenmeldungen (interim)", true),
      chk("long_running_notifications", "hermes-cfg-long-running-notif", "settings.kernel.langlaeufer_warnung", "Langläufer-Warnung", true),
      chk("cleanup_progress", "hermes-cfg-cleanup-progress", "settings.kernel.fortschritt_nach_lauf_ausblenden", "Fortschritt nach Lauf ausblenden", false),
    ],
  },
  {
    num: 4,
    titleKey: "settings.kernel.4_gateway_multiplexing_plattform_kanaele_g",
    titleFallback: "Gateway, Multiplexing & Plattform-Kanäle (gateway & platforms)",
    gridCls: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5",
    fields: [
      chk("multiplex_profiles", "hermes-cfg-multiplex-profiles", "settings.kernel.profil_multiplexing", "Profil-Multiplexing", true, "settings.kernel.mehrere_agenten_profile_parallel_routen", "Mehrere Agenten-Profile parallel routen"),
      chk("a2a_enabled", "hermes-cfg-a2a-enabled", "settings.kernel.agent_to_agent_a2a", "Agent-to-Agent (A2A)", true, "settings.kernel.direkte_delegation_zwischen_rollen", "Direkte Delegation zwischen Rollen"),
      chk("telegram_enabled", "hermes-cfg-telegram-enabled", "settings.kernel.telegram_plattform_aktiv", "Telegram-Plattform aktiv", true, "settings.kernel.mobiler_bot_kanal_in_hermes", "Mobiler Bot-Kanal in Hermes"),
      chk("webhook_enabled", "hermes-cfg-webhook-enabled", "settings.kernel.webhook_ingest_aktiv", "Webhook-Ingest aktiv", true, "settings.kernel.externe_trigger_ueber_http_webhook", "Externe Trigger über HTTP-Webhook"),
      chk("api_server_enabled", "hermes-cfg-api-server-enabled", "settings.kernel.dedizierter_api_server", "Dedizierter API-Server", false, "settings.kernel.openai_kompatibler_hermes_endpunkt", "OpenAI-kompatibler Hermes-Endpunkt"),
      chk("group_sessions_per_user", "hermes-cfg-group-sessions", "settings.kernel.sitzungen_pro_nutzer_buendeln", "Sitzungen pro Nutzer bündeln", true, "settings.kernel.group_sessions_per_user", "group_sessions_per_user"),
    ],
  },
  {
    num: 6,
    titleKey: "settings.kernel.6_terminal_backend_container_ressourcen_te",
    titleFallback: "Terminal-Backend & Container-Ressourcen (terminal)",
    badgeKey: "settings.kernel.sync_mit_archon_docker_sandbox",
    badgeFallback: "⇄ Sync mit Archon Docker-Sandbox",
    gridCls: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3",
    fields: [
      sel("terminal_backend", "hermes-cfg-term-backend", "settings.kernel.terminal_backend", "Terminal-Backend", "local", [
        { value: "local", labelKey: "settings.kernel.lokal_im_container_local", fallback: "Lokal im Container (local)" },
        { value: "docker", labelKey: "settings.kernel.isolierter_sub_container_docker", fallback: "Isolierter Sub-Container (docker)" },
        { value: "ssh", labelKey: "settings.kernel.remote_ssh_host_ssh", fallback: "Remote SSH-Host (ssh)" },
      ]),
      sel("terminal_home_mode", "hermes-cfg-term-homemode", "settings.kernel.home_modus_home_mode", "Home-Modus (home_mode)", "auto", [
        { value: "auto", labelKey: "settings.kernel.automatisch_auto", fallback: "Automatisch (auto)" },
        { value: "isolated", labelKey: "settings.kernel.isoliertes_home_isolated", fallback: "Isoliertes Home (isolated)" },
      ]),
      txt("terminal_cwd", "hermes-cfg-term-cwd", "settings.kernel.arbeitsverzeichnis_cwd", "Arbeitsverzeichnis (cwd)", ".", { trim: true }),
      num("terminal_timeout", "hermes-cfg-term-timeout", "settings.kernel.befehls_timeout_sek", "Befehls-Timeout (Sek.) ⇄", 180, { min: 10, max: 1800 }),
      { ...num("terminal_container_cpu", "hermes-cfg-term-cpu", "settings.kernel.container_cpu_kerne", "Container CPU-Kerne ⇄", 1, { min: 0.5, max: 16, step: "0.5" }), type: "float" },
      num("terminal_container_memory", "hermes-cfg-term-ram", "settings.kernel.container_ram_mb", "Container RAM (MB)", 5120, { min: 256, max: 65536, step: "256" }),
      num("terminal_container_disk", "hermes-cfg-term-disk", "settings.kernel.container_disk_mb", "Container Disk (MB)", 51200, { min: 1024, max: 512000, step: "1024" }),
      num("terminal_lifetime_seconds", "hermes-cfg-term-lifetime", "settings.kernel.container_lebensdauer_sek", "Container-Lebensdauer (Sek.)", 300, { min: 30, max: 86400 }),
      chk("terminal_container_persistent", "hermes-cfg-term-persistent", "settings.kernel.persistenter_container_zustand_container_p", "Persistenter Container-Zustand (container_persistent)", true),
      chk("terminal_docker_mount_cwd", "hermes-cfg-term-mount-cwd", "settings.kernel.cwd_in_docker_workspace_mounten", "CWD in Docker-Workspace mounten", false),
    ],
  },
  {
    num: 7,
    titleKey: "settings.kernel.7_native_tool_loop_guardrails_tool_loop_gu",
    titleFallback: "Native Tool-Loop-Guardrails (tool_loop_guardrails)",
    badgeKey: "settings.kernel.sync_mit_archon_loop_killer",
    badgeFallback: "⇄ Sync mit Archon Loop-Killer",
    gridCls: "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5",
    fields: [
      chk("loop_warnings_enabled", "hermes-cfg-loop-warn-enabled", "settings.kernel.schleifen_warnungen_an_agent_injizieren_wa", "Schleifen-Warnungen an Agent injizieren (warnings_enabled) ⇄", true),
      chk("loop_hard_stop_enabled", "hermes-cfg-loop-stop-enabled", "settings.kernel.harter_zwangsabbruch_bei_endlosschleife_ha", "Harter Zwangsabbruch bei Endlosschleife (hard_stop_enabled)", false),
      num("warn_exact_failure", "hermes-cfg-warn-exact", "settings.kernel.warn_exakter_fehler", "Warn: Exakter Fehler", 2, { min: 1, max: 20 }),
      num("warn_same_tool_failure", "hermes-cfg-warn-same", "settings.kernel.warn_gleiches_tool", "Warn: Gleiches Tool", 3, { min: 1, max: 20 }),
      num("warn_idempotent_no_progress", "hermes-cfg-warn-noprog", "settings.kernel.warn_kein_fortschritt", "Warn: Kein Fortschritt", 2, { min: 1, max: 20 }),
      num("stop_exact_failure", "hermes-cfg-stop-exact", "settings.kernel.stop_exakter_fehler", "Stop: Exakter Fehler ⇄", 5, { min: 2, max: 30 }),
      num("stop_same_tool_failure", "hermes-cfg-stop-same", "settings.kernel.stop_gleiches_tool", "Stop: Gleiches Tool", 8, { min: 2, max: 30 }),
      num("stop_idempotent_no_progress", "hermes-cfg-stop-noprog", "settings.kernel.stop_kein_fortschritt", "Stop: Kein Fortschritt", 5, { min: 2, max: 30 }),
    ],
  },
  {
    num: 8,
    titleKey: "settings.kernel.8_kontext_kompression_prompt_caching_compr",
    titleFallback: "Kontext-Kompression & Prompt-Caching (compression & prompt_caching)",
    badgeKey: "settings.kernel.sync_mit_archon_context_compactor",
    badgeFallback: "⇄ Sync mit Archon Context-Compactor",
    gridCls: "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3",
    fields: [
      chk("compression_enabled", "hermes-cfg-comp-enabled", "settings.kernel.automatische_kontext_kompression_aktiv", "Automatische Kontext-Kompression aktiv ⇄", true),
      chk("compression_codex_autoraise", "hermes-cfg-comp-autoraise", "settings.kernel.kontextfenster_fuer_gpt_5_4_codex_automati", "Kontextfenster für GPT-5.4/Codex automatisch anheben", true),
      { ...num("compression_threshold", "hermes-cfg-comp-threshold", "settings.kernel.ausloese_quote_0_1_0_9", "Auslöse-Quote (0.1–0.9)", 0.5, { min: 0.1, max: 0.95, step: "0.05" }), type: "float" },
      { ...num("compression_target_ratio", "hermes-cfg-comp-ratio", "settings.kernel.ziel_quote_target_ratio", "Ziel-Quote (target_ratio)", 0.2, { min: 0.05, max: 0.8, step: "0.05" }), type: "float" },
      num("compression_protect_last_n", "hermes-cfg-comp-last-n", "settings.kernel.schuetze_letzte_n_turns", "Schütze letzte N Turns ⇄", 20, { min: 1, max: 100 }),
      num("compression_protect_first_n", "hermes-cfg-comp-first-n", "settings.kernel.schuetze_erste_n_turns", "Schütze erste N Turns", 3, { min: 1, max: 20 }),
      sel("prompt_cache_ttl", "hermes-cfg-prompt-cache-ttl", "settings.kernel.provider_prompt_cache_ttl", "Provider Prompt-Cache TTL", "5m", [
        { value: "5m", labelKey: "settings.kernel.5_minuten_5m_standard", fallback: "5 Minuten (5m – Standard)" },
        { value: "1h", labelKey: "settings.kernel.1_stunde_1h_extended", fallback: "1 Stunde (1h – Extended)" },
        { value: "off", labelKey: "settings.kernel.deaktiviert_off", fallback: "Deaktiviert (off)" },
      ]),
    ],
  },
  {
    num: 9,
    titleKey: "settings.kernel.9_hermes_gedaechtnis_session_reset_skill_s",
    titleFallback: "Hermes Gedächtnis, Session-Reset & Skill-Synthese (memory, session_reset, skills)",
    gridCls: "grid grid-cols-2 sm:grid-cols-4 gap-3",
    fields: [
      chk("memory_enabled", "hermes-cfg-mem-enabled", "settings.kernel.hermes_langzeitgedaechtnis_memory_md_aktiv", "Hermes Langzeitgedächtnis (MEMORY.md) aktiv", true),
      chk("user_profile_enabled", "hermes-cfg-user-prof-enabled", "settings.kernel.nutzerprofil_gedaechtnis_user_md_aktiv", "Nutzerprofil-Gedächtnis (USER.md) aktiv", true),
      num("memory_char_limit", "hermes-cfg-mem-char-limit", "settings.kernel.memory_limit_zeichen", "Memory-Limit (Zeichen)", 2200, { min: 500, max: 20000, step: "100" }),
      num("user_char_limit", "hermes-cfg-user-char-limit", "settings.kernel.user_limit_zeichen", "User-Limit (Zeichen)", 1375, { min: 500, max: 20000, step: "100" }),
      num("memory_flush_min_turns", "hermes-cfg-mem-flush-turns", "settings.kernel.flush_ab_n_turns", "Flush ab N Turns", 6, { min: 1, max: 50 }),
      num("memory_nudge_interval", "hermes-cfg-mem-nudge", "settings.kernel.memory_nudge_turns", "Memory-Nudge (Turns)", 10, { min: 1, max: 100 }),
      sel("session_reset_mode", "hermes-cfg-sreset-mode", "settings.kernel.session_reset_modus", "Session-Reset Modus", "both", [
        { value: "both", labelKey: "settings.kernel.taeglich_inaktivitaet_both", fallback: "Täglich & Inaktivität (both)" },
        { value: "daily", labelKey: "settings.kernel.nur_zur_festen_uhrzeit_daily", fallback: "Nur zur festen Uhrzeit (daily)" },
        { value: "idle", labelKey: "settings.kernel.nur_nach_inaktivitaet_idle", fallback: "Nur nach Inaktivität (idle)" },
        { value: "off", labelKey: "settings.kernel.kein_auto_reset_off", fallback: "Kein Auto-Reset (off)" },
      ]),
      num("session_reset_at_hour", "hermes-cfg-sreset-hour", "settings.kernel.reset_stunde_0_23_uhr", "Reset-Stunde (0–23 Uhr)", 4, { min: 0, max: 23 }),
      num("session_reset_idle_minutes", "hermes-cfg-sreset-idle", "settings.kernel.idle_reset_minuten", "Idle-Reset (Minuten)", 1440, { min: 15, max: 10080, step: "15" }),
      num("skills_creation_nudge_interval", "hermes-cfg-skill-nudge", "settings.kernel.skill_erstellungs_nudge", "Skill-Erstellungs-Nudge", 15, { min: 3, max: 100 }),
    ],
  },
  {
    num: 10,
    titleKey: "settings.kernel.10_subagenten_delegation_mixture_of_agents",
    titleFallback: "Subagenten-Delegation & Mixture-of-Agents (delegation & moa)",
    badgeKey: "settings.kernel.sync_mit_archon_concurrency_konsens_gate",
    badgeFallback: "⇄ Sync mit Archon Concurrency & Konsens-Gate",
    gridCls: "grid grid-cols-1 sm:grid-cols-3 gap-3",
    fields: [
      num("delegation_max_concurrent_children", "hermes-cfg-deleg-children", "settings.kernel.max_parallele_subagenten", "Max. parallele Subagenten ⇄", 5, { min: 1, max: 16 }),
      num("delegation_max_iterations", "hermes-cfg-deleg-iterations", "settings.kernel.max_iterationen_pro_subagent", "Max. Iterationen pro Subagent", 50, { min: 5, max: 200 }),
      chk("moa_enabled", "hermes-cfg-moa-enabled", "settings.kernel.mixture_of_agents_moa_aktiv", "Mixture-of-Agents (MoA) aktiv ⇄", true),
      sel("moa_fanout", "hermes-cfg-moa-fanout", "settings.kernel.moa_fanout_modus", "MoA Fanout-Modus", "user_turn", [
        { value: "user_turn", labelKey: "settings.kernel.nur_bei_nutzerfrage_user_turn", fallback: "Nur bei Nutzerfrage (user_turn)" },
        { value: "always", labelKey: "settings.kernel.bei_jedem_schritt_always", fallback: "Bei jedem Schritt (always)" },
      ]),
      num("moa_max_tokens", "hermes-cfg-moa-tokens", "settings.kernel.moa_max_tokens", "MoA Max. Tokens", 4096, { min: 512, max: 32768, step: "512" }),
      sel("moa_degraded_policy", "hermes-cfg-moa-degraded", "settings.kernel.bei_teil_ausfall_degraded", "Bei Teil-Ausfall (degraded)", "loud", [
        { value: "loud", labelKey: "settings.kernel.warnung_anzeigen_loud", fallback: "Warnung anzeigen (loud)" },
        { value: "silent", labelKey: "settings.kernel.stumm_fortfahren_silent", fallback: "Stumm fortfahren (silent)" },
      ]),
      txt("moa_aggregator_provider", "hermes-cfg-moa-agg-prov", "settings.kernel.aggregator_provider", "Aggregator-Provider", "custom:omniroute:20128", { trim: true }),
      txt("moa_aggregator_model", "hermes-cfg-moa-agg-model", "settings.kernel.aggregator_modell", "Aggregator-Modell", "auto/best-free", { trim: true }),
    ],
  },
  {
    num: 11,
    titleKey: "settings.kernel.11_hilfsmodelle_fuer_bildanalyse_web_extra",
    titleFallback: "Hilfsmodelle für Bildanalyse & Web-Extraktion (auxiliary)",
    gridCls: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3",
    fields: [
      txt("aux_vision_provider", "hermes-cfg-aux-vis-prov", "settings.kernel.vision_provider", "Vision-Provider", "custom:Omniroute:20128", { trim: true }),
      txt("aux_vision_model", "hermes-cfg-aux-vis-model", "settings.kernel.vision_modell_leer_auto", "Vision-Modell (leer = Auto)", "", { trim: true }),
      txt("aux_web_provider", "hermes-cfg-aux-web-prov", "settings.kernel.web_extract_provider", "Web-Extract Provider", "auto", { trim: true }),
      txt("aux_web_model", "hermes-cfg-aux-web-model", "settings.kernel.web_extract_modell_leer_auto", "Web-Extract Modell (leer = Auto)", "", { trim: true }),
    ],
  },
  {
    num: 12,
    titleKey: "settings.kernel.12_browser_engine_dynamische_tool_suche_br",
    titleFallback: "Browser-Engine & Dynamische Tool-Suche (browser & tools.tool_search)",
    gridCls: "grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3",
    fields: [
      num("browser_inactivity_timeout", "hermes-cfg-brow-timeout", "settings.kernel.browser_idle_limit_s", "Browser Idle-Limit (s)", 120, { min: 15, max: 1800 }),
      sel("browser_cloud_provider", "hermes-cfg-brow-provider", "settings.kernel.browser_provider", "Browser-Provider", "local", [
        { value: "local", labelKey: "settings.kernel.lokal_chromium", fallback: "Lokal (Chromium)" },
        { value: "browserbase", labelKey: "settings.kernel.browserbase_cloud", fallback: "Browserbase (Cloud)" },
      ]),
      sel("tool_search_enabled", "hermes-cfg-tsearch-enabled", "settings.kernel.tool_search_modus", "Tool-Search Modus", "on", [
        { value: "on", labelKey: "settings.kernel.aktiv_on", fallback: "Aktiv (on)" },
        { value: "off", labelKey: "settings.kernel.aus_alle_tools_laden_off", fallback: "Aus – Alle Tools laden (off)" },
      ]),
      num("tool_search_limit", "hermes-cfg-tsearch-limit", "settings.kernel.tool_search_limit", "Tool-Search Limit", 5, { min: 1, max: 30 }),
      num("tool_search_threshold_pct", "hermes-cfg-tsearch-pct", "settings.kernel.schwelle", "Schwelle (%)", 0, { min: 0, max: 100 }),
      sel("tool_search_listing", "hermes-cfg-tsearch-listing", "settings.kernel.tool_listing", "Tool-Listing", "off", [
        { value: "off", labelKey: "settings.kernel.kompakt_off", fallback: "Kompakt (off)" },
        { value: "on", labelKey: "settings.kernel.vollstaendig_listen_on", fallback: "Vollständig listen (on)" },
      ]),
      chk("browser_use_gateway", "hermes-cfg-brow-gateway", "settings.kernel.browser_traffic_ueber_hermes_gateway_tunne", "Browser-Traffic über Hermes-Gateway tunneln (use_gateway)", false),
    ],
  },
  {
    num: 13,
    titleKey: "settings.kernel.13_spracherkennung_stt_sprachausgabe_voice",
    titleFallback: "Spracherkennung (STT) & Sprachausgabe (Voice / TTS)",
    gridCls: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3",
    fields: [
      chk("stt_enabled", "hermes-cfg-stt-enabled", "settings.kernel.speech_to_text_stt_aktiviert", "Speech-to-Text (STT) aktiviert", true),
      chk("voice_auto_tts", "hermes-cfg-voice-tts", "settings.kernel.antworten_automatisch_vorlesen_voice_auto", "Antworten automatisch vorlesen (voice.auto_tts)", false),
      sel("stt_provider", "hermes-cfg-stt-provider", "settings.kernel.stt_provider", "STT Provider", "groq", [
        { value: "groq", labelKey: "settings.kernel.groq_whisper_schnell", fallback: "Groq Whisper (Schnell)" },
        { value: "openai", labelKey: "settings.kernel.openai_whisper", fallback: "OpenAI Whisper" },
        { value: "local", labelKey: "settings.kernel.lokales_whisper", fallback: "Lokales Whisper" },
        { value: "none", labelKey: "settings.kernel.deaktiviert", fallback: "Deaktiviert" },
      ]),
      txt("stt_language", "hermes-cfg-stt-language", "settings.kernel.audio_sprache", "Audio-Sprache", "de", { trim: true }),
      txt("stt_groq_model", "hermes-cfg-stt-groq-model", "settings.kernel.groq_modell", "Groq Modell", "whisper-large-v3", { trim: true }),
      txt("stt_openai_model", "hermes-cfg-stt-openai-model", "settings.kernel.openai_modell", "OpenAI Modell", "whisper-1", { trim: true }),
      txt("stt_local_model", "hermes-cfg-stt-local-model", "settings.kernel.lokales_modell", "Lokales Modell", "base", { trim: true }),
    ],
  },
  {
    num: 14,
    titleKey: "settings.kernel.14_update_sicherheit_konfigurations_backup",
    titleFallback: "Update-Sicherheit & Konfigurations-Backups (updates)",
    gridCls: "grid grid-cols-1 sm:grid-cols-3 gap-3",
    fields: [
      chk("updates_pre_backup", "hermes-cfg-upd-backup", "settings.kernel.backup_vor_jedem_update_pre_update_backup", "Backup vor jedem Update (pre_update_backup)", false),
      num("updates_backup_keep", "hermes-cfg-upd-keep", "settings.kernel.anzahl_aufbewahrter_backups", "Anzahl aufbewahrter Backups", 5, { min: 1, max: 30 }),
      sel("updates_local_changes", "hermes-cfg-upd-changes", "settings.kernel.lokale_git_aenderungen_bei_update", "Lokale Git-Änderungen bei Update", "stash", [
        { value: "stash", labelKey: "settings.kernel.zwischenspeichern_stash", fallback: "Zwischenspeichern (stash)" },
        { value: "commit", labelKey: "settings.kernel.automatisch_committen_commit", fallback: "Automatisch committen (commit)" },
        { value: "abort", labelKey: "settings.kernel.update_abbrechen_abort", fallback: "Update abbrechen (abort)" },
      ]),
    ],
  },
];

const QUICK_MODELS: Array<{ model: string; provider: string; labelKey: string; fallback: string }> = [
  { model: "z-ai/glm-5.3", provider: "openrouter", labelKey: "settings.kernel.glm_5_3", fallback: "GLM-5.3" },
  { model: "google/gemini-2.5-flash", provider: "openrouter", labelKey: "settings.kernel.gemini_2_5_flash", fallback: "Gemini 2.5 Flash" },
  { model: "anthropic/claude-3.5-sonnet", provider: "openrouter", labelKey: "settings.kernel.claude_3_5_sonnet", fallback: "Claude 3.5 Sonnet" },
  { model: "meta-llama/llama-3.3-70b-instruct", provider: "openrouter", labelKey: "settings.kernel.llama_3_3_70b", fallback: "Llama 3.3 70B" },
  { model: "auto/best-coding", provider: "omniroute", labelKey: "settings.kernel.omniroute_best_coding", fallback: "OmniRoute Best-Coding" },
];

const ALLOWLIST_OPTIONS = [
  { key: "heredoc", id: "hermes-allow-heredoc", label: "script execution via heredoc", name: "Skripte direkt ausführen" },
  { key: "execute_code", id: "hermes-allow-execute-code", label: "execute_code", name: "Programmcode ausführen" },
  { key: "bash", id: "hermes-allow-bash", label: "terminal_bash", name: "Befehle im Terminal" },
] as const;

type Values = Record<string, string | boolean>;

const THINKING = [
  { id: "low", label: "Kurz" },
  { id: "medium", label: "Normal" },
  { id: "high", label: "Gründlich" },
] as const;

/** Die Werte, die man wirklich anfasst, in einfachen Worten. */
function MainRows({ values, setField, disabled }: { values: Values; setField: (key: string, value: string | boolean) => void; disabled: boolean }) {
  const row = (title: string, hint: string, control: ReactNode) => (
    <div className="flex flex-wrap items-center gap-3 border-b border-[var(--ds-border)] py-3">
      <span className="min-w-[220px] flex-1">
        <span className="block text-[13px] font-semibold">{title}</span>
        <span className="block text-xs text-[var(--ds-text-muted)]">{hint}</span>
      </span>
      {control}
    </div>
  );
  const select = (key: string, label: string, options: ReadonlyArray<[string, string]>) => (
    <select aria-label={label} value={String(values[key] ?? "")} disabled={disabled} onChange={(e) => setField(key, e.target.value)} className={cn(FIELD_CLASS, "w-[240px]!")}>
      {options.map(([value, text]) => (
        <option key={value} value={value}>
          {text}
        </option>
      ))}
    </select>
  );
  return (
    <div>
      {row(
        "Wie gründlich nachdenken",
        "Mehr Nachdenken kostet mehr Tokens. Weitere Stufen unter „Technische Werte“.",
        <Tabs
          items={[...THINKING]}
          value={String(values.reasoning_effort ?? "medium") as (typeof THINKING)[number]["id"]}
          onChange={(v) => setField("reasoning_effort", v)}
          aria-label="Wie gründlich nachdenken"
        />,
      )}
      {row(
        "Vor dem Abschluss prüfen",
        "Der Agent kontrolliert sein Ergebnis noch einmal",
        <Switch
          checked={Boolean(values.verify_on_stop)}
          onCheckedChange={(v) => setField("verify_on_stop", v)}
          disabled={disabled}
          aria-label="Vor dem Abschluss prüfen"
          className="[&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]"
        />,
      )}
      {row(
        "Wenn du während der Arbeit schreibst",
        "Was mit deiner neuen Nachricht passiert",
        select("busy_input_mode", "Wenn du während der Arbeit schreibst", [
          ["queue", "Danach bearbeiten"],
          ["interrupt", "Sofort dazwischen"],
        ]),
      )}
      {row(
        "Zwischenschritte zeigen",
        "Welche Werkzeuge der Agent gerade nutzt",
        select("tool_progress", "Zwischenschritte zeigen", [
          ["all", "Alle"],
          ["summary", "Kurz"],
          ["off", "Ausgeblendet"],
        ]),
      )}
    </div>
  );
}

function configLabel(t: (k: string, f: string) => string, cfg: string): string {
  if (cfg.includes("config.yaml") && !cfg.includes("profiles")) {
    return t("ui.system_settings.routing_default", "Standard (Basis-Konfiguration)");
  }
  if (cfg.includes("profiles/")) {
    return `Profil: ${(cfg.split("profiles/")[1] ?? "").replace("/config.yaml", "")}`;
  }
  return cfg.split("/").pop() || cfg;
}

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--ds-accent)]";
const selectCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--ds-accent)]";

/** Die Übersetzungen tragen die Abschnittsnummer teils selbst; sie steht sonst doppelt. */
const withoutNumber = (title: string) => title.replace(/^\d+\.\s*/, "");

export function HermesConfigTab() {
  const { t, setLang } = useI18n();
  const [values, setValues] = useState<Values>({});
  const [allowlist, setAllowlist] = useState<Record<string, boolean>>({});
  const [configs, setConfigs] = useState<string[]>([]);
  const [baseline, setBaseline] = useState<{ values: Values; allow: Record<string, boolean> }>({ values: {}, allow: {} });
  const [activePath, setActivePath] = useState("");
  const [rawYaml, setRawYaml] = useState("");
  const [badge, setBadge] = useState<"loading" | "ok" | "saving" | "error">("loading");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<SettingsError | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [soulMode, setSoulMode] = useState<string | null>(null);
  const [soulBusy, setSoulBusy] = useState<string | null>(null);
  const [soulMsg, setSoulMsg] = useState<string | null>(null);
  const [cc, setCc] = useState({ enabled: true, trigger: "6000", pct: "85", keep: "4" });
  const [ccStatus, setCcStatus] = useState<string | null>(null);
  const [ccSaving, setCcSaving] = useState(false);
  const [bgExists, setBgExists] = useState(false);
  const [bgMeta, setBgMeta] = useState<string | null>(null);
  const [bgKey, setBgKey] = useState<string | null>(null);
  const [bgBusy, setBgBusy] = useState(false);
  const [bgError, setBgError] = useState<string | null>(null);

  const loadCompactor = useCallback(async () => {
    try {
      const data = await apiFetch<{ settings?: { context_compactor?: Record<string, unknown> } }>("/api/settings/autonomy-modules");
      const c = data?.settings?.context_compactor || {};
      setCc({
        enabled: c.enabled !== false,
        trigger: String(c.trigger_token_threshold ?? 6000),
        pct: String(c.auto_compact_pct ?? 85),
        keep: String(c.keep_recent_turns ?? 4),
      });
    } catch {
      // Defaults bleiben stehen (Classic-Verhalten: stiller Fallback)
    }
  }, []);

  const load = useCallback(
    async (requestedPath?: string) => {
      setIsLoading(true);
      setError(null);
      setBadge("loading");
      try {
        const qs = requestedPath ? `?path=${encodeURIComponent(requestedPath)}` : "";
        const data = await apiFetch<{
          settings?: Record<string, unknown>;
          available_configs?: string[];
          loaded_path?: string;
          active_path?: string;
          raw_yaml?: string;
        }>(`/api/hermes/settings${qs}`);
        if (Array.isArray(data.available_configs) && data.available_configs.length) {
          setConfigs(data.available_configs);
        }
        const active = data.loaded_path || data.active_path || "";
        if (active) setActivePath(active);
        setRawYaml(data.raw_yaml || "");
        const s = data.settings || {};
        const next: Values = {};
        for (const sec of SECTIONS) {
          for (const f of sec.fields) {
            const v = s[f.key];
            next[f.key] = f.type === "checkbox" ? (v !== undefined && v !== null ? Boolean(v) : Boolean(f.def)) : v !== undefined && v !== null ? String(v) : String(f.def);
          }
        }
        next.code_max_tool_calls = s.code_max_tool_calls !== undefined && s.code_max_tool_calls !== null ? String(s.code_max_tool_calls) : "50";
        next.code_timeout = s.code_timeout !== undefined && s.code_timeout !== null ? String(s.code_timeout) : "300";
        setValues(next);
        const allow = Array.isArray(s.command_allowlist) ? (s.command_allowlist as string[]) : [];
        const flags = {
          heredoc: allow.includes("script execution via heredoc"),
          execute_code: allow.includes("execute_code"),
          bash: allow.includes("terminal_bash"),
        };
        setAllowlist(flags);
        setBaseline({ values: next, allow: flags });
        setBadge("ok");
        void loadCompactor();
      } catch (err) {
        setBadge("error");
        setError(toSettingsError(err, t("settings.kernel.load_failed", "Hermes-Konfiguration konnte nicht geladen werden.")));
      } finally {
        setIsLoading(false);
      }
    },
    [loadCompactor, t],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Profil-Intent aus dem Comm-Tab („In Hermes Core bearbeiten", Paket 6b):
  // Event + sessionStorage-Fallback (Mount-Reihenfolge), Auswahl auf die
  // Config, deren Pfad die Profil-ID enthält.
  const pendingIntentRef = useRef<string | null>(null);
  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem("archon:hermes-profile-intent");
      if (stored) {
        pendingIntentRef.current = stored;
        window.sessionStorage.removeItem("archon:hermes-profile-intent");
      }
    } catch {
      /* ignore */
    }
    const onIntent = (ev: Event) => {
      const pid = (ev as CustomEvent<{ profileId?: string }>).detail?.profileId || "";
      if (pid) pendingIntentRef.current = pid;
    };
    window.addEventListener("archon:hermes-profile-intent", onIntent as EventListener);
    return () => window.removeEventListener("archon:hermes-profile-intent", onIntent as EventListener);
  }, []);

  useEffect(() => {
    const wanted = pendingIntentRef.current;
    if (!wanted || configs.length === 0) return;
    const hit = configs.find((cfg) => cfg.includes(wanted));
    pendingIntentRef.current = null;
    if (hit && hit !== activePath) {
      setActivePath(hit);
      void load(hit);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configs]);

  const loadBgStatus = useCallback(async () => {
    try {
      const data = await apiFetch<{ vault?: { vault_initialized?: boolean; vault_file?: string; last_created_at?: string; vault_sha256?: string; vault_size_bytes?: number } }>(
        "/api/operations/security/break-glass/status",
      );
      const v = data?.vault;
      setBgExists(Boolean(v?.vault_initialized));
      if (v) {
        const parts: string[] = [];
        if (v.vault_file) parts.push(`Datei: ${v.vault_file}`);
        if (v.last_created_at) parts.push(`Erstellt: ${new Date(v.last_created_at).toLocaleString()}`);
        if (v.vault_size_bytes) parts.push(`${(v.vault_size_bytes / 1024).toFixed(1)} KB`);
        setBgMeta(parts.join(" · ") || null);
        if (v.vault_sha256) setBgMeta((prev) => `${prev ?? ""} · SHA-256: ${String(v.vault_sha256).slice(0, 16)}…`);
      }
    } catch {
      setBgExists(false);
    }
  }, []);

  useEffect(() => {
    void loadBgStatus();
  }, [loadBgStatus]);

  const setField = (key: string, value: string | boolean) => setValues((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    setIsSaving(true);
    setError(null);
    setBadge("saving");
    const settings: Record<string, unknown> = {};
    for (const sec of SECTIONS) {
      for (const f of sec.fields) {
        const raw = values[f.key];
        if (f.type === "checkbox") settings[f.key] = Boolean(raw);
        else if (f.type === "number") settings[f.key] = parseInt(String(raw ?? ""), 10) || Number(f.def);
        else if (f.type === "float") settings[f.key] = parseFloat(String(raw ?? "")) || Number(f.def);
        else settings[f.key] = f.trim ? String(raw ?? "").trim() : String(raw ?? f.def);
      }
    }
    settings.command_allowlist = ALLOWLIST_OPTIONS.filter((o) => allowlist[o.key]).map((o) => o.label);
    settings.code_max_tool_calls = parseInt(String(values.code_max_tool_calls ?? "50"), 10) || 50;
    settings.code_timeout = parseInt(String(values.code_timeout ?? "300"), 10) || 300;
    settings.code_max_tool_calls = settings.code_max_tool_calls ?? 50;
    try {
      const data = await apiFetch<{ status?: string; message?: string; detail?: string }>("/api/hermes/settings", {
        method: "POST",
        body: { config_path: activePath, settings },
      });
      if (data?.status === "success") {
        setBadge("ok");
        setStatusMsg(`${t("settings.kernel.last_saved", "Zuletzt gespeichert: ")}${new Date().toLocaleTimeString()}`);
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
        void load(activePath || undefined);
      } else {
        setBadge("error");
        setStatusMsg(data?.detail || t("settings.kernel.save_failed", "Speichern fehlgeschlagen."));
      }
    } catch (err) {
      setBadge("error");
      setStatusMsg(`${t("settings.kernel.error", "Fehler")}: ${(err as Error).message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const switchSoul = async (mode: string) => {
    setSoulBusy(mode);
    setSoulMsg(null);
    const attempt = async (refreshPin: boolean): Promise<void> => {
      const r = await fetch("/api/v1/hermes/soul-mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          agent_id: null,
          refresh_soul_pin: refreshPin,
          guardrail_review_note: refreshPin ? "Owner-Bestätigung im Agentenkader (SOUL-Pill) nach Guardrail-Review" : "",
        }),
      });
      const d = (await r.json().catch(() => ({}))) as { detail?: { code?: string; detail?: string }; updated_profiles?: number };
      if (r.ok) {
        setSoulMode(mode);
        setSoulMsg(`Alle Agenten auf SOUL-Modus '${mode}' umgeschaltet${d.updated_profiles ? ` (${d.updated_profiles} Agenten)` : ""}`);
        window.dispatchEvent(new CustomEvent("archon:profiles-changed"));
        return;
      }
      const detail = d?.detail;
      if (r.status === 403 && detail?.code === "SOUL_PIN_REFRESH_REQUIRED" && !refreshPin) {
        const ok = await confirmAction({
          title: t("settings.kernel.soul_pin_title", "SOUL-Tier global umschalten?"),
          description: `SOUL-Tier-Wechsel global für ALLE Agenten auf '${mode}' ändert den SOUL-Hash und erfordert eine PIN-Aktualisierung nach Guardrail-Review.\n\nWirklich mit PIN-Refresh umschalten?`,
          confirmLabel: t("settings.kernel.soul_pin_action", "Mit PIN-Refresh umschalten"),
          tone: "danger",
        });
        if (!ok) {
          setSoulMsg(t("settings.kernel.soul_aborted", "SOUL-Modus nicht geändert (PIN-Refresh abgelehnt)."));
          return;
        }
        await attempt(true);
        return;
      }
      setSoulMsg(`${t("settings.kernel.soul_not_saved", "SOUL-Modus nicht gespeichert")}: ${detail?.detail || `HTTP ${r.status}`}`);
    };
    try {
      await attempt(false);
    } catch (e) {
      setSoulMsg(`${t("settings.kernel.soul_not_saved", "SOUL-Modus nicht gespeichert")}: ${(e as Error).message}`);
    } finally {
      setSoulBusy(null);
    }
  };

  const saveCompactor = async () => {
    setCcSaving(true);
    setCcStatus(t("settings.kernel.saving", "Speichere..."));
    try {
      const res = await fetch("/api/settings/autonomy-modules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context_compactor: {
            enabled: cc.enabled,
            trigger_token_threshold: parseInt(cc.trigger, 10) || 6000,
            auto_compact_pct: parseFloat(cc.pct) || 85,
            keep_recent_turns: parseInt(cc.keep, 10) || 4,
          },
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { detail?: string };
      if (!res.ok) {
        setCcStatus(`${t("settings.kernel.error", "Fehler")}: ${data.detail || `HTTP ${res.status}`}`);
        return;
      }
      setCcStatus(`${t("settings.kernel.saved_prefix", "Gespeichert")} ${new Date().toLocaleTimeString()}`);
    } catch {
      setCcStatus(t("settings.kernel.network_error", "Netzwerkfehler"));
    } finally {
      setCcSaving(false);
    }
  };

  const createBreakGlass = async () => {
    const ok = await confirmAction({
      title: t("settings.kernel.bg_title", "Neuen Vault + Notfallschlüssel erzeugen?"),
      description: t("settings.kernel.bg_confirm", "Neuen verschlüsselten Vault + Notfallschlüssel generieren? Ein eventuell vorhandener alter Schlüssel wird ungültig."),
      confirmLabel: t("settings.kernel.bg_action", "Vault erzeugen"),
      tone: "danger",
    });
    if (!ok) return;
    setBgBusy(true);
    setBgError(null);
    try {
      const data = await apiFetch<{ status?: string; recovery_key?: string; message?: string; detail?: string }>(
        "/api/operations/security/break-glass/create",
        { method: "POST" },
      );
      if (data?.status === "success" && data.recovery_key) {
        setBgKey(data.recovery_key);
        void loadBgStatus();
      } else {
        setBgError(data?.detail || data?.message || t("settings.kernel.bg_create_failed", "Vault konnte nicht erstellt werden."));
      }
    } catch (err) {
      setBgError(toSettingsError(err, t("settings.kernel.bg_create_failed", "Vault konnte nicht erstellt werden.")).message);
    } finally {
      setBgBusy(false);
    }
  };

  const copyBgKey = async () => {
    if (!bgKey) return;
    try {
      await navigator.clipboard.writeText(bgKey);
    } catch {
      /* Anzeige bleibt zum manuellen Kopieren stehen */
    }
  };

  const badgeCls =
    badge === "ok"
      ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] border-[var(--ds-border)] dark:text-[var(--ds-success)]"
      : badge === "error"
        ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)] border-[var(--ds-border)]"
        : badge === "saving"
          ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)] border-[var(--ds-border)]"
          : "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)]";
  const badgeText =
    badge === "loading"
      ? t("ui.system_settings.loading_profile", "Lade Profil...")
      : badge === "saving"
        ? t("settings.kernel.saving", "Speichere...")
        : badge === "error"
          ? t("settings.kernel.error", "Fehler")
          : t("settings.kernel.synchronized", "Synchronisiert");

  const renderField = (f: FieldDef) => {
    const label = t(f.labelKey, f.fallback);
    if (f.type === "checkbox") {
      return (
        <CheckRow
          key={f.key}
          id={f.id}
          checked={Boolean(values[f.key])}
          disabled={isLoading || isSaving}
          onChange={(v) => setField(f.key, v)}
          label={label}
          hint={f.hintKey ? t(f.hintKey, f.hintFallback || "") : undefined}
        />
      );
    }
    const common = {
      id: f.id,
      className: inputCls,
      disabled: isLoading || isSaving,
    };
    if (f.type === "select") {
      return (
        <Field key={f.key} label={label} htmlFor={f.id}>
          <select
            {...common}
            className={selectCls}
            value={String(values[f.key] ?? f.def)}
            onChange={(e) => {
              setField(f.key, e.target.value);
              if (f.key === "language" && SUPPORTED_LOCALES.some((l) => l.code === e.target.value)) {
                setLang(e.target.value as LocaleCode);
              }
            }}
          >
            {(f.options || []).map((o) => (
              <option key={o.value} value={o.value}>
                {o.labelKey ? t(o.labelKey, o.fallback) : o.fallback}
              </option>
            ))}
          </select>
        </Field>
      );
    }
    return (
      <Field key={f.key} label={label} htmlFor={f.id}>
        <input
          {...common}
          type={f.type === "text" ? "text" : "number"}
          step={f.step}
          min={f.min}
          max={f.max}
          value={String(values[f.key] ?? f.def)}
          onChange={(e) => setField(f.key, e.target.value)}
        />
      </Field>
    );
  };

  const changes =
    Object.keys(baseline.values).filter((key) => String(values[key]) !== String(baseline.values[key])).length +
    Object.keys(baseline.allow).filter((key) => allowlist[key] !== baseline.allow[key]).length;

  const sectionFields = (sec: SectionDef) => {
    if (sec.num === 5) {
      return (
        <>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {ALLOWLIST_OPTIONS.map((o) => (
              <label key={o.key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] p-2.5">
                <input
                  id={o.id}
                  type="checkbox"
                  className="h-4 w-4 rounded text-[var(--ds-accent)] focus:ring-[var(--ds-accent)]"
                  checked={Boolean(allowlist[o.key])}
                  disabled={isLoading || isSaving}
                  onChange={(e) => setAllowlist((prev) => ({ ...prev, [o.key]: e.target.checked }))}
                />
                <span className="text-xs">{o.name}</span>
              </label>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sec.fields.filter((f) => f.key !== "command_allowlist").map(renderField)}
          </div>
        </>
      );
    }
    const checks = sec.fields.filter((f) => f.type === "checkbox");
    const inputs = sec.fields.filter((f) => f.type !== "checkbox");
    return (
      <>
        {inputs.length > 0 && <div className={sec.gridCls}>{inputs.map(renderField)}</div>}
        {checks.length > 0 && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {checks.map(renderField)}
          </div>
        )}
        {sec.num === 8 && (
          <div className="mt-1 space-y-2.5 border-t border-[var(--border)] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold">Archon Context-Compactor (M99)</span>
                <span className="rounded bg-[var(--ds-bg-subtle)] px-2 py-0.5 text-xs font-bold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
                  Dynamisches Fenster (128k / 200k / 1M · Fallback 32k)
                </span>
              </div>
              <div className="flex items-center gap-2">
                {ccStatus && <span className="text-xs text-[var(--ds-text-muted)]">{ccStatus}</span>}
                <Button size="sm" variant="primary" onClick={() => void saveCompactor()} disabled={ccSaving}>
                  <Busy pending={ccSaving}>{t("settings.kernel.cc_save", "Compactor speichern")}</Busy>
                </Button>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <CheckRow
                id="cc-cfg-enabled"
                checked={cc.enabled}
                disabled={ccSaving}
                onChange={(v) => setCc((prev) => ({ ...prev, enabled: v }))}
                label={t("settings.kernel.cc_enabled", "Compactor aktiv")}
              />
              <Field label={t("settings.kernel.cc_trigger", "Trigger-Schwelle (Tokens)")} htmlFor="cc-cfg-trigger-threshold">
                <input id="cc-cfg-trigger-threshold" type="number" min={1000} max={1000000} step={1000} className={inputCls} value={cc.trigger} disabled={ccSaving} onChange={(e) => setCc((prev) => ({ ...prev, trigger: e.target.value }))} />
              </Field>
              <Field label={t("settings.kernel.cc_pct", "Auto-Compact ab (%)")} htmlFor="cc-cfg-auto-compact-pct">
                <input id="cc-cfg-auto-compact-pct" type="number" min={10} max={99} step={1} className={inputCls} value={cc.pct} disabled={ccSaving} onChange={(e) => setCc((prev) => ({ ...prev, pct: e.target.value }))} />
              </Field>
              <Field label={t("settings.kernel.cc_keep", "Letzte Turns behalten")} htmlFor="cc-cfg-keep-recent">
                <input id="cc-cfg-keep-recent" type="number" min={1} max={100} step={1} className={inputCls} value={cc.keep} disabled={ccSaving} onChange={(e) => setCc((prev) => ({ ...prev, keep: e.target.value }))} />
              </Field>
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="space-y-3">
      <MainRows values={values} setField={setField} disabled={isLoading || isSaving} />
      {error && <ErrorBanner error={error} t={t} />}
      <Fold label="Technische Werte: Modell, Verlauf, Schrittzahl, Befehle, Notfallzugang">
        <div className="space-y-3 pt-3">
      <Panel
        title={t("settings.kernel.hermes_agent_core_konfiguration", "Hermes Agent Core Konfiguration")}
        description={t("settings.kernel.steuere_llm_routing_reasoning_tiefe_kontex", "Steuere LLM-Routing, Reasoning-Tiefe, Kontextlimits und Ausführungsregeln.")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase text-[var(--ds-text-muted)]">{t("settings.kernel.profil", "Profil:")}</span>
            <select
              id="hermes-cfg-select"
              className="max-w-xs rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs font-bold focus:outline-none"
              value={activePath}
              disabled={isLoading}
              onChange={(e) => {
                setActivePath(e.target.value);
                void load(e.target.value);
              }}
            >
              {configs.length === 0 && <option value={activePath}>{configLabel(t, activePath || "config.yaml")}</option>}
              {configs.map((cfg) => (
                <option key={cfg} value={cfg} selected={cfg === activePath}>
                  {configLabel(t, cfg)}
                </option>
              ))}
            </select>
            <span className={`rounded-md border px-2 py-1 text-xs font-bold ${badgeCls}`}>{badgeText}</span>
            <Button size="xs" variant="ghost" onClick={() => void load(activePath || undefined)} disabled={isLoading}>
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t("settings.kernel.neu_laden", "Neu laden")}</span>
            </Button>
          </div>
        }
      >
        {error && <ErrorBanner error={error} t={t} />}
        {isLoading && !Object.keys(values).length ? (
          <LoadingBlock t={t} label={t("ui.system_settings.loading_profile", "Lade Profil...")} />
        ) : (
          <>
            <p className="mb-2 truncate text-xs text-[var(--ds-text-muted)]" title={activePath}>
              {activePath}
            </p>
            <div className="space-y-3">
              {SECTIONS.map((sec) => (
                <Panel
                  key={sec.num}
                  title={`${sec.num}. ${withoutNumber(t(sec.titleKey, sec.titleFallback))}`}
                  actions={
                    sec.badgeKey ? (
                      <span className="rounded border border-[color-mix(in_srgb,var(--ds-accent)_25%,transparent)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 text-xs font-bold text-[var(--ds-accent)] dark:text-[var(--ds-accent)]">
                        {t(sec.badgeKey, sec.badgeFallback || "")}
                      </span>
                    ) : undefined
                  }
                >
                  <div className="space-y-3">
                    {sectionFields(sec)}
                    {sec.num === 1 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs text-[var(--ds-text-muted)]">
                          {t("settings.kernel.schnellauswahl", "Schnellauswahl:")}
                        </span>
                        {QUICK_MODELS.map((q) => (
                          <button
                            key={q.model}
                            type="button"
                            className="cursor-pointer rounded border border-[var(--border)] bg-[var(--surface-canvas)] px-2 py-0.5 text-xs transition hover:border-[var(--ds-accent)]/40 hover:text-[var(--ds-accent)]"
                            onClick={() => {
                              setField("model_default", q.model);
                              setField("model_provider", q.provider);
                            }}
                          >
                            {t(q.labelKey, q.fallback)}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </Panel>
              ))}

              {/* Sektion 5 (Allowlist) wird über die SECTIONS-Lücke gerendert */}
              <Panel
                title={`5. ${withoutNumber(t("settings.kernel.5_befehls_allowlist_code_execution_limits", "Befehls-Allowlist & Code-Execution Limits (command_allowlist & code_execution)"))}`}
                actions={
                  <span className="text-xs text-[var(--ds-text-muted)]">
                    {t("settings.kernel.zero_trust_ausfuehrungsberechtigungen", "Zero-Trust Ausführungsberechtigungen")}
                  </span>
                }
              >
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {ALLOWLIST_OPTIONS.map((o) => (
                      <label key={o.key} className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--card)] p-2.5">
                        <input
                          id={o.id}
                          type="checkbox"
                          className="h-4 w-4 rounded text-[var(--ds-accent)] focus:ring-[var(--ds-accent)]"
                          checked={Boolean(allowlist[o.key])}
                          disabled={isLoading || isSaving}
                          onChange={(e) => setAllowlist((prev) => ({ ...prev, [o.key]: e.target.checked }))}
                        />
                        <span className="text-xs">{o.name}</span>
                      </label>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {SECTIONS.find((s) => s.num === 5)?.fields.map(renderField) ?? (
                      <>
                        <Field label={t("settings.kernel.max_tool_calls_pro_code_lauf_max_tool_call", "Max. Tool-Calls pro Code-Lauf (max_tool_calls)")} htmlFor="hermes-cfg-code-max-calls">
                          <input id="hermes-cfg-code-max-calls" type="number" min={5} max={500} className={inputCls} value={String(values.code_max_tool_calls ?? 50)} disabled={isLoading || isSaving} onChange={(e) => setField("code_max_tool_calls", e.target.value)} />
                        </Field>
                        <Field label={t("settings.kernel.code_execution_timeout_sekunden", "Code-Execution Timeout (Sekunden)")} htmlFor="hermes-cfg-code-timeout">
                          <input id="hermes-cfg-code-timeout" type="number" min={10} max={1800} className={inputCls} value={String(values.code_timeout ?? 300)} disabled={isLoading || isSaving} onChange={(e) => setField("code_timeout", e.target.value)} />
                        </Field>
                      </>
                    )}
                  </div>
                </div>
              </Panel>
            </div>
          </>
        )}
      </Panel>

      {/* SOUL-Modus global */}
      <Panel
        title={t("settings.kernel.soul_md_experten_tiefe_alle_59_agenten_pro", "SOUL.md Experten-Tiefe (Alle Agenten-Profile)")}
        description={t(
          "settings.kernel.soul_card_desc",
          "Wähle zwischen Standard (~3.100 Zeichen), Pro / Skills+ (~6.800 Zeichen) und Full-SOUL (~17.200 Zeichen). Änderungen werden automatisch mit der SOUL.md verdrahtet.",
        )}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { mode: "compact", key: "settings.kernel.standard_3_100_zeichen", fallback: "⚡ Standard (~3.100 Zeichen)" },
                { mode: "pro", key: "settings.kernel.pro_skills_6_800_zeichen", fallback: "🎯 Pro / Skills+ (~6.800 Zeichen)" },
                { mode: "full", key: "settings.kernel.full_soul_17_200_zeichen", fallback: "🔥 Full-SOUL (~17.200 Zeichen)" },
              ] as const
            ).map((b) => (
              <Button
                key={b.mode}
                size="xs"
                variant={soulMode === b.mode ? "success" : "secondary"}
                disabled={soulBusy !== null}
                onClick={() => void switchSoul(b.mode)}
              >
                <Busy pending={soulBusy === b.mode}>{t(b.key, b.fallback)}</Busy>
              </Button>
            ))}
          </div>
        }
      >
        {soulMsg && <p className="text-xs text-[var(--ds-text-muted)]">{soulMsg}</p>}
      </Panel>

      {/* Sektion 15: Break-Glass */}
      <Panel
        title={`15. ${withoutNumber(t("settings.kernel.15_notfallzugang_verschluesselter_break_gl", "Notfallzugang & Verschlüsselter Break-Glass Vault (t-8efcf3)"))}`}
        description={t(
          "settings.kernel.kryptografisch_gesicherter_notfallzugang_b",
          "Kryptografisch gesicherter Notfallzugang bei Betreiberausfall (PBKDF2-200k + SHA256)",
        )}
        actions={
          <span
            className={`rounded border px-2 py-0.5 text-xs font-bold ${
              bgExists
                ? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)]"
                : "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)] dark:text-[var(--ds-warning)]"
            }`}
          >
            {bgExists ? t("settings.kernel.bg_initialized", "Vault initialisiert") : t("settings.kernel.bg_not_initialized", "Kein Vault initialisiert")}
          </span>
        }
      >
        <div className="space-y-3">
          {bgError && <Banner tone="danger" title={bgError} onDismiss={() => setBgError(null)} />}
          <div className="flex flex-col justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 text-xs sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="font-semibold">
                {t("settings.kernel.notfall_archiv", "Notfall-Archiv:")}{" "}
                <span className="text-xs text-[var(--ds-text-muted)]">data/backups/break_glass_vault.enc</span>
              </div>
              <div className="text-xs text-[var(--ds-text-muted)]">
                {t("settings.kernel.enthaelt_verschluesselt", "Enthält verschlüsselt:")}{" "}
                <code>.env, settings.json, agentic_memory.db, privacy_routing.json</code>
              </div>
              {bgMeta && <div className="truncate text-xs text-[var(--ds-text-muted)]">{bgMeta}</div>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => window.open("/api/operations/security/break-glass/kit", "_blank", "noopener,noreferrer")}
              >
                {t("settings.kernel.recovery_kit_md", "Recovery-Kit (.md)")}
              </Button>
              <Button size="sm" variant="danger" disabled={bgBusy} onClick={() => void createBreakGlass()}>
                <Busy pending={bgBusy}>{t("settings.kernel.vault_neu_generieren", "Vault neu generieren")}</Busy>
              </Button>
            </div>
          </div>
          {bgKey && (
            <div className="space-y-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
                  {t("settings.kernel.neuer_notfallschluessel_generiert", "Neuer Notfallschlüssel generiert:")}
                </span>
                <span className="text-xs text-[var(--ds-text-muted)]">
                  {t("settings.kernel.einmalige_anzeige", "Einmalige Anzeige!")}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--background)] p-2">
                <span className="select-all text-sm font-bold tracking-wider">{bgKey}</span>
                <Button size="xs" variant="ghost" onClick={() => void copyBgKey()}>
                  {t("settings.kernel.kopieren", "Kopieren")}
                </Button>
              </div>
              <p className="text-xs text-[var(--ds-text-muted)]">
                {t("settings.kernel.drucken_sie_das", "Drucken Sie das")}{" "}
                <strong>{t("settings.kernel.recovery_kit", "Recovery-Kit")}</strong>{" "}
                {t("settings.kernel.sofort_aus_oder_hinterlegen_sie_diesen_sch", "sofort aus oder hinterlegen Sie diesen Schlüssel in einem sicheren Tresor.")}
              </p>
              <div className="flex justify-end">
                <Button size="xs" variant="secondary" onClick={() => setBgKey(null)}>
                  {t("common.close", "Schließen")}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Panel>

      <details className="group rounded-xl border border-[var(--border)] bg-[var(--background)] p-3.5">
        <summary className="flex cursor-pointer items-center justify-between text-xs text-[var(--ds-text-muted)] select-none hover:text-[var(--ds-text-primary)]">
          <span>{t("settings.kernel.erweiterte_roh_datenansicht_yaml_quelltext", "Erweiterte Roh-Datenansicht (YAML-Quelltext einsehen)")}</span>
          <span className="text-xs group-open:hidden">
            {t("settings.kernel.klicken_zum_ausklappen", "Klicken zum Ausklappen")}
          </span>
        </summary>
        <div className="space-y-2 pt-3">
          <textarea
            id="hermes-raw-yaml-editor"
            rows={10}
            readOnly
            spellCheck={false}
            value={rawYaml}
            className="w-full cursor-text rounded-lg border border-[var(--border)] bg-[var(--card)] p-3 text-xs leading-relaxed opacity-85 focus:outline-none"
          />
          <span className="text-xs italic text-[var(--ds-text-muted)]">
            {t("settings.kernel.hinweis_die_bearbeitung_erfolgt_primaer_ue", "Hinweis: Die Bearbeitung erfolgt primär über die obigen Eingabefelder und Schalter.")}
          </span>
        </div>
      </details>
        </div>
      </Fold>
      <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-[var(--ds-border)] bg-[var(--ds-bg-surface)] py-3">
        <span className="text-xs text-[var(--ds-text-muted)]">
          {statusMsg || (changes ? `${changes} ${changes === 1 ? "Änderung" : "Änderungen"} noch nicht gespeichert` : "Keine Änderungen")}
        </span>
        <span className="ml-auto flex flex-wrap gap-2">
          <Button
            variant="ghost"
            onClick={() => window.dispatchEvent(new CustomEvent("archon:settings-navigate", { detail: { path: "/app/autonomie?tab=autonomy" } }))}
          >
            Zu Autonomie
          </Button>
          <Button variant="secondary" onClick={() => void load(activePath || undefined)} disabled={isLoading || !changes}>
            Verwerfen
          </Button>
          <Button variant="primary" onClick={() => void save()} disabled={isSaving || isLoading || !changes} id="btn-save-hermes-settings">
            <Save className="h-3.5 w-3.5" />
            <Busy pending={isSaving}>Speichern</Busy>
          </Button>
        </span>
      </div>
    </div>
  );
}

export default HermesConfigTab;
