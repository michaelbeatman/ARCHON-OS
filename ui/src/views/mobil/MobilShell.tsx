import { useCallback, useEffect, useRef, useState } from "react";
import { Activity, Inbox, Menu, Mic, Plus } from "lucide-react";
import type { AttentionItem, ForYouGate, UploadMeta } from "@/lib/api/forYou";
import {
  approveWaitingItem,
  askQuestionOnItem,
  commissionAgent,
  ContentChangedError,
  deletePushDevice,
  formatClockDe,
  loadJarvisStatus,
  loadMobilDashboard,
  loadMobilGateDetail,
  loadPasskeyStatus,
  loadPushStatus,
  logoutDevice,
  MobilOfflineError,
  openPendingItem,
  rejectWaitingItem,
  saveJarvisConfig,
  savePushPreferences,
  sendPushTest,
  stopAgent,
  stopAllAgents,
  subscribePushDevice,
  type JarvisConfigUpdate,
  type JarvisStatusResponse,
  type JarvisSuggestedAction,
  type MobilBudgetSummary,
  type MobilDashboardData,
  type MobilDecisionReceipt,
  type MobilPasskeyStatus,
  type MobilPushCategories,
  type MobilPushStatusResponse,
  type MobilRunningItem,
  type MobilWaitingItem,
} from "@/lib/mobil/aktionen";
import { readAndClearSharedPayload, type SharedHandoffPayload } from "@/lib/mobil/shareHandoff";
import { BelegScreen } from "./BelegScreen";
import { FreigabeScreen } from "./FreigabeScreen";
import { JarvisScreen } from "./JarvisScreen";
import { JetztScreen } from "./JetztScreen";
import { LaeuftScreen } from "./LaeuftScreen";
import { MehrScreen } from "./MehrScreen";
import { SendenScreen } from "./SendenScreen";
import { VideoAbnahmeScreen } from "./VideoAbnahmeScreen";
import "./mobil.css";

type MobilTab = "jetzt" | "laeuft" | "jarvis" | "senden" | "mehr";
type MobilScreen = MobilTab | "freigabe" | "video" | "beleg";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
}

interface MobilShellProps {
  authState: "checking" | "authenticated" | "unauthenticated";
  onOpenLogin: () => void;
  onLoggedOut: () => void;
}

const EMPTY_BUDGET: MobilBudgetSummary = {
  spentEur: null,
  limitEur: null,
  label: "Tagesbudget nicht angegeben",
};

