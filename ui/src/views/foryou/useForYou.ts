import { useEffect, useState } from "react";
import { fetchForYou, type ForYouItem } from "@/lib/api/forYou";

const POLL_MS = 15_000;

/** Direkter Weg in die Aufgabe; Karten ohne eigenes Werkzeug öffnen im Kanban. */
export const taskUrl = (item: ForYouItem) =>
  `/app/operations?tab=${item.source === "card" ? "kanban" : "foryou"}&task=${encodeURIComponent(item.id)}`;

/** Offene Aufgaben für den Menschen, alle 15 Sekunden frisch. */
export function useForYou() {
  const [items, setItems] = useState<ForYouItem[] | null>(null);
  const [topics, setTopics] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchForYou()
        .then((res) => {
          if (!alive) return;
          setItems(res.items ?? []);
          setTopics(res.topics?.open.length ?? 0);
          setFailed(false);
        })
        .catch(() => alive && setFailed(true));
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  return { items, topics, failed };
}
