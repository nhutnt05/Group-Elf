import { describe, expect, test } from "vitest";
import {
  constantTimeEqual,
  spectrumSignature,
  verifySpectrumSignature,
} from "../../convex/../convex/lib/spectrumSignature";

const secret = "test-signing-secret";
const body = new TextEncoder().encode('{"event":"messages","message":{"id":"m1"}}');
const now = 1_747_242_392;

async function sign(ts: string) {
  return await spectrumSignature(secret, ts, body);
}

describe("spectrumSignature", () => {
  test("matches an independent HMAC-SHA256 of v0:{ts}:{body}", async () => {
    // Expected value computed with Web Crypto directly, not via the helper.
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const mac = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`v0:${now}:${new TextDecoder().decode(body)}`),
    );
    const hex = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
    expect(await sign(String(now))).toBe(`v0=${hex}`);
    expect(hex).toHaveLength(64);
  });
});

describe("verifySpectrumSignature", () => {
  const base = { secret, rawBody: body, nowSec: now };

  test("accepts a fresh, correct signature", async () => {
    const ts = String(now - 10);
    expect(await verifySpectrumSignature({ ...base, timestamp: ts, signature: await sign(ts) })).toEqual({ ok: true });
  });

  test("rejects missing headers with 400", async () => {
    expect(await verifySpectrumSignature({ ...base, timestamp: null, signature: "v0=x" })).toMatchObject({ ok: false, status: 400 });
    expect(await verifySpectrumSignature({ ...base, timestamp: String(now), signature: null })).toMatchObject({ ok: false, status: 400 });
  });

  test("rejects a non-numeric timestamp with 400", async () => {
    expect(await verifySpectrumSignature({ ...base, timestamp: "abc", signature: "v0=x" })).toMatchObject({ ok: false, status: 400 });
  });

  test("rejects a timestamp older than 5 minutes with 401", async () => {
    const ts = String(now - 301);
    expect(await verifySpectrumSignature({ ...base, timestamp: ts, signature: await sign(ts) })).toMatchObject({ ok: false, status: 401, reason: "stale-timestamp" });
  });

  test("rejects a tampered body with 401", async () => {
    const ts = String(now);
    const signature = await sign(ts);
    const tampered = new TextEncoder().encode('{"event":"messages","message":{"id":"m2"}}');
    expect(await verifySpectrumSignature({ ...base, rawBody: tampered, timestamp: ts, signature })).toMatchObject({ ok: false, status: 401, reason: "signature-mismatch" });
  });

  test("rejects a wrong secret with 401", async () => {
    const ts = String(now);
    const signature = await spectrumSignature("other-secret", ts, body);
    expect(await verifySpectrumSignature({ ...base, timestamp: ts, signature })).toMatchObject({ ok: false, status: 401 });
  });
});

describe("constantTimeEqual", () => {
  test("handles equal, different and different-length strings", () => {
    expect(constantTimeEqual("abc", "abc")).toBe(true);
    expect(constantTimeEqual("abc", "abd")).toBe(false);
    expect(constantTimeEqual("abc", "abcd")).toBe(false);
  });
});
