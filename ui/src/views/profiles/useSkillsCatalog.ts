/**
 * useSkillsCatalog — Skill-Katalog + Inspektor des Fähigkeiten-Tabs (Paket 5a).
 *
 * `GET /api/hermes/skills` (fail-closed leerer Index → `[]`, kein
 * Fake-Katalog) und `GET /api/hermes/skills/{id}` — deklarierte Skills
 * ohne `SKILL.md` antworten 404 `skill_not_wired`: der Inspektor zeigt
 * den ehrlichen Text statt einer erfundenen Spezifikation (Spec §2.4/§3.7).
 * Die Zuweisung selbst läuft über `useAgentProfiles.assignSkill`
 * (`POST /api/marketplace/skills/assign`).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { describeError, isAbort, type ProfileError } from "@/views/profiles/errors";
import { SKILLS_API, skillDetailApi } from "@/views/profiles/shared";

export interface SkillDef {
  id: string;
  name?: string;
  category?: string;
  description?: string;
  tags?: string[];
  filePath?: string;
  content?: string;
  hasOriginalBackup?: boolean;
}

function toSkillDef(raw: unknown): SkillDef | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !r.id) return null;
  return {
    id: r.id,
    name: typeof r.name === "string" ? r.name : undefined,
    category: typeof r.category === "string" ? r.category : undefined,
    description: typeof r.description === "string" ? r.description : undefined,
    tags: Array.isArray(r.tags) ? r.tags.filter((x): x is string => typeof x === "string") : undefined,
    filePath: typeof r.file_path === "string" ? r.file_path : undefined,
    content: typeof r.content === "string" ? r.content : undefined,
    hasOriginalBackup: r.has_original_backup === true,
  };
}

export function useSkillsCatalog() {
  const [skills, setSkills] = useState<SkillDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ProfileError | null>(null);
  const [detail, setDetail] = useState<SkillDef | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailNotWired, setDetailNotWired] = useState(false);
  const [detailError, setDetailError] = useState<ProfileError | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const raw = await apiFetch<unknown>(SKILLS_API, { timeoutMs: 30_000 });
      if (!aliveRef.current) return;
      const list = Array.isArray(raw) ? raw : [];
      setSkills(list.map(toSkillDef).filter((s): s is SkillDef => s !== null));
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return;
      setError(describeError(e));
      setSkills([]);
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const loadDetail = useCallback(async (skillId: string) => {
    setDetailLoading(true);
    setDetailError(null);
    setDetailNotWired(false);
    try {
      const raw = await apiFetch<unknown>(skillDetailApi(skillId), { timeoutMs: 30_000 });
      if (!aliveRef.current) return;
      setDetail(toSkillDef(raw));
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return;
      const described = describeError(e);
      // 404 skill_not_wired: deklariert, aber keine SKILL.md — ehrlich zeigen.
      if (described.status === 404 || described.code === "skill_not_wired") {
        setDetailNotWired(true);
        setDetail(null);
      } else {
        setDetailError(described);
      }
    } finally {
      if (aliveRef.current) setDetailLoading(false);
    }
  }, []);

  /** Speichert den Skill oder holt das Original zurück; Fehler stehen danach in `detailError`. */
  const write = useCallback(
    async (skillId: string, draft: Pick<SkillDef, "name" | "category" | "tags" | "description" | "content"> | null): Promise<boolean> => {
      setDetailError(null);
      try {
        await apiFetch(draft ? skillDetailApi(skillId) : `${skillDetailApi(skillId)}/reset`, {
          method: "POST",
          body: draft ?? undefined,
          timeoutMs: 30_000,
        });
        await Promise.all([reload(), loadDetail(skillId)]);
        return true;
      } catch (e) {
        if (aliveRef.current && !isAbort(e)) setDetailError(describeError(e));
        return false;
      }
    },
    [loadDetail, reload],
  );

  return { write, skills, loading, error, reload, detail, detailLoading, detailNotWired, detailError, loadDetail };
}

export type SkillsCatalogController = ReturnType<typeof useSkillsCatalog>;
