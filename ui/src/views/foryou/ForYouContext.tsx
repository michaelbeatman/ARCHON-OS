import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { fetchForYou, type ForYouItem, type ForYouOverview, type TopicOverview, type VideoUpload } from "@/lib/api/forYou";

const POLL_MS = 10_000;

interface ForYouState {
  /** `null`, solange noch nichts geladen wurde. */
  items: ForYouItem[] | null;
  /** Freigaben, hängende Aufgaben und letzte Entscheidungen aus derselben Antwort. */
  attention: ForYouOverview["attention"];
  approvals: NonNullable<ForYouOverview["approvals"]>;
  decided: NonNullable<ForYouOverview["decided"]>;
  /** Zuletzt abgenommene Videos mit ihrem YouTube-Stand. */
  uploads: VideoUpload[];
  /** Themenvorschläge des Tages und Wartegleis. */
  topics: TopicOverview | null;
  error: string;
  reload: () => Promise<void>;
  /** Direkt angesteuerte Aufgabe (Karten-ID); die Ansicht wählt sie aus. */
  openId: string | null;
  open: (item: ForYouItem) => void;
  showCard: (taskId: string) => void;
  close: () => void;
}

/** `?tab=…&task=…`: Direktlink aus der Dashboard-Kachel in eine Aufgabe. */
export function taskFromUrl(tab: "foryou" | "kanban"): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get("tab") === tab ? params.get("task") : null;
}

const ForYouContext = createContext<ForYouState>({
  items: null,
  attention: null,
  approvals: [],
  decided: [],
  uploads: [],
  topics: null,
  error: "",
  reload: async () => {},
  openId: null,
  open: () => {},
  showCard: () => {},
  close: () => {},
});

export const useForYou = () => useContext(ForYouContext);

export function ForYouProvider({
  onShowForYou,
  onShowCard,
  children,
}: {
  onShowForYou: () => void;
  /** Aufgaben ohne eigenes Werkzeug öffnen das bekannte Karten-Fenster im Kanban. */
  onShowCard: (taskId: string) => void;
  children: ReactNode;
}) {
  const [data, setData] = useState<ForYouOverview | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(() => taskFromUrl("foryou"));

  const reload = useCallback(async () => {
    try {
      setData(await fetchForYou());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Aufgaben konnten nicht geladen werden.");
    }
  }, []);

  useEffect(() => {
    void reload();
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload();
    }, POLL_MS);
    const onSync = () => void reload();
    window.addEventListener("archon:sync", onSync);
    window.addEventListener("archon:approvals-changed", onSync);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("archon:sync", onSync);
      window.removeEventListener("archon:approvals-changed", onSync);
    };
  }, [reload]);

  const open = useCallback(
    (item: ForYouItem) => {
      if (item.source === "card") {
        onShowCard(item.id);
        return;
      }
      setOpenId(item.id);
      onShowForYou();
    },
    [onShowCard, onShowForYou],
  );
  const close = useCallback(() => setOpenId(null), []);

  const value = useMemo<ForYouState>(
    () => ({
      items: data ? (data.items ?? []) : null,
      attention: data?.attention ?? null,
      approvals: data?.approvals ?? [],
      decided: data?.decided ?? [],
      uploads: data?.uploads ?? [],
      topics: data?.topics ?? null,
      error,
      reload,
      openId,
      open,
      showCard: onShowCard,
      close,
    }),
    [data, error, reload, openId, open, onShowCard, close],
  );
  return <ForYouContext.Provider value={value}>{children}</ForYouContext.Provider>;
}
