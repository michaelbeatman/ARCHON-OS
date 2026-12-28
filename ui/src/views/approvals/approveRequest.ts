import { ApiError, apiFetch, type ApprovalActionResponse } from "@/lib/api";
import { requirePasskeyProof } from "@/views/settings/webauthn";

/**
 * Gibt eine Anfrage frei. Welche Anfragen einen Passkey brauchen, entscheidet
 * allein der Server: Lehnt er mit Passkey-Hinweis ab, wird der Nachweis geholt
 * und die Freigabe wiederholt. Der angezeigte Inhalt wird über `content_hash`
 * an die Bestätigung gebunden.
 */
export async function approveRequest(requestId: string, contentHash?: string): Promise<ApprovalActionResponse> {
  const url = `/api/operations/approvals/requests/${encodeURIComponent(requestId)}/approve`;
  const baseHeaders: Record<string, string> = contentHash ? { "x-content-hash": contentHash } : {};
  try {
    return await apiFetch<ApprovalActionResponse>(url, { method: "POST", body: {}, headers: baseHeaders });
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      window.dispatchEvent(new CustomEvent("archon:approvals-changed"));
      throw new Error("Der Inhalt dieser Freigabe hat sich geändert. Die Ansicht wurde aktualisiert — bitte erneut prüfen.");
    }
    if (!(err instanceof ApiError) || err.status !== 403 || !err.message.includes("Passkey")) throw err;
  }

  const me = await apiFetch<{ user?: { id?: string; username?: string } }>("/api/auth/me");
  const uid = String(me.user?.id || me.user?.username || "").trim();
  const query = new URLSearchParams({ typ: "permission_gate", ref: requestId });
  const proofMeta = await apiFetch<{ action: string; content_hash?: string }>(`/api/decisions/proof-action?${query}`);
  const effectiveHash = contentHash || proofMeta.content_hash || "";
  if (contentHash && proofMeta.content_hash && contentHash !== proofMeta.content_hash) {
    window.dispatchEvent(new CustomEvent("archon:approvals-changed"));
    throw new Error("Der Inhalt dieser Freigabe hat sich geändert. Bitte neu laden und erneut prüfen.");
  }
  const proof = await requirePasskeyProof(uid, "all", proofMeta.action, requestId, true, {
    contentHash: effectiveHash,
    requestId,
  });
  try {
    return await apiFetch<ApprovalActionResponse>(url, {
      method: "POST",
      body: {},
      headers: {
        "x-passkey-proof": proof.proofToken ?? "",
        ...(effectiveHash ? { "x-content-hash": effectiveHash } : {}),
      },
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) {
      window.dispatchEvent(new CustomEvent("archon:approvals-changed"));
      throw new Error("Der Inhalt dieser Freigabe hat sich geändert. Bitte neu laden und erneut prüfen.");
    }
    throw err;
  }
}
