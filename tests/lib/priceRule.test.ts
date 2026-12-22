import { describe, expect, test } from "vitest";
import * as fc from "fast-check";
import { shouldNotify } from "../../convex/../convex/lib/priceRule";

describe("shouldNotify", () => {
  test("drop of exactly 5% notifies", () => {
    expect(shouldNotify({ priceMinor: 100_000 }, { priceMinor: 95_000 })).toBe("drop");
  });

  test("drop under 5% does not", () => {
    expect(shouldNotify({ priceMinor: 100_000 }, { priceMinor: 95_001 })).toBeNull();
  });

  test("same price or a rise does not", () => {
    expect(shouldNotify({ priceMinor: 500 }, { priceMinor: 500 })).toBeNull();
    expect(shouldNotify({ priceMinor: 500 }, { priceMinor: 600 })).toBeNull();
  });

  test("back in stock wins over everything", () => {
    expect(shouldNotify({ priceMinor: 100, inStock: false }, { priceMinor: 100, inStock: true })).toBe("back_in_stock");
    expect(shouldNotify({ priceMinor: 100, inStock: false }, { priceMinor: 50, inStock: true })).toBe("back_in_stock");
  });

  test("unknown stock is not 'back in stock'", () => {
    expect(shouldNotify({ priceMinor: 100 }, { priceMinor: 100, inStock: true })).toBeNull();
  });

  test("a cheaper but out-of-stock item is no news", () => {
    expect(shouldNotify({ priceMinor: 100, inStock: true }, { priceMinor: 50, inStock: false })).toBeNull();
  });

  test("missing or invalid prices never notify", () => {
    expect(shouldNotify({}, { priceMinor: 10 })).toBeNull();
    expect(shouldNotify({ priceMinor: 10 }, {})).toBeNull();
    expect(shouldNotify({ priceMinor: 0 }, { priceMinor: 0 })).toBeNull();
    expect(shouldNotify({ priceMinor: 10 }, { priceMinor: -1 })).toBeNull();
  });

  test("tiny prices need at least 1 minor unit of drop", () => {
    expect(shouldNotify({ priceMinor: 10 }, { priceMinor: 9 })).toBe("drop");
    expect(shouldNotify({ priceMinor: 1 }, { priceMinor: 1 })).toBeNull();
  });

  test("never notifies twice for the same price", () => {
    // 100 → 90 alerted; 90 → 95 → 90 again must not alert
    expect(shouldNotify({ priceMinor: 95 }, { priceMinor: 90 }, 90)).toBeNull();
    // a further drop below the last alert does
    expect(shouldNotify({ priceMinor: 95 }, { priceMinor: 85 }, 90)).toBe("drop");
  });

  test("property: 'drop' only when the price fell by at least 5%", () => {
    void fc.assert(
      fc.property(fc.integer({ min: 1, max: 10 ** 12 }), fc.integer({ min: 0, max: 10 ** 12 }), (before, after) => {
        const r = shouldNotify({ priceMinor: before }, { priceMinor: after });
        const fellEnough = before - after >= 1 && (before - after) * 100 >= 5 * before;
        return (r === "drop") === fellEnough;
      }),
    );
  });
});
