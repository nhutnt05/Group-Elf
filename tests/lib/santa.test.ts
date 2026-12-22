import { describe, expect, test } from "vitest";
import * as fc from "fast-check";
import { MAX_ATTEMPTS, SantaImpossible, cryptoRng, drawDerangement } from "../../convex/../convex/lib/santa";

// Small deterministic RNG for tests (mulberry32).
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function isValid(ids: string[], exclusions: Array<[string, string]>, draw: Map<string, string>) {
  const banned = new Set(exclusions.flatMap(([a, b]) => [`${a}>${b}`, `${b}>${a}`]));
  const receivers = [...draw.values()];
  return (
    draw.size === ids.length &&
    ids.every((g) => draw.has(g)) &&
    new Set(receivers).size === ids.length &&
    receivers.every((r) => ids.includes(r)) &&
    [...draw].every(([g, r]) => g !== r && !banned.has(`${g}>${r}`))
  );
}

describe("drawDerangement", () => {
  test("two people swap", () => {
    expect([...drawDerangement(["a", "b"], [], seeded(1))]).toEqual([
      ["a", "b"],
      ["b", "a"],
    ]);
  });

  test("same seed gives the same draw", () => {
    const ids = ["a", "b", "c", "d", "e"];
    expect([...drawDerangement(ids, [], seeded(42))]).toEqual([...drawDerangement(ids, [], seeded(42))]);
  });

  test("exclusions work both ways (couples)", () => {
    const ids = ["mom", "dad", "lan", "minh"];
    for (let seed = 0; seed < 200; seed++) {
      const d = drawDerangement(ids, [["mom", "dad"]], seeded(seed));
      expect(d.get("mom")).not.toBe("dad");
      expect(d.get("dad")).not.toBe("mom");
    }
  });

  test("throws SantaImpossible for fewer than 2 people", () => {
    expect(() => drawDerangement(["a"], [], seeded(1))).toThrow(SantaImpossible);
    expect(() => drawDerangement([], [], seeded(1))).toThrow(SantaImpossible);
  });

  test("throws SantaImpossible when exclusions leave no valid draw", () => {
    expect(() => drawDerangement(["a", "b"], [["a", "b"]], seeded(1))).toThrow(SantaImpossible);
    // c is excluded with everyone else
    expect(() => drawDerangement(["a", "b", "c"], [["c", "a"], ["c", "b"]], seeded(1))).toThrow(/attempts/);
  });

  test("gives up after MAX_ATTEMPTS shuffles", () => {
    let calls = 0;
    const rng = () => {
      calls++;
      return 0.999; // always keeps the identity order → never valid
    };
    expect(() => drawDerangement(["a", "b", "c"], [], rng)).toThrow(SantaImpossible);
    expect(calls).toBe(MAX_ATTEMPTS * 2); // 2 swaps per shuffle of 3
  });

  test("rejects duplicate ids", () => {
    expect(() => drawDerangement(["a", "a"], [], seeded(1))).toThrow(/unique/);
  });

  test("cryptoRng returns floats in [0, 1) and works for a real draw", () => {
    for (let i = 0; i < 100; i++) {
      const x = cryptoRng();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
    expect(isValid(["a", "b", "c"], [], drawDerangement(["a", "b", "c"], [], cryptoRng))).toBe(true);
  });
});

describe("derangement properties (fast-check)", () => {
  test("never self-assigns and respects exclusions, or throws SantaImpossible", () => {
    const arb = fc.integer({ min: 2, max: 12 }).chain((n) => {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const pair = fc.tuple(fc.constantFrom(...ids), fc.constantFrom(...ids)).filter(([a, b]) => a !== b);
      return fc.record({
        ids: fc.constant(ids),
        exclusions: fc.array(pair, { maxLength: Math.floor(n / 2) }),
        seed: fc.integer(),
      });
    });
    void fc.assert(
      fc.property(arb, ({ ids, exclusions, seed }) => {
        try {
          return isValid(ids, exclusions, drawDerangement(ids, exclusions, seeded(seed)));
        } catch (err) {
          return err instanceof SantaImpossible;
        }
      }),
      { numRuns: 500 },
    );
  });

  test("with no exclusions and 2+ people it always succeeds", () => {
    void fc.assert(
      fc.property(fc.integer({ min: 2, max: 30 }), fc.integer(), (n, seed) => {
        const ids = Array.from({ length: n }, (_, i) => `p${i}`);
        return isValid(ids, [], drawDerangement(ids, [], seeded(seed)));
      }),
      { numRuns: 500 },
    );
  });
});
