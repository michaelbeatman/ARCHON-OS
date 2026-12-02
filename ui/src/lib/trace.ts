/**
 * Fix 16-05: minimaler W3C-TraceContext-Generator fuer den Browser.
 *
 * Der UI-Code ist der erste Hop jeder Kette. Ohne eigenes `traceparent` startet
 * der Server einen neuen Root-Trace und der Klick im Frontend ist im Trace-Explorer
 * nicht von einem Cronjob zu unterscheiden. Hier wird deshalb pro Request ein
 * `00-<32 hex trace-id>-<16 hex span-id>-01` erzeugt.
 */

const HEX = "0123456789abcdef";

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  // crypto.getRandomValues ist in allen modernen Browsern vorhanden (secure context).
  crypto.getRandomValues(buf);
  let out = "";
  for (const b of buf) {
    out += HEX[b >> 4] ?? "0";
    out += HEX[b & 0x0f] ?? "0";
  }
  return out;
}

/**
 * Baut einen gueltigen W3C-`traceparent` (Version 00, sampled).
 *
 * 32 Hex-Zeichen Trace-ID + 16 Hex-Zeichen Span-ID; beide werden nie 0.
 */
export function createTraceparent(): string {
  let traceId = randomHex(16);
  let spanId = randomHex(8);
  while (/^0+$/.test(traceId)) traceId = randomHex(16);
  while (/^0+$/.test(spanId)) spanId = randomHex(8);
  return `00-${traceId}-${spanId}-01`;
}

/** Setzt `traceparent` nur, wenn der Aufrufer keines gesetzt hat. */
export function ensureTraceparent(headers: Headers): Headers {
  if (!headers.has("traceparent")) {
    headers.set("traceparent", createTraceparent());
  }
  return headers;
}
