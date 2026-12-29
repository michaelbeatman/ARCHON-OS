import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { debateCostUsd, type Seat } from "./decisions";

/* Ein typischer Beitrag: rund 2.000 Token Kontext, 800 Token Antwort. */
const PROMPT = "x".repeat(8000);
const known = new Map<string, number>();

export function useDebateCost(seats: ReadonlyArray<Seat>, chair: Seat, rounds: number): number | null {
  const [, setLoaded] = useState(0);
  const wanted = [...new Set([chair, ...seats].map((s) => s.model))].join("|");

  useEffect(() => {
    let alive = true;
    for (const model of wanted.split("|")) {
      if (known.has(model)) continue;
      apiFetch<{ estimated_cost_usd?: number }>("/api/router/estimate-cost", { method: "POST", body: { prompt: PROMPT, model: model || "deepseek/deepseek-chat", expected_output_tokens: 800 } })
        .then((data) => {
          if (typeof data.estimated_cost_usd !== "number") return;
          known.set(model, data.estimated_cost_usd);
          if (alive) setLoaded((n) => n + 1);
        })
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [wanted]);

  return debateCostUsd(seats, chair, rounds, (model) => known.get(model));
}