export function MobilShell({ authState, onOpenLogin, onLoggedOut }: MobilShellProps) {
  const [screen, setScreen] = useState<MobilScreen>(() => {
    if (typeof window === "undefined") return "jetzt";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "senden" || tab === "laeuft" || tab === "jarvis" || tab === "mehr") {
      return tab;
    }
    return "jetzt";
  });
  const [sharedPayload, setSharedPayload] = useState<SharedHandoffPayload | null>(null);
  const [waiting, setWaiting] = useState<MobilWaitingItem[]>([]);
  const [attention, setAttention] = useState<AttentionItem[] | null>([]);
  const [running, setRunning] = useState<MobilRunningItem[]>([]);
  const [budget, setBudget] = useState<MobilBudgetSummary>(EMPTY_BUDGET);
  const [people, setPeople] = useState<MobilDashboardData["people"]>({});
  const [finished, setFinished] = useState<MobilDashboardData["finished"]>([]);
  const [passkeyStatus, setPasskeyStatus] = useState<MobilPasskeyStatus>({
    enabled: false,
    hasCredentials: false,
    count: 0,
  });
  const [jarvisStatus, setJarvisStatus] = useState<JarvisStatusResponse | null>(null);
  const [pushStatus, setPushStatus] = useState<MobilPushStatusResponse | null>(null);
  const pendingDeepLinkRef = useRef<string | null>(
    typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("task") : null,
  );

  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine === false : false,
  );
  const [offlineSince, setOfflineSince] = useState<Date | null>(() =>
    typeof navigator !== "undefined" && navigator.onLine === false ? new Date() : null,
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedItem, setSelectedItem] = useState<MobilWaitingItem | null>(null);
  const [gateDetail, setGateDetail] = useState<ForYouGate | null>(null);
  const [loadingGate, setLoadingGate] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [stopBusyId, setStopBusyId] = useState<string | null>(null);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [receipt, setReceipt] = useState<MobilDecisionReceipt | null>(null);

  const installPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [canInstallPwa, setCanInstallPwa] = useState(false);

  const markOffline = useCallback(() => {
    setOffline(true);
    setOfflineSince((prev) => prev ?? new Date());
  }, []);

  const refresh = useCallback(async (): Promise<MobilDashboardData | null> => {
    if (authState === "unauthenticated") {
      setLoading(false);
      return null;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      markOffline();
      setLoading(false);
      return null;
    }
    try {
      const [dash, pk, jv, ps] = await Promise.all([
        loadMobilDashboard(),
        loadPasskeyStatus(),
        loadJarvisStatus(),
        loadPushStatus(),
      ]);
      setWaiting(dash.waiting);
      setAttention(dash.attention);
      setRunning(dash.running);
      setBudget(dash.budget);
      setPeople(dash.people);
      setFinished(dash.finished);
      setPasskeyStatus(pk);
      if (jv) setJarvisStatus(jv);
      if (ps) setPushStatus(ps);
      setLastSyncedAt(dash.fetchedAt);
      setOffline(false);
      setOfflineSince(null);
      setErrorMsg(null);
      return dash;
    } catch (err) {
      if (err instanceof MobilOfflineError) {
        markOffline();
      } else {
        setErrorMsg(err instanceof Error ? err.message : "Daten konnten nicht geladen werden.");
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [authState, markOffline]);

  // Service Worker fuer die App-Huelle registrieren (nur unter /app/mobil)
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/app/sw-mobil.js", { scope: "/app/" }).catch(() => {
      /* In unsicheren Kontexten oder Tests ohne SW still ignorieren */
    });
  }, []);

  // Share-Target-Uebergabe (?tab=senden&shared=1) einmalig aus IndexedDB lesen
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("shared") !== "1") return;
    setScreen("senden");
    void readAndClearSharedPayload().then((payload) => {
      if (payload) setSharedPayload(payload);
    });
    params.delete("shared");
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
    window.history.replaceState(null, "", nextUrl);
  }, []);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      installPromptRef.current = e as BeforeInstallPromptEvent;
      setCanInstallPwa(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  useEffect(() => {
    const onOffline = () => markOffline();
    const onOnline = () => {
      setOffline(false);
      setOfflineSince(null);
      void refresh();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [markOffline, refresh]);

  useEffect(() => {
    if (authState === "checking") return;
    void refresh();
    const iv = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 15_000);
    return () => window.clearInterval(iv);
  }, [authState, refresh]);

  // Deep-Link ?task=<id> aus Push-Meldungen einmalig oeffnen
  useEffect(() => {
    const wanted = (pendingDeepLinkRef.current || "").trim();
    if (!wanted || waiting.length === 0) return;
    const match = waiting.find(
      (w) => w.taskId === wanted || w.requestId === wanted || w.id === wanted,
    );
    if (!match) return;
    pendingDeepLinkRef.current = null;
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      params.delete("task");
      params.delete("action");
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
      window.history.replaceState(null, "", nextUrl);
    }
    setErrorMsg(null);
    setGateDetail(null);
    openPendingItem(match, ({ screen: targetScreen, item: targetItem }) => {
      setSelectedItem(targetItem);
      setScreen(targetScreen);
      if (targetItem.sourceKind === "for_you" && targetItem.taskId && targetItem.forYouItem?.source === "workflow") {
        setLoadingGate(true);
        void loadMobilGateDetail(targetItem.taskId)
          .then((g) => setGateDetail(g))
          .catch(() => {})
          .finally(() => setLoadingGate(false));
      }
    });
  }, [waiting]);

  const handleOpenItem = useCallback((item: MobilWaitingItem) => {
    setErrorMsg(null);
    setGateDetail(null);
    openPendingItem(item, ({ screen: targetScreen, item: targetItem }) => {
      setSelectedItem(targetItem);
      setScreen(targetScreen);
      if (targetItem.sourceKind === "for_you" && targetItem.taskId && targetItem.forYouItem?.source === "workflow") {
        setLoadingGate(true);
        void loadMobilGateDetail(targetItem.taskId)
          .then((g) => setGateDetail(g))
          .catch((err) => {
            if (err instanceof MobilOfflineError) markOffline();
            else setErrorMsg(err instanceof Error ? err.message : "Details konnten nicht geladen werden.");
          })
          .finally(() => setLoadingGate(false));
      }
    });
  }, [markOffline]);

  const handleApprove = useCallback(
    async (uploadMeta?: UploadMeta | null) => {
      if (!selectedItem || offline) return;
      setActionBusy(true);
      setErrorMsg(null);
      try {
        const res = await approveWaitingItem(selectedItem, { uploadMeta, gate: gateDetail });
        setReceipt(res);
        setWaiting((prev) => prev.filter((w) => w.id !== selectedItem.id));
        setScreen("beleg");
        void refresh();
      } catch (err) {
        if (err instanceof MobilOfflineError) {
          markOffline();
          setErrorMsg(err.message);
        } else if (err instanceof ContentChangedError) {
          setErrorMsg(err.message);
          const dash = await refresh();
          const updated = dash?.waiting.find((w) => w.id === selectedItem.id);
          if (updated) setSelectedItem(updated);
        } else {
          setErrorMsg(err instanceof Error ? err.message : "Freigabe fehlgeschlagen.");
        }
      } finally {
        setActionBusy(false);
      }
    },
    [selectedItem, offline, gateDetail, refresh, markOffline, waiting],
  );

  // Direkt von der Startseite freigeben (Passkey wird wie im Detail verlangt).
  const handleQuickApprove = useCallback(
    async (item: MobilWaitingItem) => {
      if (offline) return;
      setActionBusy(true);
      setErrorMsg(null);
      try {
        const res = await approveWaitingItem(item, {});
        setReceipt(res);
        setSelectedItem(item);
        setWaiting((prev) => prev.filter((w) => w.id !== item.id));
        setScreen("beleg");
        void refresh();
      } catch (err) {
        if (err instanceof MobilOfflineError) markOffline();
        setErrorMsg(err instanceof Error ? err.message : "Freigabe fehlgeschlagen.");
        if (err instanceof ContentChangedError) void refresh();
      } finally {
        setActionBusy(false);
      }
    },
    [offline, refresh, markOffline],
  );

  const handleReject = useCallback(
    async (reason: string) => {
      if (!selectedItem || offline) return;
      setActionBusy(true);
      setErrorMsg(null);
      try {
        const res = await rejectWaitingItem(selectedItem, reason);
        setReceipt(res);
        setWaiting((prev) => prev.filter((w) => w.id !== selectedItem.id));
        setScreen("beleg");
        void refresh();
      } catch (err) {
        if (err instanceof MobilOfflineError) {
          markOffline();
        }
        setErrorMsg(err instanceof Error ? err.message : "Ablehnung fehlgeschlagen.");
      } finally {
        setActionBusy(false);
      }
    },
    [selectedItem, offline, refresh, markOffline],
  );

  const handleStopOne = useCallback(
    async (target: MobilRunningItem) => {
      if (offline) return;
      setStopBusyId(target.id);
      setErrorMsg(null);
      try {
        await stopAgent(target);
        await refresh();
      } catch (err) {
        if (err instanceof MobilOfflineError) markOffline();
        setErrorMsg(err instanceof Error ? err.message : "Beenden fehlgeschlagen.");
      } finally {
        setStopBusyId(null);
      }
    },
    [offline, refresh, markOffline],
  );

  const handleStopAll = useCallback(async () => {
    if (offline) return;
    setStopBusyId("__all__");
    setErrorMsg(null);
    try {
      await stopAllAgents(running);
      await refresh();
    } catch (err) {
      if (err instanceof MobilOfflineError) markOffline();
      setErrorMsg(err instanceof Error ? err.message : "Beenden fehlgeschlagen.");
    } finally {
      setStopBusyId(null);
    }
  }, [offline, running, refresh, markOffline]);

  const handleLogout = useCallback(async () => {
    setLogoutBusy(true);
    try {
      await logoutDevice();
      onLoggedOut();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Abmelden fehlgeschlagen.");
    } finally {
      setLogoutBusy(false);
    }
  }, [onLoggedOut]);

  const handleInstallPwa = useCallback(async () => {
    const promptEvt = installPromptRef.current;
    if (!promptEvt) return;
    await promptEvt.prompt();
    installPromptRef.current = null;
    setCanInstallPwa(false);
  }, []);

  const handleSaveJarvisConfig = useCallback(async (update: JarvisConfigUpdate) => {
    const updated = await saveJarvisConfig(update);
    setJarvisStatus(updated);
  }, []);

  const refreshPushStatus = useCallback(async () => {
    const ps = await loadPushStatus();
    if (ps) setPushStatus(ps);
  }, []);

  const handleEnablePush = useCallback(async () => {
    if (!pushStatus?.public_key) {
      throw new Error("Kein öffentlicher Push-Schlüssel verfügbar.");
    }
    await subscribePushDevice(pushStatus.public_key);
    await refreshPushStatus();
  }, [pushStatus, refreshPushStatus]);

  const handleTogglePushEnabled = useCallback(
    async (enabled: boolean) => {
      const updated = await savePushPreferences({ enabled });
      setPushStatus((prev) =>
        prev ? { ...prev, user_enabled: updated.enabled, enabled: prev.zero_egress_strict ? false : updated.enabled } : prev,
      );
    },
    [],
  );

  const handleTogglePushCategory = useCallback(
    async (key: keyof MobilPushCategories, on: boolean) => {
      const updated = await savePushPreferences({ categories: { [key]: on } });
      setPushStatus((prev) => (prev ? { ...prev, categories: updated.categories } : prev));
    },
    [],
  );

  const handleSendPushTest = useCallback(async () => {
    const res = await sendPushTest();
    if (res.blocked_zero_egress) {
      throw new Error("Strenger Datenschutz (zero_egress_strict) blockiert Testmeldungen.");
    }
    await refreshPushStatus();
  }, [refreshPushStatus]);

  const handleRemovePushDevice = useCallback(
    async (deviceId: string) => {
      const res = await deletePushDevice(deviceId);
      if (res.is_current) {
        onLoggedOut();
        return;
      }
      await refreshPushStatus();
    },
    [onLoggedOut, refreshPushStatus],
  );

  const handleJarvisAction = useCallback(
    async (action: JarvisSuggestedAction) => {
      setErrorMsg(null);
      if (action.action === "open_pending_item") {
        const wantedId = action.params.item_id || action.params.task_id || action.params.request_id || "";
        // Mit Kennung nie ersatzweise einen anderen Vorgang oeffnen.
        const match = wantedId
          ? waiting.find((w) => w.id === wantedId || w.taskId === wantedId || w.requestId === wantedId)
          : waiting[0];
        if (match) {
          handleOpenItem(match);
        } else {
          setScreen("jetzt");
          void refresh();
        }
        return;
      }
      if (action.action === "commission_agent") {
        const message = action.params.message || action.label || "Auftrag";
        const res = await commissionAgent({
          agentId: action.params.agent_id || "orchestrator",
          message,
          title: action.params.title || message,
        });
        setReceipt({
          outcome: "sent",
          isVideo: false,
          title: "Beauftragt",
          detail: res.taskId ? `Aufgabe ${res.taskId} angelegt.` : "Auftrag an Archon übergeben.",
        });
        setScreen("beleg");
        void refresh();
        return;
      }
      if (action.action === "stop_agent") {
        const aid = action.params.agent_id || "";
        const target = running.find((r) => r.agentId === aid && r.canStop) || running.find((r) => r.canStop);
        if (target) {
          await stopAgent(target);
          await refresh();
        }
        setScreen("laeuft");
        return;
      }
      if (action.action === "navigate") {
        const target = action.params.screen;
        if (target === "jetzt" || target === "laeuft" || target === "senden" || target === "mehr") {
          setScreen(target);
        }
      }
    },
    [handleOpenItem, refresh, running, waiting],
  );

  const showTabs = screen === "jetzt" || screen === "laeuft" || screen === "jarvis" || screen === "senden" || screen === "mehr";
  const tabs: Array<{ id: MobilTab; label: string; icon: typeof Inbox; badge?: number }> = [
    { id: "jetzt", label: "Jetzt", icon: Inbox, badge: waiting.length > 0 ? waiting.length : undefined },
    { id: "laeuft", label: "Läuft", icon: Activity },
    { id: "jarvis", label: "Jarvis", icon: Mic },
    { id: "senden", label: "Senden", icon: Plus },
    { id: "mehr", label: "Mehr", icon: Menu },
  ];

  const offlineBannerText = offlineSince
    ? `Archon ist seit ${formatClockDe(offlineSince).replace(" Uhr", "")} nicht erreichbar. Du siehst den letzten Stand. Freigeben geht erst wieder mit Verbindung.`
    : "Archon ist nicht erreichbar. Du siehst den letzten Stand. Freigeben geht erst wieder mit Verbindung.";

  return (
    <div className="archon-mobil-root" data-testid="archon-mobil-root">
      <div className="archon-mobil-frame">
        {offline && (
          <div
            role="status"
            style={{
              flex: "none",
              padding: "14px 20px",
              background: "var(--mobil-warnbg)",
              color: "var(--mobil-warn)",
              fontSize: 14,
              fontWeight: 500,
            }}
          >
            {offlineBannerText}
          </div>
        )}

        {authState === "unauthenticated" ? (
          <main
            className="archon-mobil-scroll"
            style={{ padding: "48px 20px 24px", display: "flex", flexDirection: "column", gap: 20, justifyContent: "center" }}
          >
            <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.15, fontWeight: 700 }}>Anmeldung nötig</h1>
            <p style={{ margin: 0, fontSize: 16, color: "var(--mobil-mid)" }}>
              Melde dich an, um offene Freigaben und laufende Agenten zu sehen.
            </p>
            <button
              type="button"
              onClick={onOpenLogin}
              style={{
                height: 56,
                border: 0,
                borderRadius: 14,
                background: "var(--mobil-btn)",
                color: "var(--mobil-btnfg)",
                fontSize: 17,
                fontWeight: 600,
              }}
            >
              Jetzt anmelden
            </button>
          </main>
        ) : (
          <>
            {screen === "jetzt" && (
              <JetztScreen
                waiting={waiting}
                attention={attention}
                running={running}
                loading={loading}
                offline={offline}
                lastSyncedAt={lastSyncedAt}
                errorMsg={errorMsg}
                onOpenItem={handleOpenItem}
                onRefresh={() => void refresh()}
                people={people}
                busy={actionBusy}
                onApprove={(it) => void handleQuickApprove(it)}
                onShowRunning={() => setScreen("laeuft")}
              />
            )}

            {screen === "freigabe" && selectedItem && (
              <FreigabeScreen
                item={selectedItem}
                gate={gateDetail}
                offline={offline}
                busy={actionBusy}
                errorMsg={errorMsg}
                onBack={() => {
                  setErrorMsg(null);
                  setScreen("jetzt");
                }}
                onApprove={() => void handleApprove()}
                onReject={(reason) => void handleReject(reason)}
                onAskQuestion={(txt) => askQuestionOnItem(selectedItem, txt)}
              />
            )}

            {screen === "video" && selectedItem && (
              <VideoAbnahmeScreen
                item={selectedItem}
                gate={gateDetail}
                loadingGate={loadingGate}
                offline={offline}
                busy={actionBusy}
                errorMsg={errorMsg}
                onBack={() => {
                  setErrorMsg(null);
                  setScreen("jetzt");
                }}
                onApprove={(meta) => void handleApprove(meta)}
                onRequestChanges={(reason) => void handleReject(reason)}
              />
            )}

            {screen === "beleg" && receipt && (
              <BelegScreen
                receipt={receipt}
                remainingCount={waiting.length}
                onDone={() => {
                  setReceipt(null);
                  setSelectedItem(null);
                  setScreen("jetzt");
                }}
              />
            )}

            {screen === "laeuft" && (
              <LaeuftScreen
                running={running}
                budget={budget}
                offline={offline}
                busyId={stopBusyId}
                errorMsg={errorMsg}
                waiting={waiting}
                finished={finished}
                onView={handleOpenItem}
                onStopOne={(it) => void handleStopOne(it)}
                onStopAll={() => void handleStopAll()}
              />
            )}

            {screen === "jarvis" && (
              <JarvisScreen
                offline={offline}
                jarvisStatus={jarvisStatus}
                onExecuteAction={handleJarvisAction}
                onToggleTts={(enabled) => handleSaveJarvisConfig({ tts_enabled: enabled })}
                onBudgetUpdated={() => {
                  void loadJarvisStatus().then((jv) => {
                    if (jv) setJarvisStatus(jv);
                  });
                }}
              />
            )}

            {screen === "senden" && (
              <SendenScreen
                offline={offline}
                initialShared={sharedPayload}
                onConsumeShared={() => setSharedPayload(null)}
                onSent={(nextReceipt) => {
                  setReceipt(nextReceipt);
                  setScreen("beleg");
                  void refresh();
                }}
              />
            )}

            {screen === "mehr" && (
              <MehrScreen
                offline={offline}
                passkeyStatus={passkeyStatus}
                jarvisStatus={jarvisStatus}
                pushStatus={pushStatus}
                canInstallPwa={canInstallPwa}
                logoutBusy={logoutBusy}
                onSaveJarvisConfig={handleSaveJarvisConfig}
                onEnablePush={handleEnablePush}
                onTogglePushEnabled={handleTogglePushEnabled}
                onTogglePushCategory={handleTogglePushCategory}
                onSendPushTest={handleSendPushTest}
                onRemovePushDevice={handleRemovePushDevice}
                onInstallPwa={() => void handleInstallPwa()}
                onLogout={() => void handleLogout()}
              />
            )}

            {showTabs && (
              <nav aria-label="Hauptbereiche" className="archon-mobil-tabbar">
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const active = screen === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-current={active ? "page" : undefined}
                      onClick={() => {
                        setErrorMsg(null);
                        setScreen(tab.id);
                      }}
                      style={{
                        position: "relative",
                        border: 0,
                        background: "none",
                        color: active ? "var(--mobil-red)" : "var(--mobil-mute)",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4,
                        fontSize: 12,
                        fontWeight: 500,
                      }}
                    >
                      <Icon size={24} aria-hidden="true" />
                      <span>{tab.label}</span>
                      {tab.badge !== undefined && (
                        <span
                          style={{
                            position: "absolute",
                            top: 8,
                            left: "calc(50% + 4px)",
                            minWidth: 20,
                            height: 20,
                            padding: "0 5px",
                            boxSizing: "border-box",
                            borderRadius: 10,
                            background: "var(--mobil-red)",
                            color: "#ffffff",
                            fontSize: 12,
                            fontWeight: 700,
                            lineHeight: "20px",
                            textAlign: "center",
                          }}
                        >
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
