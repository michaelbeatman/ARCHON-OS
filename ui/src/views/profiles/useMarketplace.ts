/**
 * useMarketplace — Marktplatz-Lesen + Recruit (Paket 5c, Spec §2.7).
 *
 * Endpunkte (`archon/routers/marketplace.py`, alle echt):
 *   GET  /api/marketplace/sources            → [{id,name}]
 *   GET  /api/marketplace/templates?source&search&category → [{id,name,…}]
 *   GET  /api/marketplace/template?source&id → Detail inkl. system_prompt
 *   GET  /api/marketplace/skills/sources     → [{id,name}]
 *   GET  /api/marketplace/skills?source&search&category → [{id,name,…}]
 *   GET  /api/marketplace/skill?source&id     → Detail inkl. code_preview
 *   POST /api/marketplace/recruit {source,template_id,name?} (Admin)
 *
 * Recruit-Grenze (Backend-Security-Guard): Neue Profile scheitern am
 * Negative-Scope-Guard mit 422 `negative_scope_required` — das bleibt
 * UI-seitig ehrlich als Hinweis stehen, der Guard wird hier NICHT
 * umgebaut. 503 `not_configured` (Backend nicht importierbar) wird als
 * Banner-Zustand geführt.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { describeError, isAbort, type ProfileError } from "@/views/profiles/errors";

export interface MarketSource {
  id: string;
  name?: string;
}

export interface MarketItem {
  id: string;
  name?: string;
  category?: string;
  description?: string;
  systemPrompt?: string;
  codePreview?: string;
  skills?: string[];
  [key: string]: unknown;
}

const BASE = "/api/marketplace";

function toSources(raw: unknown): MarketSource[] {
  if (!Array.isArray(raw)) return [];
  const out: MarketSource[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const rec = r as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id : typeof rec.source === "string" ? rec.source : "";
    if (id) out.push({ id, name: typeof rec.name === "string" ? rec.name : id });
  }
  return out;
}

function toItems(raw: unknown): MarketItem[] {
  if (!Array.isArray(raw)) return [];
  const out: MarketItem[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const rec = r as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id : "";
    if (!id) continue;
    out.push({
      ...rec,
      id,
      name: typeof rec.name === "string" ? rec.name : undefined,
      category: typeof rec.category === "string" ? rec.category : undefined,
      description: typeof rec.description === "string" ? rec.description : undefined,
      systemPrompt: typeof rec.system_prompt === "string" ? rec.system_prompt : undefined,
      codePreview: typeof rec.code_preview === "string" ? rec.code_preview : undefined,
      skills: Array.isArray(rec.skills) ? (rec.skills as string[]) : undefined,
    } as MarketItem);
  }
  return out;
}

export function useMarketplace() {
  const [templateSources, setTemplateSources] = useState<MarketSource[]>([]);
  const [skillSources, setSkillSources] = useState<MarketSource[]>([]);
  const [templates, setTemplates] = useState<MarketItem[]>([]);
  const [skills, setSkills] = useState<MarketItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ProfileError | null>(null);
  const [notConfigured, setNotConfigured] = useState(false);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const loadSources = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotConfigured(false);
    try {
      const [tpl, skl] = await Promise.all([
        apiFetch<unknown>(`${BASE}/sources`, { timeoutMs: 15_000 }),
        apiFetch<unknown>(`${BASE}/skills/sources`, { timeoutMs: 15_000 }),
      ]);
      if (!aliveRef.current) return;
      setTemplateSources(toSources(tpl));
      setSkillSources(toSources(skl));
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return;
      const described = describeError(e);
      if (described.status === 503 || described.code === "not_configured") setNotConfigured(true);
      else setError(described);
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, []);

  const loadTemplates = useCallback(async (source: string, search: string) => {
    try {
      const q = new URLSearchParams({ source });
      if (search.trim()) q.set("search", search.trim());
      const raw = await apiFetch<unknown>(`${BASE}/templates?${q.toString()}`, { timeoutMs: 20_000 });
      if (!aliveRef.current) return;
      setTemplates(toItems(raw));
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return;
      const described = describeError(e);
      if (described.status === 503) setNotConfigured(true);
      else setError(described);
      setTemplates([]);
    }
  }, []);

  const loadSkills = useCallback(async (source: string, search: string) => {
    try {
      const q = new URLSearchParams({ source });
      if (search.trim()) q.set("search", search.trim());
      const raw = await apiFetch<unknown>(`${BASE}/skills?${q.toString()}`, { timeoutMs: 20_000 });
      if (!aliveRef.current) return;
      setSkills(toItems(raw));
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return;
      const described = describeError(e);
      if (described.status === 503) setNotConfigured(true);
      else setError(described);
      setSkills([]);
    }
  }, []);

  const loadTemplateDetail = useCallback(async (source: string, id: string): Promise<MarketItem | null> => {
    try {
      const raw = await apiFetch<Record<string, unknown>>(
        `${BASE}/template?source=${encodeURIComponent(source)}&id=${encodeURIComponent(id)}`,
        { timeoutMs: 20_000 },
      );
      if (!aliveRef.current || !raw) return null;
      return {
        ...(raw as MarketItem),
        id: typeof raw.id === "string" ? raw.id : id,
        systemPrompt: typeof raw.system_prompt === "string" ? raw.system_prompt : undefined,
      };
    } catch {
      return null;
    }
  }, []);

  const loadSkillDetail = useCallback(async (source: string, id: string): Promise<MarketItem | null> => {
    try {
      const raw = await apiFetch<Record<string, unknown>>(
        `${BASE}/skill?source=${encodeURIComponent(source)}&id=${encodeURIComponent(id)}`,
        { timeoutMs: 20_000 },
      );
      if (!aliveRef.current || !raw) return null;
      return {
        ...(raw as MarketItem),
        id: typeof raw.id === "string" ? raw.id : id,
        codePreview: typeof raw.code_preview === "string" ? raw.code_preview : undefined,
      };
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void loadSources();
  }, [loadSources]);

  return {
    templateSources,
    skillSources,
    templates,
    skills,
    loading,
    error,
    notConfigured,
    loadSources,
    loadTemplates,
    loadSkills,
    loadTemplateDetail,
    loadSkillDetail,
    clearError: () => setError(null),
  };
}

export type MarketplaceController = ReturnType<typeof useMarketplace>;
