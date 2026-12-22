import { describe, expect, test } from "vitest";
import * as fc from "fast-check";
import { fromBase64Url, open, randomToken, seal, senderHash, toBase64Url } from "../../convex/../convex/lib/crypto";

const SECRET = "test-secret";

describe("senderHash", () => {
  test("is a 64-char hex HMAC that never contains the input", async () => {
    const h = await senderHash(SECRET, "+84901234567");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain("84901234567");
  });

  test("is stable for the same person (case and spaces ignored)", async () => {
    expect(await senderHash(SECRET, " Linh@Example.com ")).toBe(await senderHash(SECRET, "linh@example.com"));
  });

  test("differs by person and by secret", async () => {
    const a = await senderHash(SECRET, "+84901234567");
    expect(await senderHash(SECRET, "+84901234568")).not.toBe(a);
    expect(await senderHash("other-secret", "+84901234567")).not.toBe(a);
  });
});

describe("seal / open", () => {
  test("round-trips and hides the plaintext", async () => {
    const id = "any;-;+84901234567";
    const sealed = await seal(SECRET, id);
    expect(sealed).not.toContain("84901234567");
    expect(sealed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await open(SECRET, sealed)).toBe(id);
  });

  test("uses a fresh IV each time", async () => {
    expect(await seal(SECRET, "x")).not.toBe(await seal(SECRET, "x"));
  });

  test("rejects a wrong secret and tampered data", async () => {
    const sealed = await seal(SECRET, "any;-;+84901234567");
    await expect(open("wrong", sealed)).rejects.toThrow();
    // Flip one bit in a real byte (editing the last base64 char may only touch padding bits).
    const bytes = fromBase64Url(sealed);
    bytes[bytes.length - 1] ^= 1;
    await expect(open(SECRET, toBase64Url(bytes))).rejects.toThrow();
  });

  test("round-trips any string (property)", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), async (s) => {
        expect(await open(SECRET, await seal(SECRET, s))).toBe(s);
      }),
      { numRuns: 50 },
    );
  });
});

describe("base64url", () => {
  test("round-trips any bytes without +, / or =", () => {
    void fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (bytes) => {
        const text = toBase64Url(bytes);
        expect(text).toMatch(/^[A-Za-z0-9_-]*$/);
        expect(Array.from(fromBase64Url(text))).toEqual(Array.from(bytes));
      }),
    );
  });
});

describe("randomToken", () => {
  test("default is 24 URL-safe chars and unique", () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect(randomToken()).not.toBe(a);
    expect(randomToken(30)).toHaveLength(40);
  });
});
