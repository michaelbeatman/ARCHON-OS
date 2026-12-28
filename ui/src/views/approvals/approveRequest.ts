import { ApiError, apiFetch, type ApprovalActionResponse } from "@/lib/api";
import { requirePasskeyProof } from "@/views/settings/webauthn";

/**
 * Gibt eine Anfrage frei. Welche Anfragen einen Passkey brauchen, entscheidet
 * allein der Server: Lehnt er mit Passkey-Hinweis ab, wird der Nachweis geholt
 * und die Freigabe wiederholt.
 */
export async function approveRequest(requestId: string): Promise<ApprovalActionResponse> {
  const url = `/api/operations/approvals/requests/${encodeURIComponent(requestId)}/approve`;
  try {
    return await apiFetch<ApprovalActionResponse>(url, { method: "POST", body: {} });
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 403 || !err.message.includes("Passkey")) throw err;
  }

  const me = await apiFetch<{ user?: { id?: string; username?: string } }>("/api/auth/me");
  const uid = String(me.user?.id || me.user?.username || "").trim();
  const query = new URLSearchParams({ typ: "permission_gate", ref: requestId });
  const { action } = await apiFetch<{ action: string }>(`/api/decisions/proof-action?${query}`);
  const proof = await requirePasskeyProof(uid, "all", action, requestId, true);
  return apiFetch<ApprovalActionResponse>(url, {
    method: "POST",
    body: {},
    headers: { "x-passkey-proof": proof.proofToken ?? "" },
  });
}
