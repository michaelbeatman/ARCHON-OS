import { ApiError, apiFetch } from "@/lib/api";
import { requirePasskeyProof } from "@/views/settings/webauthn";

/** Der Server entscheidet anhand der Schutzstufe, ob eine Freigabe den Passkey braucht. */
export const needsPasskey = (err: unknown): boolean =>
  err instanceof ApiError && err.status === 403 && err.message.includes("Passkey");

/** Holt den Nachweis für genau diese Entscheidung und den angezeigten Inhalt. */
export async function decisionProof(
  typ: string,
  ref: string,
  taskId: string,
  contentHash?: string,
): Promise<string | null> {
  const query = new URLSearchParams({ typ, ref, task_id: taskId });
  const meta = await apiFetch<{ action: string; content_hash?: string }>(`/api/decisions/proof-action?${query}`);
  if (contentHash && meta.content_hash && meta.content_hash !== contentHash) {
    throw new Error("Der Inhalt dieser Freigabe hat sich geändert. Bitte neu laden und erneut prüfen.");
  }
  const me = await apiFetch<{ user?: { id?: string; username?: string } }>("/api/auth/me");
  const uid = String(me.user?.id || me.user?.username || "").trim();
  const proof = await requirePasskeyProof(uid, "all", meta.action, ref, true, { contentHash, taskId });
  return proof.proofToken;
}
