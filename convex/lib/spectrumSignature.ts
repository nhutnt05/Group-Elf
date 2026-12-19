// Verifies a native Spectrum webhook delivery. Runs in the default Convex
// runtime (Web Crypto only, no node:crypto).
//
// Doc: https://photon.codes/docs/webhooks/verifying-signatures.md
//   "Recompute the HMAC locally: HMAC-SHA256(signingSecret,
//    "v0:" + timestamp + ":" + rawBody)"
//   Header `X-Spectrum-Signature: v0=<64-char hex>`, `X-Spectrum-Timestamp`
//   in UNIX seconds; reject deliveries older than ~5 minutes; compare lengths
//   first, then in constant time.

export const SIGNATURE_TOLERANCE_SEC = 5 * 60;

export type SignatureResult =
  | { ok: true }
  | { ok: false; status: 400 | 401; reason: string };

const encoder = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function spectrumSignature(
  secret: string,
  timestamp: string,
  rawBody: Uint8Array,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const prefix = encoder.encode(`v0:${timestamp}:`);
  const data = new Uint8Array(prefix.length + rawBody.length);
  data.set(prefix, 0);
  data.set(rawBody, prefix.length);
  const mac = await crypto.subtle.sign("HMAC", key, data);
  return `v0=${toHex(mac)}`;
}

// Constant-time string compare. Returns false on length mismatch, like the
// doc's `a.length !== b.length || !timingSafeEqual(a, b)` check.
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifySpectrumSignature(args: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  rawBody: Uint8Array;
  nowSec: number;
}): Promise<SignatureResult> {
  const { secret, timestamp, signature, rawBody, nowSec } = args;
  if (!timestamp || !signature) {
    return { ok: false, status: 400, reason: "missing-headers" };
  }
  if (!/^\d+$/.test(timestamp)) {
    return { ok: false, status: 400, reason: "bad-timestamp" };
  }
  if (Math.abs(nowSec - Number(timestamp)) > SIGNATURE_TOLERANCE_SEC) {
    return { ok: false, status: 401, reason: "stale-timestamp" };
  }
  const expected = await spectrumSignature(secret, timestamp, rawBody);
  if (!constantTimeEqual(expected, signature)) {
    return { ok: false, status: 401, reason: "signature-mismatch" };
  }
  return { ok: true };
}
