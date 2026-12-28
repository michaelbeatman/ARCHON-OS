import { apiFetch } from "@/lib/api";
import { requirePasskeyProof } from "@/views/settings/webauthn";

/**
 * Rechte-Gates (neue Tools, Profil löschen, Paket installieren) verlangen einen
 * Passkey. Kader-Modellwechsel (`gate-cadre-…`) und alle anderen Freigaben
 * bleiben ein Klick; der Server prüft in jedem Fall selbst.
 */
export async function gateProofHeaders(requestId: string): Promise<Record<string, string>> {
  if (!requestId.startsWith("gate-") || requestId.startsWith("gate-cadre-")) return {};

  const me = await apiFetch<{ user?: { id?: string; username?: string } }>("/api/auth/me");
  const uid = String(me.user?.id || me.user?.username || "").trim();
  const query = new URLSearchParams({ typ: "permission_gate", ref: requestId });
  const { action } = await apiFetch<{ action: string }>(`/api/decisions/proof-action?${query}`);
  const proof = await requirePasskeyProof(uid, "all", action, requestId, true);
  return proof.proofToken ? { "x-passkey-proof": proof.proofToken } : {};
}
