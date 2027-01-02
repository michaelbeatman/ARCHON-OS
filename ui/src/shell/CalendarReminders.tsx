/** Meldet eigene Termine zur eingestellten Zeit, in Archon und als Mitteilung des Browsers. */

import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFetch, type CalendarEvent } from "@/lib/api";
import { goTo } from "@/lib/navigate";
import { startVisiblePolling } from "@/lib/polling";
import { dueReminders } from "@/lib/reminders";

const SEEN_KEY = "archon_calendar_reminded";

function readSeen(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    return Array.isArray(value) ? value.map(String) : [];
  } catch {
    return [];
  }
}

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function CalendarReminders({ enabled }: { enabled: boolean }) {
  const [shown, setShown] = useState<Array<{ key: string; title: string; time: string }>>([]);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const check = async () => {
      const now = new Date();
      // Erinnerungen reichen bis zu einem Tag voraus.
      const until = isoDay(new Date(now.getTime() + 2 * 86_400_000));
      const res = await apiFetch<{ events?: CalendarEvent[] }>(`/api/v1/calendar/events?start_date=${isoDay(now)}&end_date=${until}&source=custom`).catch(() => null);
      if (!alive || !res) return;
      const seen = readSeen();
      const due = dueReminders(res.events ?? [], now, new Set(seen));
      if (!due.length) return;
      localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, ...due.map((d) => d.key)].slice(-200)));
      setShown((list) => [...list, ...due]);
      if ("Notification" in window && Notification.permission === "granted") {
        for (const d of due) new Notification(d.title, { body: `Beginnt um ${d.time}`, tag: d.key });
      }
    };
    void check();
    const stop = startVisiblePolling(() => void check(), 60_000);
    return () => {
      alive = false;
      stop();
    };
  }, [enabled]);

  if (!shown.length) return null;
  const drop = (key: string) => setShown((list) => list.filter((item) => item.key !== key));
  const canAsk = "Notification" in window && Notification.permission === "default";
  return (
    <div role="status" className="fixed top-4 right-4 z-50 w-[320px] space-y-2">
      {shown.map((item) => (
        <div key={item.key} className="flex items-start gap-3 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3.5 text-[13px] shadow-lg">
          <Bell className="mt-0.5 h-4 w-4 shrink-0" />
          <button
            type="button"
            onClick={() => {
              drop(item.key);
              goTo("/app/operations?tab=calendar");
            }}
            className="min-w-0 flex-1 cursor-pointer text-left"
          >
            <span className="block truncate font-semibold">{item.title}</span>
            <span className="text-xs text-[var(--ds-text-muted)]">Beginnt um {item.time}</span>
          </button>
          <button type="button" aria-label="Erinnerung schließen" onClick={() => drop(item.key)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      {canAsk ? (
        <Button className="w-full" onClick={() => void Notification.requestPermission().then(() => setShown((list) => [...list]))}>
          Auch außerhalb von Archon erinnern
        </Button>
      ) : null}
    </div>
  );
}
