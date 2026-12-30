import test from "node:test";
import assert from "node:assert/strict";
import { generateQrMatrix } from "./qrSvg.ts";

test("generateQrMatrix encodes GitHub APK release URL with valid finder patterns", () => {
  const url = "https://github.com/michaelbeatman/ARCHON-OS/releases/latest/download/archon-mobil.apk";
  const qr = generateQrMatrix(url);

  assert.ok(qr.version >= 4 && qr.version <= 8);
  assert.equal(qr.size, 17 + 4 * qr.version);
  assert.equal(qr.modules.length, qr.size);
  assert.equal(qr.modules[0]?.length, qr.size);

  // Top-left 7x7 finder corners must be dark, inner 3x3 center dark
  assert.equal(qr.modules[0]![0], true);
  assert.equal(qr.modules[0]![6], true);
  assert.equal(qr.modules[6]![0], true);
  assert.equal(qr.modules[3]![3], true);
  // Separator around top-left finder must be light
  assert.equal(qr.modules[0]![7], false);
  assert.equal(qr.modules[7]![0], false);
});

test("generateQrMatrix is deterministic and handles Tailscale PWA URLs", () => {
  const pwa = "https://keller-notebook.tail5aeffb.ts.net/app/mobil";
  const a = generateQrMatrix(pwa);
  const b = generateQrMatrix(pwa);
  assert.deepEqual(a, b);
  assert.ok(a.version >= 3);
});
