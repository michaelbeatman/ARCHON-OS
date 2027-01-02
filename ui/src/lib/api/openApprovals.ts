import { apiFetch, type ApprovalRequestsResponse } from "@/lib/api";

let inflight: Promise<ApprovalRequestsResponse | null> | null = null;

/**
 * Offene Freigaben für Dashboard und globales Overlay.
 *
 * Teilt sich einen laufenden Abruf (kein Cache): sobald die Antwort da ist,
 * lädt der nächste Aufruf wieder frisch. So entstehen beim gleichzeitigen
 * Mounten oder Reload keine doppelten parallelen Requests.
 */
export function fetchOpenApprovals(): Promise<ApprovalRequestsResponse | null> {
  if (!inflight) {
    inflight = apiFetch<ApprovalRequestsResponse>("/api/operations/approvals/requests?status=open", { timeoutMs: 2500 })
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}
