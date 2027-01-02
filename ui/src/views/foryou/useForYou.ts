import { useCallback, useEffect, useRef, useState } from "react";
import { fetchForYou, type ForYouItem } from "@/lib/api/forYou";
import { useLiveReload } from "@/lib/live";

/** Direkter Weg in die Aufgabe; Karten ohne eigenes Werkzeug öffnen im Kanban. */
export const taskUrl = (item: ForYouItem) =>
  `/app/operations?tab=${item.source === "card" ? "kanban" : "foryou"}&task=${encodeURIComponent(item.id)}`;

/** Offene Aufgaben für den Menschen, neu geladen, sobald sich etwas ändert. */
export function useForYou() {
  const [items, setItems] = useState<ForYouItem[] | null>(null);
  const [topics, setTopics] = useState(0);
  const [failed, setFailed] = useState(false);

  const alive = useRef(true);

  const load = useCallback(
    () =>
      fetchForYou()
        .then((res) => {
          if (!alive.current) return;
          setItems(res.items ?? []);
          setTopics(res.topics?.open.length ?? 0);
          setFailed(false);
        })
        .catch(() => {
          if (alive.current) setFailed(true);
        }),
    [],
  );
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);
  useLiveReload(load, ["approvals", "kanban"]);

  return { items, topics, failed };
}
