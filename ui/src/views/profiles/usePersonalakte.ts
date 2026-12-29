/**
 * usePersonalakte — Personalakte + Scorecard + Operator-Notes (Paket 5a).
 *
 * Backend-Verträge (§2.2/§2.8):
 * - `GET /api/v1/hr/personalakte/{id}` ist IMMER 200 — `status:"not_found"`
 *   mit Platzhalter-Markdown ist kein Fehler.
 * - `POST /api/v1/hr/personalakte/{id}` schreibt ungeprüft (kein
 *   Empty-Guard im Backend) → der Guard lebt hier im Client: leerer
 *   (getrimmter) Text blockiert das Speichern lokal, BEVOR ein Request
 *   rausgeht (Live-Datenverlust-Bug §1.6.1).
 * - Scorecard: `GET /api/operations/agents/{id}/scorecard`.
 * - Beurteilung (früher „Operator-Notizen“): eigener Abschnitt in derselben Akte.
 *   Beim Speichern geht er zusätzlich an `POST …/operator-notes`, weil Agenten ihn
 *   von dort lesen.
 *
 * Ungespeicherte Entwürfe bleiben pro Profil-ID erhalten.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { describeError, isAbort, type ProfileError } from "@/views/profiles/errors";
import { parseScorecard, type ScorecardData } from "@/views/profiles/scorecard";
import { operatorNotesApi, personalakteApi, scorecardApi } from "@/views/profiles/shared";

interface AkteResponse {
  status?: string;
  markdown?: string;
  file_path?: string;
}

const NOTES_HEADING = "## Operator-Beurteilung & Arbeitsanweisungen";
const NOTES_SECTION = /^## Operator-Beurteilung[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m;

/** Text des Abschnitts „Operator-Beurteilung“, `null` ohne Abschnitt. */
export function notesOf(markdown: string): string | null {
  const hit = NOTES_SECTION.exec(markdown);
  return hit ? (hit[1] ?? "").trim() : null;
}

/** Hängt gespeicherte Notizen an, wenn die Akte den Abschnitt noch nicht hat. */
export function withNotes(markdown: string, notes: string): string {
  if (!notes.trim() || notesOf(markdown) !== null) return markdown;
  return `${markdown.trimEnd()}\n\n${NOTES_HEADING}\n${notes.trim()}\n`;
}

export function usePersonalakte(profileId: string | null) {
  const [markdown, setMarkdown] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [filePath, setFilePath] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ProfileError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [scorecard, setScorecard] = useState<ScorecardData | null>(null);
  const [scorecardLoading, setScorecardLoading] = useState(false);
  const [scorecardError, setScorecardError] = useState<ProfileError | null>(null);

  const draftsRef = useRef<Map<string, string>>(new Map());
  const prevIdRef = useRef<string | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const loadScorecard = useCallback(async (id: string) => {
    setScorecardLoading(true);
    setScorecardError(null);
    try {
      const res = await apiFetch<{ scorecard?: Record<string, unknown> }>(scorecardApi(id), {
        timeoutMs: 30_000,
      });
      if (!aliveRef.current || prevIdRef.current !== id) return;
      const data = parseScorecard(res?.scorecard);
      setScorecard(data);
    } catch (e) {
      if (!aliveRef.current || prevIdRef.current !== id || isAbort(e)) return;
      setScorecardError(describeError(e));
      setScorecard(null);
    } finally {
      if (aliveRef.current) setScorecardLoading(false);
    }
  }, []);

  useEffect(() => {
    prevIdRef.current = profileId;
    setError(null);
    setNotice(null);
    // Nie die Werte des vorherigen Agenten unter dem neuen Namen zeigen.
    setScorecard(null);
    if (!profileId) {
      setMarkdown("");
      setDraft("");
      return;
    }
    let cancelled = false;
    setLoading(true);
    void (async () => {
      try {
        const data = await apiFetch<AkteResponse>(personalakteApi(profileId), { timeoutMs: 30_000 });
        if (!aliveRef.current || cancelled) return;
        const md = data?.markdown ?? "";
        setMarkdown(md);
        setNotFound(data?.status === "not_found");
        setFilePath(data?.file_path ?? "");
        setDraft(draftsRef.current.get(profileId) ?? md);
      } catch (e) {
        if (!aliveRef.current || cancelled || isAbort(e)) return;
        setError(describeError(e));
        setDraft(draftsRef.current.get(profileId) ?? "");
      } finally {
        if (aliveRef.current && !cancelled) setLoading(false);
      }
    })();
    void loadScorecard(profileId);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, loadScorecard]);

  // Notizen, die nur in der Datenbank stehen, erscheinen als Abschnitt der Akte.
  const notes = scorecard?.operatorNotes ?? "";
  useEffect(() => {
    if (!profileId || loading || !markdown || !notes.trim()) return;
    const merged = withNotes(markdown, notes);
    if (merged === markdown) return;
    setMarkdown(merged);
    if (!draftsRef.current.has(profileId)) setDraft(merged);
  }, [loading, markdown, notes, profileId]);

  const patchDraft = useCallback(
    (value: string) => {
      setDraft(value);
      if (profileId) draftsRef.current.set(profileId, value);
    },
    [profileId],
  );

  const save = useCallback(async (): Promise<boolean> => {
    if (!profileId || saving) return false;
    // Pflicht-Leer-Guard (§1.6.1): leere Akte würde den Bestand löschen.
    if (!draft.trim()) {
      setError({
        kind: "invalid",
        status: 0,
        message: "Die Akte ist leer. Speichern würde den bisherigen Inhalt löschen und ist deshalb gesperrt.",
        code: "personalakte_empty_guard",
      });
      return false;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(operatorNotesApi(profileId), {
        method: "POST",
        body: { notes: notesOf(draft) ?? "" },
        timeoutMs: 30_000,
      });
      // Zuletzt die Akte: ihr Wortlaut gilt, auch für den Abschnitt der Beurteilung.
      await apiFetch(personalakteApi(profileId), {
        method: "POST",
        body: { markdown: draft },
        timeoutMs: 60_000,
      });
      if (!aliveRef.current) return false;
      draftsRef.current.delete(profileId);
      setMarkdown(draft);
      setNotFound(false);
      void loadScorecard(profileId);
      return true;
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return false;
      setError(describeError(e));
      return false;
    } finally {
      if (aliveRef.current) setSaving(false);
    }
  }, [draft, loadScorecard, profileId, saving]);

  const reset = useCallback(() => {
    if (profileId) draftsRef.current.delete(profileId);
    setDraft(markdown);
    setError(null);
  }, [markdown, profileId]);

  const copyDraft = useCallback(async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(draft);
      setNotice("Kopiert.");
      return true;
    } catch {
      setError({ kind: "unknown", status: 0, message: "Kopieren nicht möglich (Browser-Berechtigung)." });
      return false;
    }
  }, [draft]);

  return {
    markdown,
    draft,
    notFound,
    filePath,
    loading,
    saving,
    error,
    notice,
    patchDraft,
    save,
    copyDraft,
    scorecard,
    scorecardLoading,
    scorecardError,
    dirty: !loading && draft !== markdown,
    reset,
    clearError: () => setError(null),
    clearNotice: () => setNotice(null),
  };
}

export type PersonalakteController = ReturnType<typeof usePersonalakte>;
