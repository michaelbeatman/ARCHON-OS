/* Pre-debate inputs: attachment parsing and the participant roster.
 *
 * `POST /api/boardroom/parse-attachment` is multipart with a single field
 * named `file`, capped at 25 MB (413 otherwise). The response is
 * `{ filename, size, text, is_truncated }` where `text` is already truncated
 * to 30000 characters server-side.
 *
 * `GET /api/hermes/profiles` is the roster. Participants are sent as
 * `slots: [{ role_name, profile_id }]` — that is the only participant field
 * `BoardroomRequest` accepts.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api";
import {
  ATTACHMENT_MAX_BYTES,
  PARSE_ATTACHMENT_API,
  PARSE_TIMEOUT_MS,
  PROFILES_API,
  PROFILES_TIMEOUT_MS,
  classifyStatus,
  toParticipantOptions,
  type BoardroomError,
  type ParsedAttachment,
  type ParticipantOption,
} from "./contracts";
import type { AgentProfile } from "@/lib/api";

export interface UseBoardroomInputs {
  attachment: ParsedAttachment | null;
  isParsing: boolean;
  attachmentError: string | null;
  parseFile: (file: File) => Promise<void>;
  clearAttachment: () => void;

  participants: ParticipantOption[];
  participantsError: BoardroomError | null;
  isParticipantsLoading: boolean;
  reloadParticipants: () => Promise<void>;
}

function toError(err: unknown, fallback: string): BoardroomError {
  if (err instanceof ApiError) {
    return { kind: classifyStatus(err.status), status: err.status, message: err.message };
  }
  return { kind: "network", status: 0, message: err instanceof Error ? err.message : fallback };
}

export function useBoardroomInputs(): UseBoardroomInputs {
  const [attachment, setAttachment] = useState<ParsedAttachment | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const [participants, setParticipants] = useState<ParticipantOption[]>([]);
  const [participantsError, setParticipantsError] = useState<BoardroomError | null>(null);
  const [isParticipantsLoading, setIsParticipantsLoading] = useState(true);
  const requestRef = useRef(0);

  const parseFile = useCallback(async (file: File) => {
    setAttachmentError(null);
    if (file.size > ATTACHMENT_MAX_BYTES) {
      setAttachmentError(
        `Anhang ist ${(file.size / 1024 / 1024).toFixed(1)} MB groß — das Limit liegt bei 25 MB.`,
      );
      return;
    }
    setIsParsing(true);
    try {
      const form = new FormData();
      form.append("file", file);
      // `apiFetch` passes FormData through untouched (no JSON content-type).
      const data = await apiFetch<ParsedAttachment>(PARSE_ATTACHMENT_API, {
        method: "POST",
        body: form,
        timeoutMs: PARSE_TIMEOUT_MS,
      });
      setAttachment({
        filename: data.filename || file.name,
        size: typeof data.size === "number" ? data.size : file.size,
        text: typeof data.text === "string" ? data.text : "",
        is_truncated: data.is_truncated === true,
      });
    } catch (err) {
      const parsed = toError(err, "Anhang konnte nicht gelesen werden.");
      setAttachmentError(
        parsed.kind === "toolarge"
          ? "Anhang überschreitet das 25-MB-Limit des Servers (413)."
          : parsed.message,
      );
    } finally {
      setIsParsing(false);
    }
  }, []);

  const clearAttachment = useCallback(() => {
    setAttachment(null);
    setAttachmentError(null);
  }, []);

  const reloadParticipants = useCallback(async () => {
    const ticket = ++requestRef.current;
    setIsParticipantsLoading(true);
    setParticipantsError(null);
    try {
      const data = await apiFetch<AgentProfile[]>(PROFILES_API, {
        timeoutMs: PROFILES_TIMEOUT_MS,
      });
      if (ticket !== requestRef.current) return;
      setParticipants(Array.isArray(data) ? toParticipantOptions(data) : []);
    } catch (err) {
      if (ticket !== requestRef.current) return;
      setParticipantsError(toError(err, "Teilnehmerliste konnte nicht geladen werden."));
      setParticipants([]);
    } finally {
      if (ticket === requestRef.current) setIsParticipantsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadParticipants();
  }, [reloadParticipants]);

  return {
    attachment,
    isParsing,
    attachmentError,
    parseFile,
    clearAttachment,
    participants,
    participantsError,
    isParticipantsLoading,
    reloadParticipants,
  };
}
