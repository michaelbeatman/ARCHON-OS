import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch, type WatchdogFinding } from "@/lib/api";
import { WATCHDOG_BASE } from "@/views/watchdog/shared";

export interface Digest {
  title_de?: string;
  summary?: string;
}

export interface SummaryState {
  loading: boolean;
  error: string | null;
}

interface Answer {
  ok?: boolean;
  error?: string;
}

const pick = (f: WatchdogFinding) => ({ id: f.id ?? "", title: (f.title ?? "").slice(0, 600), link: f.link ?? "" });

/** Deutsche Titel für die Liste und die Kurzfassung zum gewählten Fund. */
export function useDigest(findings: WatchdogFinding[], selected: WatchdogFinding | null) {
  const [digests, setDigests] = useState<Record<string, Digest>>({});
  const [summary, setSummary] = useState<SummaryState>({ loading: false, error: null });
  const asked = useRef("");

  useEffect(() => {
    const items = findings.filter((f) => f.id).map(pick);
    const key = items.map((i) => i.id).join(",");
    if (!key || asked.current === key) return;
    asked.current = key;
    apiFetch<Answer & { items?: Record<string, Digest> }>(`${WATCHDOG_BASE}/titles`, { method: "POST", body: { findings: items } })
      .then((res) => setDigests((prev) => ({ ...res?.items, ...prev })))
      // Ohne Übersetzung bleiben die Originaltitel stehen; den Grund nennt die Kurzfassung.
      .catch(() => undefined);
  }, [findings]);

  const load = useCallback(async (finding: WatchdogFinding, isCurrent: () => boolean) => {
    setSummary({ loading: true, error: null });
    try {
      const res = await apiFetch<Answer & Digest>(`${WATCHDOG_BASE}/summary`, { method: "POST", body: pick(finding) });
      if (res?.ok) setDigests((prev) => ({ ...prev, [finding.id ?? ""]: res }));
      if (isCurrent()) setSummary({ loading: false, error: res?.ok ? null : (res?.error ?? "Keine Kurzfassung erhalten.") });
    } catch {
      if (isCurrent()) setSummary({ loading: false, error: "Die Kurzfassung ließ sich nicht abrufen." });
    }
  }, []);

  const selectedId = selected?.id ?? "";
  const known = Boolean(digests[selectedId]?.summary);
  useEffect(() => {
    let current = true;
    setSummary({ loading: false, error: null });
    if (selected?.id && !known) void load(selected, () => current);
    return () => {
      current = false;
    };
    // Nur beim Wechsel des Funds neu fragen, nicht bei jedem neuen Objekt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, load]);

  return { digests, summary, retry: () => selected && void load(selected, () => true) };
}
