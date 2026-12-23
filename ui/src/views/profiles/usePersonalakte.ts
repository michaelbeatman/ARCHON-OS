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
 * - Operator-Notes: `POST …/operator-notes {notes}` (kein Admin-Check).
 *
 * Drafts (Akte + Notes) werden pro Profil-ID gestasht (§3.3).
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
  const [notesDraft, setNotesDraft] = useState("");
  const [notesSaving, setNotesSaving] = useState(false);
  const [notesError, setNotesError] = useState<ProfileError | null>(null);
  const [notesNotice, setNotesNotice] = useState<string | null>(null);

  const draftsRef = useRef<Map<string, string>>(new Map());
  const notesRef = useRef<Map<string, string>>(new Map());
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
      setNotesDraft((cur) => notesRef.current.get(id) ?? data.operatorNotes ?? cur);
    } catch (e) {
      if (!aliveRef.current || prevIdRef.current !== id || isAbort(e)) return;
      setScorecardError(describeError(e));
      setScorecard(null);
    } finally {
      if (aliveRef.current) setScorecardLoading(false);
    }
  }, []);

  useEffect(() => {
    const prev = prevIdRef.current;
    if (prev && prev !== profileId) {
      draftsRef.current.set(prev, draft);
      notesRef.current.set(prev, notesDraft);
    }
    prevIdRef.current = profileId;
    setError(null);
    setNotice(null);
    setNotesError(null);
    setNotesNotice(null);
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

  const patchDraft = useCallback(
    (value: string) => {
      setDraft(value);
      if (profileId) draftsRef.current.set(profileId, value);
    },
    [profileId],
  );

  const patchNotes = useCallback(
    (value: string) => {
      setNotesDraft(value);
      if (profileId) notesRef.current.set(profileId, value);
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
        message: "Leere Personalakte — Speichern blockiert (würde die bestehende Akte löschen).",
        code: "personalakte_empty_guard",
      });
      return false;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(personalakteApi(profileId), {
        method: "POST",
        body: { markdown: draft },
        timeoutMs: 60_000,
      });
      if (!aliveRef.current) return false;
      setMarkdown(draft);
      setNotFound(false);
      setNotice("Personalakte gespeichert.");
      return true;
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return false;
      setError(describeError(e));
      return false;
    } finally {
      if (aliveRef.current) setSaving(false);
    }
  }, [draft, profileId, saving]);

  const saveNotes = useCallback(async (): Promise<boolean> => {
    if (!profileId || notesSaving) return false;
    setNotesSaving(true);
    setNotesError(null);
    setNotesNotice(null);
    try {
      await apiFetch(operatorNotesApi(profileId), {
        method: "POST",
        body: { notes: notesDraft },
        timeoutMs: 30_000,
      });
      if (!aliveRef.current) return false;
      setNotesNotice("Operator-Notizen gespeichert.");
      return true;
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return false;
      setNotesError(describeError(e));
      return false;
    } finally {
      if (aliveRef.current) setNotesSaving(false);
    }
  }, [notesDraft, notesSaving, profileId]);

  const copyDraft = useCallback(async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(draft);
      setNotice("Personalakte in Zwischenablage kopiert.");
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
    notesDraft,
    notesSaving,
    notesError,
    notesNotice,
    patchNotes,
    saveNotes,
    clearError: () => setError(null),
    clearNotice: () => setNotice(null),
  };
}

export type PersonalakteController = ReturnType<typeof usePersonalakte>;
