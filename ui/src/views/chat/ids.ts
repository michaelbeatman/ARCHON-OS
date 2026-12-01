/**
 * Monotonic ids for locally created chat entities.
 *
 * A module-level counter (not `useId`) because ids must stay unique across
 * sessions and survive remounts — a recycled key would make React reuse the
 * wrong bubble while streaming.
 */
let messageSeq = 0;

export function nextId(prefix: string): string {
  messageSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${messageSeq}`;
}

/**
 * Client-side suggestion for a brand-new session id.
 *
 * Only used for optimistic display. The authoritative id is minted by the
 * backend and adopted from the `done` frame — see `sendMessage`.
 */
export function newSessionId(agentId: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `mc_${stamp}_${agentId}`;
}
