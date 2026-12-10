// AI Boardroom (route `ai-mastermind`).
//
// Structure is the 1:1 conversion of the classic markup (`static/index.html`),
// with one React-owned addition: a fourth tile "Trading Desk"
// (`boardroom-subtab-desk` / `boardroom-view-desk`).
//
// Why the sub-tabs are React state here: the classic tabs call
// `window.setBoardroomTab`, which only knows overview|debate|live|warroom and
// only toggles elements that exist in the classic DOM. The React subtree is a
// separate instance, so the generator styles ("hidden" panels) would leave the
// desk unclickable. `SubStateSwitch` swaps the whole view root when a tab is
// clicked, so mounting `TradingDeskMount` while the "overview" panel is on
// screen is stable.
import { useEffect, useState } from "react";
import type { BoardroomSubTab } from "@/views/boardroom/TradingDeskMount";
import { TradingDeskMount } from "@/views/boardroom/TradingDeskMount";

export function AiMastermindView() {
  const [subTab, setSubTab] = useState<BoardroomSubTab>("overview");

  // Deep link: `/app/ai-mastermind#desk` opens the desk directly.
  useEffect(() => {
    if (window.location.hash === "#desk") setSubTab("desk");
  }, []);

  const tabClass = (id: BoardroomSubTab) =>
    `boardroom-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none cursor-pointer select-none transition-transform hover:scale-105 duration-150 ${
      subTab === id ? "active-cadre-tab opacity-100" : "opacity-80 hover:opacity-100"
    }`;
  const labelClass = (id: BoardroomSubTab) =>
    `boardroom-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap leading-none ${
      subTab === id ? "text-red-600 font-bold" : "text-[var(--muted-foreground)] font-medium"
    }`;

  return (
    <>
<div id="view-ai-mastermind" className="w-full max-w-full h-screen max-h-screen overflow-hidden flex flex-col shadcn-view bg-[var(--background)] text-[var(--foreground)]" style={{ height: '100%', maxHeight: '100vh', display: 'flex', flex: '1 1 0%', minHeight: '0px', overflow: 'hidden' }}>
        <div id="boardroom-global-header" className="h-[80px] min-h-[80px] max-h-[80px] w-full px-5 bg-[var(--card)] border-b border-[var(--border)] shrink-0 flex items-center justify-between relative overflow-visible archon-z-header" style={{ borderWidth: '0px' }}>
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="hidden" aria-hidden="true">
              <img id="boardroom-main-header-img" src="/static/img/cadre_icons/overview.png" alt="Decision Engine" />
              <div id="boardroom-header-status-dot"></div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 data-i18n="ui.boardroom.title" id="boardroom-main-title" className="sm:text-lg text-[var(--foreground)] tracking-tight leading-none truncate" data-archon-styled="1" style={{ fontSize: '28px', fontWeight: '500', lineHeight: '1.05', margin: '0px' }}>{subTab === "desk" ? "Decision Engine · Trading Desk" : "Decision Engine · Übersicht"}</h2>
                <button data-i18n-title="ui.boardroom.help_title" type="button" data-legacy-click="openContextHelp('boardroom')" title="Hilfe zum AI Mastermind Boardroom" className="hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shrink-0 w-4 h-4 rounded-full self-start" data-archon-styled="1" style={{ marginTop: '-2px' }}>
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-3.5 h-3.5" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
                </button>
                <span id="boardroom-total-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 shrink-0">Bereit</span>
              </div>
              <p data-i18n="ui.boardroom.subtitle" id="boardroom-main-subtitle" className="text-xs font-semibold text-[var(--muted-foreground)] truncate mt-1">{subTab === "desk" ? "Nur Paper-Analyse — keine Orderausführung, keine Anlageberatung" : "Historie, frühere Debatten & strategische Konsens-Ergebnisse"}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button data-i18n-title="ui.boardroom.tab_title_overview" type="button" id="boardroom-subtab-overview" data-legacy-click="setBoardroomTab('overview')" onClick={() => setSubTab("overview")} className={tabClass("overview")} title="Übersicht &amp; Historie">
              <div className={`tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative${subTab === "overview" ? " active-tile" : ""}`}>
                <img src="/static/img/cadre_icons/overview.png" alt="Übersicht" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
              </div>
              <span data-i18n="ui.boardroom.tab_overview" className={labelClass("overview")}>Übersicht</span>
            </button>
            <button data-i18n-title="ui.boardroom.tab_title_method" type="button" id="boardroom-subtab-debate" data-legacy-click="setBoardroomTab('debate')" onClick={() => setSubTab("debate")} className={tabClass("debate")} title="Methodik &amp; Debatten-Konfiguration">
              <div className={`tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative${subTab === "debate" ? " active-tile" : ""}`}>
                <img src="/static/img/cadre_icons/debate.png" alt="Debatte" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" data-legacy-error="this.onerror=null; this.src='/static/img/cadre_icons/operations.png';" />
              </div>
              <span data-i18n="ui.boardroom.tab_debate" className={labelClass("debate")}>Debatte</span>
            </button>
            <button data-i18n-title="ui.boardroom.tab_title_live" type="button" id="boardroom-subtab-live" data-legacy-click="setBoardroomTab('live')" onClick={() => setSubTab("live")} className={tabClass("live")} title="Live Transkription &amp; Arena">
              <div className={`tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative${subTab === "live" ? " active-tile" : ""}`}>
                <img src="/static/img/cadre_icons/live.png" alt="Live" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" data-legacy-error="this.onerror=null; this.src='/static/img/cadre_icons/chat.png';" />
              </div>
              <span data-i18n="ui.boardroom.tab_live" className={labelClass("live")}>Live</span>
            </button>
            <button data-i18n-title="ui.boardroom.tab_desk" type="button" id="boardroom-subtab-desk" data-legacy-click="setBoardroomTab('desk')" onClick={() => setSubTab("desk")} className={tabClass("desk")} title="Trading Desk">
              <div className={`tile-icon-wrap w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center mb-0.5 relative${subTab === "desk" ? " active-tile" : ""}`}>
                <img src="/static/img/cadre_icons/operations.png" alt="Trading Desk" className="w-10 h-10 sm:w-11 sm:h-11 object-contain drop-shadow-xs pointer-events-none" />
              </div>
              <span data-i18n="ui.boardroom.tab_desk" className={labelClass("desk")}>Trading Desk</span>
            </button>
            <button data-i18n-title="ui.boardroom.help_title" type="button" data-legacy-click="openContextHelp('boardroom')" title="Hilfe zum AI Mastermind Boardroom" className="w-8 h-8 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-sky-500 flex items-center justify-center transition cursor-pointer shadow-xs ml-1">
              <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-help-circle w-4 h-4" data-lucide-rendered="help-circle"><circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><path d="M12 17h.01" /></svg>
            </button>
          <button type="button" className="archon-global-sync-btn px-1.5 py-1 border-0 bg-transparent hover:opacity-80 transition cursor-pointer flex flex-col items-center justify-center gap-0.5 shrink-0" title="Inhalte aktualisieren (Sync)" aria-label="Sync"><img src="/static/img/sync_icon.png" alt="Sync" className="w-7 h-7 object-contain pointer-events-none" /><span className="font-bold uppercase pointer-events-none" style={{ fontSize: '9px', lineHeight: '1', letterSpacing: '0.06em', color: '#DE2A34' }}>SYNC</span></button></div>
        </div>
        <div className="flex-1 min-h-0 w-full p-2 overflow-hidden relative">
          <div id="boardroom-view-overview" className={`h-full min-h-0 flex-col p-3.5 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden${subTab === "overview" ? " flex" : " hidden"}`}>
            <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border)] shrink-0 gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block"></span>
                <h3 data-i18n="ui.boardroom.history_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">ABGESCHLOSSENE DEBATTEN &amp; FRAGESTELLUNGEN</h3>
                <span id="boardroom-history-count-badge" className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-500 border border-indigo-500/20">0</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative w-64">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-search w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)] pointer-events-none" data-lucide-rendered="search"><path d="m21 21-4.34-4.34" /><circle cx="11" cy="11" r="8" /></svg>
                  <input data-i18n-placeholder="ui.boardroom.search_placeholder" type="text" id="boardroom-history-search" data-legacy-input="filterBoardroomHistory()" placeholder="In Debatten suchen..." className="w-full bg-[var(--background)] border border-[var(--border)] rounded-lg pl-8 pr-3 py-1 text-xs text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none focus:border-zinc-900 dark:focus:border-zinc-100 font-medium shadow-2xs" />
                </div>
                <button data-i18n-title="ui.boardroom.refresh_history" type="button" data-legacy-click="loadBoardroomHistory()" className="h-7 px-2.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-[11px] font-mono flex items-center gap-1.5 transition cursor-pointer shadow-2xs" title="Historie aktualisieren">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-refresh-cw w-3 h-3 text-indigo-500" data-lucide-rendered="refresh-cw"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M8 16H3v5" /></svg> <span data-i18n="ui.boardroom.refresh">Aktualisieren</span>
                </button>
              </div>
            </div>
            <div id="boardroom-history-list" className="flex-1 min-h-0 overflow-y-auto space-y-2.5 mt-2.5 pr-1 custom-scrollbar">
            </div>
          </div>
          <div id="boardroom-view-debate" className={`h-full min-h-0 flex-col lg:flex-row gap-2.5 w-full overflow-hidden${subTab === "debate" ? " flex" : " hidden"}`}>
            <div className="w-full lg:w-[75%] flex flex-col h-full gap-2.5 min-h-0">
              <div className="h-1/2 flex flex-col min-h-0 prof-panel-card p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs">
                <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)] shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-zinc-400 inline-block"></span>
                    <h3 data-i18n="ui.boardroom.method_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate">METHODIK &amp; FRAMEWORK</h3>
                  </div>
                  <span data-i18n="ui.boardroom.frameworks" className="text-[10px] font-mono font-bold text-[var(--muted-foreground)] uppercase">Decision Frameworks</span>
                </div>
                <div className="mt-2 shrink-0">
                  <label data-i18n="ui.boardroom.framework_label" className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1 font-bold">Framework auswählen</label>
                  <select id="boardroom-framework-select" data-legacy-change="onBoardroomFrameworkChange()" className="w-full bg-[var(--background)] border border-[var(--border)] rounded-xl px-2.5 py-1.5 text-xs text-[var(--foreground)] font-mono focus:outline-none focus:ring-2 focus:ring-zinc-500/20 focus:border-zinc-500 cursor-pointer shadow-xs font-medium truncate">
                  </select>
                </div>
                <div className="mt-2 flex-1 min-h-0 flex flex-col">
                  <label data-i18n="ui.boardroom.framework_spec" className="block text-[10px] font-mono uppercase text-[var(--muted-foreground)] mb-1 font-bold shrink-0">Framework-Spezifikation &amp; Leitlinien</label>
                  <textarea data-i18n-placeholder="ui.boardroom.framework_placeholder" id="boardroom-framework-summary" readOnly className="flex-1 w-full resize-none overflow-y-auto text-[11px] font-mono bg-[var(--background)] border border-[var(--border)] rounded-xl p-2.5 text-[var(--foreground)] leading-relaxed focus:outline-none cursor-default select-text custom-scrollbar shadow-xs placeholder-slate-400" placeholder="Methodik-Beschreibung &amp; Leitlinien..."></textarea>
                </div>
              </div>
              <div className="h-1/2 flex flex-col min-h-0 prof-panel-card p-3.5 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs">
                <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)] shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-zinc-400 inline-block"></span>
                    <h3 data-i18n="ui.boardroom.task_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">DEBATTEN-AUFGABENSTELLUNG</h3>
                  </div>
                  <span data-i18n="ui.boardroom.strategy" className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--muted-foreground)]">Multi-Subagent Strategy</span>
                </div>
                <div className="flex-1 min-h-0 py-2">
                  <textarea data-i18n-placeholder="ui.boardroom.task_placeholder" id="boardroom-task" className="w-full h-full resize-none bg-[var(--background)] border border-[var(--border)] rounded-xl p-3 text-xs text-[var(--foreground)] font-sans font-medium leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-700 focus:border-slate-800 overflow-y-auto custom-scrollbar placeholder-slate-400" placeholder="Gib hier deine strategische Fragestellung oder Aufgabe für das AI Mastermind Boardroom ein...">Sollten wir unsere Microservices-Architektur konsolidieren und kostenfreie OmniRoute-Modelle als zentrales Gateway nutzen?</textarea>
                </div>
                <div id="boardroom-attachment-bar" className="hidden mb-2 p-1.5 rounded-lg bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-between gap-2 shrink-0">
                </div>
                <input type="file" id="boardroom-file-input" multiple data-legacy-change="handleBoardroomFileSelected(event)" className="hidden" />
                <div className="shrink-0 flex items-center gap-2 pt-2 border-t border-[var(--border)] flex-wrap">
                  <button data-i18n-title="ui.boardroom.start_title" data-i18n="ui.boardroom.start" type="button" data-legacy-click="runBoardroomDebate()" id="boardroom-start-btn" className="h-10 px-4 bg-white hover:bg-neutral-100 text-black font-extrabold text-xs font-mono rounded-xl border-2 border-black shadow-md flex items-center justify-center cursor-pointer transition active:scale-95 shrink-0" title="Debatte starten">Starten</button>
                  <button data-i18n-title="ui.boardroom.stop_title" data-i18n="ui.boardroom.stop" type="button" data-legacy-click="stopBoardroomDebate()" id="boardroom-stop-btn" className="h-10 px-3.5 bg-[var(--card)] hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold text-xs font-mono rounded-xl border border-[var(--border)] flex items-center justify-center cursor-pointer transition shrink-0 shadow-xs" title="Laufende Debatte stoppen">Stopp</button>
                  <button data-i18n-title="ui.boardroom.dictate_title" type="button" data-legacy-click="toggleBoardroomDictation()" id="boardroom-mic-btn" className="h-10 px-3 rounded-xl bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition border border-[var(--border)] flex items-center justify-center cursor-pointer shadow-xs shrink-0" title="Aufgabe diktieren (Mikrofon)">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-mic w-4 h-4" data-lucide-rendered="mic"><path d="M12 19v3" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><rect x="9" y="2" width={6} height={13} rx="3" /></svg>
                  </button>
                  <button data-i18n-title="ui.boardroom.attach_title" type="button" data-legacy-click="document.getElementById('boardroom-file-input').click()" id="boardroom-attach-btn" className="h-10 px-3 rounded-xl bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] transition border border-[var(--border)] flex items-center justify-center cursor-pointer shadow-xs shrink-0" title="Datei anhängen (Code, TXT, Docs)">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-paperclip w-4 h-4" data-lucide-rendered="paperclip"><path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" /></svg>
                  </button>
                  <div data-i18n-title="ui.boardroom.reasoning_title" className="h-10 flex flex-col justify-center px-2.5 bg-[var(--background)] border border-[var(--border)] rounded-xl shrink-0 shadow-2xs" title="Reasoning-Tiefe für Boardroom-Teilnehmer">
                    <label data-i18n="ui.boardroom.reasoning" className="text-[9px] uppercase font-bold text-[var(--muted-foreground)] font-mono leading-none mb-0.5">Reasoning</label>
                    <select id="boardroom-reasoning-select" className="bg-transparent text-[11px] text-[var(--foreground)] focus:outline-none font-bold font-mono cursor-pointer py-0">
                      <option data-i18n="ui.boardroom.reasoning_profile" value="profile" selected>Profil</option>
                      <option data-i18n="ui.boardroom.reasoning_off" value="off">Aus (Off)</option>
                      <option data-i18n="ui.boardroom.reasoning_minimal" value="minimal">Minimal</option>
                      <option data-i18n="ui.boardroom.reasoning_low" value="low">Niedrig</option>
                      <option data-i18n="ui.boardroom.reasoning_medium" value="medium">Mittel</option>
                      <option data-i18n="ui.boardroom.reasoning_high" value="high">Hoch</option>
                      <option data-i18n="ui.boardroom.reasoning_max" value="max">Maximum</option>
                    </select>
                  </div>
                  <div data-i18n-title="ui.boardroom.moa_title" className="h-10 flex items-center gap-1.5 px-3 bg-[var(--background)] border border-[var(--border)] rounded-xl shrink-0 shadow-2xs cursor-pointer hover:border-indigo-500/50 transition" title="Mixture of Agents (MoA): Parallele Layer-1 Generierung &amp; Aggregator-Synthese">
                    <input type="checkbox" id="boardroom-moa-toggle" data-legacy-change="toggleMoAOptions(this.checked)" className="w-3.5 h-3.5 rounded text-indigo-600 cursor-pointer accent-indigo-600" />
                    <label data-i18n="ui.boardroom.moa" htmlFor="boardroom-moa-toggle" className="text-[10px] uppercase font-bold text-[var(--foreground)] font-mono cursor-pointer select-none">MoA</label>
                    <button data-i18n-title="ui.boardroom.moa_config_title" type="button" data-legacy-click="openMoAConfigModal()" id="boardroom-moa-config-btn" className="hidden text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/25 font-bold transition flex items-center gap-1 cursor-pointer" title="Modelle konfigurieren">
                      <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-layers w-2.5 h-2.5" data-lucide-rendered="layers"><path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></svg> <span data-i18n="ui.boardroom.moa_config">Konfig</span>
                    </button>
                  </div>
                  <div className="h-10 flex flex-col justify-center items-center px-3 bg-[var(--background)] border border-[var(--border)] rounded-xl shrink-0 shadow-2xs">
                    <label data-i18n="ui.boardroom.rounds" className="text-[9px] uppercase font-bold text-[var(--muted-foreground)] font-mono leading-none mb-0.5">Runden</label>
                    <input type="number" id="boardroom-rounds" value="2" min="1" max="5" className="w-7 bg-transparent text-xs text-[var(--foreground)] focus:outline-none text-center font-bold font-mono py-0" />
                  </div>
                  <button data-i18n-title="ui.boardroom.reset_transcript_title" type="button" data-legacy-click="clearBoardroomThread()" className="h-10 px-3 bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] rounded-xl text-xs transition cursor-pointer flex items-center justify-center shadow-xs shrink-0" title="Debatten-Transkript zurücksetzen">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-ccw w-4 h-4" data-lucide-rendered="rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg>
                  </button>
                </div>
                <div id="boardroom-loading" className="hidden mt-2 rounded-xl p-2.5 bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-between text-xs text-[var(--foreground)] font-mono shadow-xs">
                  <div className="flex items-center gap-2.5">
                    <div className="animate-spin rounded-full h-3.5 w-3.5 border-2 border-indigo-500 border-t-transparent"></div>
                    <span id="boardroom-loading-status" className="font-bold">AI Boardroom Debatte läuft im Hintergrund...</span>
                  </div>
                  <span data-i18n="ui.boardroom.engine" className="text-[9.5px] font-bold text-[var(--muted-foreground)] font-mono">Hermes Multi-Agent Engine</span>
                </div>
              </div>
            </div>
            <div className="w-full lg:w-[25%] flex flex-col h-full min-h-0 prof-panel-card p-3 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs">
              <div className="flex items-center justify-between pb-1.5 border-b border-[var(--border)] shrink-0">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-400 inline-block"></span>
                  <h3 data-i18n="ui.boardroom.slots_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)] truncate">BOARDROOM &amp; SLOTS</h3>
                </div>
                <div className="flex items-center gap-1">
                  <button data-i18n-title="ui.boardroom.reset_defaults_title" type="button" data-legacy-click="resetBoardroomFrameworkDefaults()" className="text-[10px] font-bold text-[var(--muted-foreground)] hover:text-[var(--foreground)] font-mono transition bg-[var(--card)] hover:bg-[var(--secondary)] px-1.5 py-0.5 rounded-lg border border-[var(--border)] cursor-pointer flex items-center gap-1 shadow-xs" title="Konstellation auf Framework-Ursprung zurücksetzen">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-rotate-ccw w-3 h-3" data-lucide-rendered="rotate-ccw"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></svg> <span data-i18n="ui.boardroom.reset">Reset</span>
                  </button>
                  <button data-i18n-title="ui.boardroom.add_slot_title" type="button" data-legacy-click="addBoardroomCustomSlot()" className="text-[10px] font-bold text-slate-800 dark:text-slate-100 font-mono transition bg-[var(--card)] hover:bg-[var(--secondary)] px-2 py-0.5 rounded-lg border border-[var(--border)] cursor-pointer flex items-center gap-1 shadow-xs" title="Neuen Slot hinzufügen">
                    <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-plus w-3 h-3" data-lucide-rendered="plus"><path d="M5 12h14" /><path d="M12 5v14" /></svg> <span data-i18n="ui.boardroom.slot">Slot</span>
                  </button>
                </div>
              </div>
              <div className="boardroom-chair-card mt-2 shrink-0 p-2.5 bg-[var(--secondary)] border border-[var(--border)] rounded-xl space-y-1.5">
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-1">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
                    <span data-i18n="ui.boardroom.chair" className="text-[10px] uppercase font-bold text-[var(--foreground)] font-mono tracking-wider">CHAIR &amp; MODERATOR</span>
                  </div>
                </div>
                <div className="flex items-start gap-2 pt-0.5">
                  <div className="flex flex-col items-center shrink-0">
                    <img id="boardroom-chair-avatar" src="/static/avatars/avatar_001.jpg?v=20260913_rev4" alt="Chair" className="w-10 h-10 rounded-xl object-cover border border-[var(--border)] shadow-xs" data-legacy-error="this.src='/static/avatars/avatar_001.jpg'" />
                    <span id="boardroom-chair-person" className="text-[9px] font-bold text-[var(--foreground)] mt-1 max-w-[55px] text-center truncate">Neuer</span>
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span data-i18n="ui.boardroom.profile_label" className="font-mono text-[10px] font-bold text-[var(--muted-foreground)] uppercase shrink-0 w-14">PROFIL:</span>
                      <select id="boardroom-chairman-select" data-legacy-change="onBoardroomChairmanChange()" className="flex-1 min-w-0 bg-[var(--card)] border border-[var(--border)] rounded-md px-1.5 py-0.5 text-xs text-[var(--foreground)] focus:outline-none cursor-pointer truncate font-bold shadow-2xs"><optgroup label="1. Strategie, Führung &amp; Lebensplanung"><option value="custom_agent_1796340755375">Neuer Spezialist – Spezial-Agent Rolle</option></optgroup></select>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span data-i18n="ui.boardroom.provider_label" className="font-mono text-[10px] font-bold text-[var(--muted-foreground)] uppercase shrink-0 w-14">PROVIDER:</span>
                      <select id="boardroom-chair-provider-select" data-legacy-change="onBoardroomChairmanProviderChanged(this)" className="flex-1 min-w-0 bg-[var(--card)] border border-[var(--border)] rounded-md px-1.5 py-0.5 text-[11px] font-mono text-[var(--foreground)] focus:outline-none cursor-pointer shadow-2xs">
                        <option value="openrouter" selected>OpenRouter</option>
                        <option value="openai">OpenAI Direct</option>
                        <option value="anthropic">Anthropic Direct</option>
                        <option value="google">Google Gemini Direct</option>
                        <option value="groq">Groq High-Speed</option>
                        <option value="deepseek">DeepSeek Direct</option>
                        <option value="omniroute">OmniRoute Gateway</option>
                      </select>
                      <button data-i18n-title="ui.boardroom.price_catalog_title" type="button" data-legacy-click="openPriceCatalogForChairman()" className="p-1 rounded-md bg-[var(--card)] hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-[var(--border)] cursor-pointer transition shrink-0 flex items-center justify-center shadow-2xs" title="Preisliste &amp; Modellkatalog öffnen">
                        <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-circle-dollar-sign w-3.5 h-3.5" data-lucide-rendered="circle-dollar-sign"><circle cx="12" cy="12" r="10" /><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" /><path d="M12 18V6" /></svg>
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span data-i18n="ui.boardroom.model_label" className="font-mono text-[10px] font-bold text-[var(--muted-foreground)] uppercase shrink-0 w-14">MODELL:</span>
                      <select id="boardroom-chair-model-select" data-legacy-change="onBoardroomChairmanModelChanged(this)" className="flex-1 min-w-0 bg-[var(--card)] border border-[var(--border)] rounded-md px-1.5 py-0.5 text-[11px] font-mono text-[var(--foreground)] focus:outline-none cursor-pointer shadow-2xs truncate"><option value="deepseek/deepseek-v4-flash-0731">deepseek/deepseek-v4-flash-0731 (Aktuell)</option><option value="anthropic/claude-3.5-sonnet">anthropic/claude-3.5-sonnet</option><option value="anthropic/claude-3.7-sonnet">anthropic/claude-3.7-sonnet</option><option value="bytedance/seedream-4.5">bytedance/seedream-4.5</option><option value="deepseek/deepseek-chat">deepseek/deepseek-chat</option><option value="google/gemini-2.5-flash-image">google/gemini-2.5-flash-image</option><option value="google/gemini-3-pro-image">google/gemini-3-pro-image</option><option value="google/gemini-3.1-flash-image">google/gemini-3.1-flash-image</option><option value="google/gemini-3.1-flash-lite-image">google/gemini-3.1-flash-lite-image</option><option value="meta-llama/llama-3.3-70b-instruct">meta-llama/llama-3.3-70b-instruct</option><option value="openai/gpt-4o">openai/gpt-4o</option><option value="openai/gpt-4o-mini">openai/gpt-4o-mini</option><option value="openai/gpt-image-2">openai/gpt-image-2</option><option value="openai/gpt-image-2.5-sunburst">openai/gpt-image-2.5-sunburst</option><option value="__CUSTOM__">+ Eigenes Modell manuell eingeben...</option></select>
                    </div>
                    <div className="flex items-center justify-end pt-0.5">
                      <span id="boardroom-chair-cost" className="text-[9.5px] font-mono bg-amber-500/10 text-amber-600 dark:text-amber-400 px-2 py-0.5 rounded-md border border-amber-500/20 inline-block shadow-2xs">In: <span className="text-emerald-500 font-bold">$0.00</span> | Out: <span className="text-amber-500 font-bold">$0.00</span> <span className="text-slate-400 font-normal">/1M Tok</span></span>
                    </div>
                  </div>
                </div>
              </div>
              <div id="boardroom-slots-list" className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1 mt-2 custom-scrollbar">
              </div>
            </div>
          </div>
          <div id="boardroom-view-live" className={`h-full min-h-0 flex-col prof-panel-card p-3.5 bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-xs overflow-hidden${subTab === "live" ? " flex" : " hidden"}`}>
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)] shrink-0 gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse inline-block"></span>
                <h3 data-i18n="ui.boardroom.arena_title" className="text-xs font-bold uppercase tracking-wider font-mono text-[var(--foreground)]">LIVE-DEBATTEN-ARENA / TRANSKRIPT</h3>
                <span id="boardroom-live-pulse-badge" className="hidden px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold bg-rose-500/10 text-rose-500 border border-rose-500/20 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping"></span> <span data-i18n="ui.boardroom.live_streaming">LIVE STREAMING</span>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button data-i18n-title="ui.boardroom.pause_title" type="button" data-legacy-click="stopBoardroomDebate()" className="h-7 px-2.5 rounded-lg border border-rose-500/30 hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[11px] font-mono font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs" title="Laufende Debatte anhalten">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-square w-3 h-3 fill-current" data-lucide-rendered="square"><rect width={18} height={18} x="3" y="3" rx="2" /></svg> <span data-i18n="ui.boardroom.stop">Stopp</span>
                </button>
                <button data-i18n-title="ui.boardroom.copy_title" type="button" data-legacy-click="copyBoardroomTranscript()" className="h-7 px-2.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-[11px] font-mono flex items-center gap-1.5 transition cursor-pointer shadow-2xs" title="Transkript in Zwischenablage kopieren">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-copy w-3 h-3" data-lucide-rendered="copy"><rect width={14} height={14} x="8" y="8" rx="2" ry="2" /><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" /></svg> <span data-i18n="ui.boardroom.copy">Kopieren</span>
                </button>
                <button data-i18n-title="ui.boardroom.export_title" type="button" data-legacy-click="downloadBoardroomTranscript()" className="h-7 px-2.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-[11px] font-mono flex items-center gap-1.5 transition cursor-pointer shadow-2xs" title="Transkript als Markdown speichern">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-download w-3 h-3" data-lucide-rendered="download"><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></svg> <span data-i18n="ui.boardroom.export">Exportieren</span>
                </button>
                <button data-i18n-title="ui.boardroom.clear_title" type="button" data-legacy-click="clearBoardroomThread()" className="h-7 px-2.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-[11px] font-mono flex items-center gap-1.5 transition cursor-pointer shadow-2xs" title="Transkript leeren">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-trash-2 w-3 h-3" data-lucide-rendered="trash-2"><path d="M10 11v6" /><path d="M14 11v6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg> <span data-i18n="ui.boardroom.clear">Leeren</span>
                </button>
              </div>
            </div>
            <div id="boardroom-thread" className="flex-1 min-h-0 overflow-y-auto space-y-3 mt-2 pr-1 custom-scrollbar bg-[var(--background)] p-3 rounded-xl border border-[var(--border)] os-console">
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-[var(--muted-foreground)]">
                <div className="w-12 h-12 rounded-full bg-[var(--card)] border border-[var(--border)] shadow-xs flex items-center justify-center mb-3">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-message-square w-6 h-6 text-black dark:text-white" data-lucide-rendered="message-square"><path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" /></svg>
                </div>
                <p data-i18n="ui.boardroom.empty_title" className="text-xs font-bold text-[var(--foreground)]">Noch keine Boardroom-Debatte aktiv</p>
                <p data-i18n="ui.boardroom.empty_hint" className="text-[11px] text-[var(--muted-foreground)] mt-1 max-w-sm">Wähle im Tab "Debatte" die Methodik &amp; Agenten, formuliere die Aufgabe und klicke auf "Starten".</p>
              </div>
            </div>
          </div>
          <div id="boardroom-view-desk" className={`h-full min-h-0 flex-col overflow-hidden${subTab === "desk" ? " flex" : " hidden"}`}>
            <TradingDeskMount />
          </div>
        </div>
        <div id="boardroom-live-dialog-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="boardroom-live-dialog-modal-heading-pmlbg">
          <div className="w-full max-w-3xl h-[85vh] bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-3.5 border-b border-[var(--border)] bg-[var(--secondary)] shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <div className="min-w-0">
                  <h4 data-i18n="ui.boardroom.live_running" className="text-xs font-bold font-mono text-[var(--foreground)] uppercase tracking-wider truncate" id="boardroom-live-dialog-modal-heading-pmlbg">LIVE DEBATTE LÄUFT</h4>
                  <p id="boardroom-dialog-subtitle" className="text-[10px] text-[var(--muted-foreground)] truncate max-w-md">Aufgabenstellung...</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button data-i18n-title="ui.boardroom.live_view_title" type="button" data-legacy-click="openLiveTabFromModal()" className="px-2.5 py-1 rounded-lg bg-indigo-500 text-white font-mono text-[11px] font-bold hover:bg-indigo-600 transition flex items-center gap-1 shadow-xs cursor-pointer" title="In Vollansicht der Live-Arena wechseln">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-maximize-2 w-3 h-3" data-lucide-rendered="maximize-2"><path d="M15 3h6v6" /><path d="m21 3-7 7" /><path d="m3 21 7-7" /><path d="M9 21H3v-6" /></svg> <span data-i18n="ui.boardroom.goto_live">Zur Live-Debatte wechseln</span>
                </button>
                <button type="button" data-legacy-click="closeBoardroomLiveModal()" className="w-7 h-7 rounded-lg border border-[var(--border)] hover:bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center cursor-pointer transition" aria-label="Close">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                </button>
              </div>
            </div>
            <div id="boardroom-dialog-thread" className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 custom-scrollbar bg-[var(--background)]">
            </div>
            <div className="p-3 border-t border-[var(--border)] bg-[var(--secondary)] flex items-center justify-between shrink-0">
              <span id="boardroom-dialog-status-text" className="text-[11px] font-mono text-[var(--muted-foreground)] font-medium">Debatte läuft...</span>
              <div className="flex items-center gap-2">
                <button data-i18n="ui.boardroom.stop" type="button" data-legacy-click="stopBoardroomDebate()" className="px-3 py-1 rounded-lg border border-rose-500/40 text-rose-500 hover:bg-rose-500/10 text-xs font-mono font-bold cursor-pointer transition">Stopp</button>
                <button data-i18n="ui.boardroom.background" type="button" data-legacy-click="closeBoardroomLiveModal()" className="px-3 py-1 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs font-mono font-bold hover:bg-[var(--secondary)] cursor-pointer transition">Im Hintergrund laufen lassen</button>
              </div>
            </div>
          </div>
        </div>
        <div id="boardroom-detail-modal" role="dialog" aria-modal="true" className="hidden fixed inset-0 flex items-center justify-center p-4 archon-modal-layer archon-modal-shade" aria-hidden="true" aria-labelledby="boardroom-detail-modal-heading-687r7">
          <div className="w-full max-w-2xl max-h-[85vh] bg-[var(--card)] border border-[var(--border)] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between p-4 border-b border-[var(--border)] bg-[var(--secondary)] shrink-0">
              <div>
                <h4 data-i18n="ui.boardroom.detail_title" className="text-sm font-bold font-mono text-[var(--foreground)] uppercase tracking-wider" id="boardroom-detail-modal-heading-687r7">DEBATTEN-DETAILS &amp; ERGEBNIS</h4>
                <p id="boardroom-detail-meta" className="text-[10px] text-[var(--muted-foreground)] font-mono mt-0.5">Datum · Framework · Runden</p>
              </div>
              <button type="button" data-legacy-click="closeBoardroomDetailModal()" className="w-7 h-7 rounded-lg border border-[var(--border)] hover:bg-[var(--card)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] flex items-center justify-center cursor-pointer transition" aria-label="Close">
                <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-x w-4 h-4" data-lucide-rendered="x"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 custom-scrollbar">
              <div className="space-y-1.5">
                <label data-i18n="ui.boardroom.detail_task" className="text-[10px] font-mono uppercase font-bold text-[var(--muted-foreground)]">Aufgabenstellung &amp; Kontext</label>
                <div id="boardroom-detail-task" className="p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] text-xs text-[var(--foreground)] leading-relaxed font-sans whitespace-pre-wrap font-medium">
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase font-bold text-amber-500 flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-award w-3.5 h-3.5" data-lucide-rendered="award"><path d="m15.477 12.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526" /><circle cx="12" cy="8" r="6" /></svg> <span data-i18n="ui.boardroom.detail_synthesis">Finale Synthese &amp; Konsens-Ergebnis</span>
                </label>
                <div id="boardroom-detail-synthesis" className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 text-xs text-[var(--foreground)] leading-relaxed font-sans whitespace-pre-wrap font-medium">
                </div>
              </div>
            </div>
            <div className="p-3.5 border-t border-[var(--border)] bg-[var(--secondary)] flex items-center justify-between shrink-0">
              <span data-i18n="ui.boardroom.archive_note" className="text-[10px] font-mono text-[var(--muted-foreground)]">Vollständiger Dialogverlauf archiviert</span>
              <div className="flex items-center gap-2">
                <button data-i18n-title="ui.boardroom.export_debate_title" type="button" data-legacy-click="exportCurrentViewingDebate()" className="px-3.5 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition" title="Debatte als Markdown herunterladen">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-download w-3.5 h-3.5" data-lucide-rendered="download"><path d="M12 15V3" /><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m7 10 5 5 5-5" /></svg> <span data-i18n="ui.boardroom.export">Exportieren</span>
                </button>
                <button type="button" data-legacy-click="openTranscriptFromDetailModal()" className="px-3.5 py-1.5 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 text-xs font-mono font-bold hover:opacity-90 transition flex items-center gap-1.5 shadow-xs cursor-pointer">
                  <svg xmlns="http://www.w3.org/2000/svg" width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" className="lucide lucide-file-text w-3.5 h-3.5" data-lucide-rendered="file-text"><path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><path d="M14 2v5a1 1 0 0 0 1 1h5" /><path d="M10 9H8" /><path d="M16 13H8" /><path d="M16 17H8" /></svg> <span data-i18n="ui.boardroom.view_transcript">Vollständiges Transkript ansehen</span>
                </button>
                <button data-i18n="ui.common.close" type="button" data-legacy-click="closeBoardroomDetailModal()" className="px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-xs font-mono font-bold cursor-pointer transition">Schließen</button>
              </div>
            </div>
          </div>
        </div>
</div>
    </>
  );
}
