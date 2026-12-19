// Small Web Crypto helpers (work in the default Convex runtime, Node actions
// and tests). Privacy rules from AGENTS.md live here:
// - a Photon sender id (a phone number or email) is only ever stored as an
//   HMAC, `senderHash`;
// - a DM space id (contains the phone number) is only ever stored sealed with
//   AES-GCM, and only a Node action that sends opens it.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(text: string): Uint8Array {
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function hmac(secret: string, data: string): Promise<ArrayBuffer> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return await crypto.subtle.sign("HMAC", key, encoder.encode(data));
}

/** HMAC-SHA256(sender id, SENDER_HASH_SECRET) as hex. Same person → same hash in every chat. */
export async function senderHash(secret: string, senderId: string): Promise<string> {
  return toHex(await hmac(secret, `sender:v1:${senderId.trim().toLowerCase()}`));
}

async function boxKey(secret: string): Promise<CryptoKey> {
  // A separate key derived from the same secret, so the hash and the box never share a key.
  const raw = await hmac(secret, "space-ref:v1");
  return await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** Encrypts `plaintext` (a DM space id) for storage. Output: base64url(iv ‖ ciphertext). */
export async function seal(secret: string, plaintext: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await boxKey(secret), encoder.encode(plaintext)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv, 0);
  out.set(ct, iv.length);
  return toBase64Url(out);
}

/** Reverses `seal`. Throws if the secret is wrong or the data was changed. */
export async function open(secret: string, sealed: string): Promise<string> {
  const bytes = fromBase64Url(sealed);
  const iv = bytes.slice(0, 12);
  const ct = bytes.slice(12);
  return decoder.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await boxKey(secret), ct));
}

/** Unguessable URL-safe token. 18 bytes → 24 characters. */
export function randomToken(bytes = 18): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}
