import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  apiFetch,
  type ContainerLogsResponse,
  type ContainerMetricsResponse,
  type HermesProfileSummary,
} from "@/lib/api";
import {
  AVAILABLE_CONTAINERS,
  ERROR_RE,
  POLL_INTERVAL_MS,
  WARN_RE,
  isSelectionInside,
  triggerBlobDownload,
  type LogLevel,
  type LogStreamSubTab,
} from "./shared";
import { buildLogsPullPath } from "./logStreamEndpoint";
import { useLiveLogStream } from "./useLiveLogStream";

export function useLogStream(subTab: LogStreamSubTab) {
  const [selectedContainer, setSelectedContainer] = useState<string>("ARCHON-OS");
  const [containerSearch, setContainerSearch] = useState<string>("");

  const [profiles, setProfiles] = useState<HermesProfileSummary[]>([]);
  const [profilesLoading, setProfilesLoading] = useState<boolean>(false);
  const [profilesError, setProfilesError] = useState<string | null>(null);
  const [selectedProfileId, setSelectedProfileId] = useState<string>("");
  const [profileSearch, setProfileSearch] = useState<string>("");

  const [rawLogs, setRawLogs] = useState<string>("");
  const [logsLoading, setLogsLoading] = useState<boolean>(false);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logLevel, setLogLevel] = useState<LogLevel>("ALL");
  const [logSearch, setLogSearch] = useState<string>("");
  const [tailCount, setTailCount] = useState<number>(250);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [autoScroll, setAutoScroll] = useState<boolean>(true);
  const [metrics, setMetrics] = useState<ContainerMetricsResponse | null>(null);
  const [copiedLineIndex, setCopiedLineIndex] = useState<number | null>(null);

  const terminalRef = useRef<HTMLDivElement | null>(null);

  /**
   * 01-01: Live-SSE gegen den echten Backend-Stream. Ergebnis wird direkt an
   * `rawLogs` angehaengt; faellt der Stream aus, uebernimmt das 2.5s-Polling
   * (unten) ohne Datenluecke, weil der naechste Poll den Vollstand liefert.
   */
  const appendLiveLine = useCallback((line: string) => {
    setRawLogs((prev) => (prev ? `${prev}\n${line}` : line));
    setLogsLoading(false);
  }, []);

  const buildLiveUrl = useCallback((): string | null => {
    if (subTab !== "containers" && subTab !== "profiles") return null;
    if (selectedContainer === "all") return null; // Multi-Stream wird gepollt
    return buildLogsPullPath(subTab, selectedContainer, selectedProfileId, tailCount);
  }, [subTab, selectedContainer, selectedProfileId, tailCount]);

  const liveStream = useLiveLogStream({
    enabled: !isPaused && (subTab === "containers" || subTab === "profiles"),
    selectionKey: `${subTab}:${selectedContainer}:${selectedProfileId}:${isPaused ? "p" : "r"}`,
    buildUrl: buildLiveUrl,
    onLine: appendLiveLine,
  });

  const fetchProfiles = useCallback(async (signal?: AbortSignal) => {
    setProfilesLoading(true);
    setProfilesError(null);
    try {
      const data = await apiFetch<HermesProfileSummary[]>("/api/hermes/profiles", { signal });
      const list = Array.isArray(data) ? data : [];
      setProfiles(list);
      setSelectedProfileId((prev) => prev || list[0]?.id || "default");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setProfilesError(err instanceof ApiError ? err.message : "Profile konnten nicht geladen werden.");
    } finally {
      setProfilesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab !== "profiles" || profiles.length > 0) return;
    const controller = new AbortController();
    void fetchProfiles(controller.signal);
    return () => controller.abort();
  }, [subTab, profiles.length, fetchProfiles]);

  const fetchLogsOnce = useCallback(
    async (signal?: AbortSignal) => {
      if (subTab !== "containers" && subTab !== "profiles") return;

      const url = buildLogsPullPath(subTab, selectedContainer, selectedProfileId, tailCount);

      try {
        const data = await apiFetch<ContainerLogsResponse>(url, { signal, timeoutMs: 12000 });
        setLogsError(null);
        if (!isSelectionInside(terminalRef.current)) {
          setRawLogs(data.logs ?? "");
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        const msg = err instanceof ApiError ? `HTTP ${err.status}: ${err.message}` : "Verbindungsfehler zum Log-Stream";
        setLogsError(msg);
      } finally {
        setLogsLoading(false);
      }

      if (subTab === "containers" && selectedContainer !== "all") {
        try {
          const met = await apiFetch<ContainerMetricsResponse>(
            `/api/v1/container/metrics?container_name=${encodeURIComponent(selectedContainer)}`,
            { signal, timeoutMs: 6000 },
          );
          setMetrics(met);
        } catch {
          setMetrics(null);
        }
      } else {
        setMetrics(null);
      }
    },
    [subTab, selectedContainer, selectedProfileId, tailCount],
  );

  useEffect(() => {
    if (subTab !== "containers" && subTab !== "profiles") return;
    if (isPaused) return;
    // 01-01: Im Live-Modus liefert SSE; Polling pausiert, damit kein Doppel-Fetch.
    if (liveStream.mode === "live") {
      setLogsLoading(false);
      return;
    }

    const controller = new AbortController();
    let timerId: number | null = null;
    let active = true;
    setLogsLoading(true);

    const loop = async () => {
      await fetchLogsOnce(controller.signal);
      if (active && !controller.signal.aborted) {
        timerId = window.setTimeout(loop, POLL_INTERVAL_MS);
      }
    };

    void loop();

    return () => {
      active = false;
      controller.abort();
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [subTab, isPaused, fetchLogsOnce, liveStream.mode]);

  /**
   * Live-Zeilen puffern unbegrenzt — bei Dauerstream waere das ein DOM-Killer.
   * Hier wird bei Ueberschreitung vorne abgeschnitten (Tail-Verhalten).
   */
  useEffect(() => {
    if (liveStream.mode !== "live") return;
    const MAX_LINES = 2500;
    setRawLogs((prev) => {
      if (!prev) return prev;
      const lines = prev.split("\n");
      if (lines.length <= MAX_LINES) return prev;
      return lines.slice(lines.length - MAX_LINES).join("\n");
    });
  }, [liveStream.mode, liveStream.received]);

  const filteredLines = useMemo(() => {
    const lines = rawLogs.split("\n");
    const q = logSearch.trim().toLowerCase();
    return lines.filter((line) => {
      if (!line.trim()) return false;
      if (logLevel === "ERROR" && !ERROR_RE.test(line)) return false;
      if (logLevel === "WARN" && !WARN_RE.test(line)) return false;
      if (q && !line.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [rawLogs, logLevel, logSearch]);

  useEffect(() => {
    if (!autoScroll) return;
    const el = terminalRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [filteredLines, autoScroll]);

  const handleTerminalScroll = useCallback(() => {
    const el = terminalRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (!nearBottom && autoScroll) setAutoScroll(false);
    else if (nearBottom && !autoScroll) setAutoScroll(true);
  }, [autoScroll]);

  const handleCopyLine = useCallback(async (line: string, index: number) => {
    try {
      await navigator.clipboard.writeText(line);
      setCopiedLineIndex(index);
      window.setTimeout(() => {
        setCopiedLineIndex((prev) => (prev === index ? null : prev));
      }, 1200);
    } catch {
      // Ignore clipboard permission denial
    }
  }, []);

  const handleDownloadLogs = useCallback(() => {
    if (!rawLogs) return;
    const targetName = subTab === "containers" ? selectedContainer : selectedProfileId || "agent";
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const blob = new Blob([rawLogs], { type: "text/plain;charset=utf-8" });
    triggerBlobDownload(blob, `archon_logs_${targetName}_${stamp}.log`);
  }, [rawLogs, subTab, selectedContainer, selectedProfileId]);

  const filteredContainers = useMemo(() => {
    const q = containerSearch.trim().toLowerCase();
    if (!q) return AVAILABLE_CONTAINERS;
    return AVAILABLE_CONTAINERS.filter(
      (c) => c.name.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q) || c.id.toLowerCase().includes(q),
    );
  }, [containerSearch]);

  const filteredProfiles = useMemo(() => {
    const q = profileSearch.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => `${p.id} ${p.name ?? ""} ${p.person_name ?? ""}`.toLowerCase().includes(q));
  }, [profiles, profileSearch]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === selectedProfileId) ?? null,
    [profiles, selectedProfileId],
  );

  const selectContainer = useCallback((id: string) => {
    setSelectedContainer(id);
    setRawLogs("");
    setLogsError(null);
  }, []);

  const selectProfile = useCallback((id: string) => {
    setSelectedProfileId(id);
    setRawLogs("");
    setLogsError(null);
  }, []);

  return {
    selectedContainer,
    containerSearch,
    setContainerSearch,
    filteredContainers,
    selectContainer,
    profiles,
    profilesLoading,
    profilesError,
    selectedProfileId,
    profileSearch,
    setProfileSearch,
    filteredProfiles,
    activeProfile,
    selectProfile,
    fetchProfiles,
    rawLogs,
    setRawLogs,
    logsLoading,
    logsError,
    logLevel,
    setLogLevel,
    logSearch,
    setLogSearch,
    tailCount,
    setTailCount,
    isPaused,
    setIsPaused,
    autoScroll,
    setAutoScroll,
    metrics,
    copiedLineIndex,
    terminalRef,
    filteredLines,
    fetchLogsOnce,
    handleTerminalScroll,
    handleCopyLine,
    handleDownloadLogs,
    /** 01-01: Live-Status fuer Badge + manuellen Reconnect. */
    liveMode: liveStream.mode,
    liveReason: liveStream.reason,
    liveReceived: liveStream.received,
    reconnectLive: liveStream.reconnect,
  };
}

export type LogStreamController = ReturnType<typeof useLogStream>;
