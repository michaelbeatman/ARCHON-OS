import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { fetchForYou, type ForYouItem, type TopicOverview, type VideoUpload } from "@/lib/api/forYou";

const POLL_MS = 10_000;

interface ForYouState {
  /** `null`, solange noch nichts geladen wurde. */
  items: ForYouItem[] | null;
  /** Zuletzt abgenommene Videos mit ihrem YouTube-Stand. */
  uploads: VideoUpload[];
  /** Themenvorschläge des Tages und Wartegleis. */
  topics: TopicOverview | null;
  error: string;
  reload: () => Promise<void>;
  /** Geöffneter Haltepunkt (Karten-ID) oder `null` für die Liste. */
  openId: string | null;
  open: (item: ForYouItem) => void;
  close: () => void;
}

/** `?tab=…&task=…`: Direktlink aus der Dashboard-Kachel in eine Aufgabe. */
export function taskFromUrl(tab: "foryou" | "kanban"): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get("tab") === tab ? params.get("task") : null;
}

const ForYouContext = createContext<ForYouState>({
  items: null,
  uploads: [],
  topics: null,
  error: "",
  reload: async () => {},
  openId: null,
  open: () => {},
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
  const [items, setItems] = useState<ForYouItem[] | null>(null);
  const [uploads, setUploads] = useState<VideoUpload[]>([]);
  const [topics, setTopics] = useState<TopicOverview | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(() => taskFromUrl("foryou"));

  const reload = useCallback(async () => {
    try {
      const res = await fetchForYou();
      setItems(res.items ?? []);
      setUploads(res.uploads ?? []);
      setTopics(res.topics ?? null);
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
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("archon:sync", onSync);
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

  const value = useMemo(
    () => ({ items, uploads, topics, error, reload, openId, open, close }),
    [items, uploads, topics, error, reload, openId, open, close],
  );
  return <ForYouContext.Provider value={value}>{children}</ForYouContext.Provider>;
}
