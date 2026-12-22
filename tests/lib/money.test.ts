import { describe, expect, test } from "vitest";
import * as fc from "fast-check";
import { MAX_MINOR, formatAmount, parseAmount } from "../../convex/../convex/lib/money";

const vnd = (s: string) => parseAmount(s, "VND", 0);
const usd = (s: string) => parseAmount(s, "USD", 2);
const eur = (s: string) => parseAmount(s, "EUR", 2);

describe("parseAmount — every example in docs/02 §2 and PROMPTS P1.3", () => {
  test.each([
    ["1,200,000", 1_200_000],
    ["1.200.000", 1_200_000],
    ["1.2tr", 1_200_000],
    ["1tr2", 1_200_000],
    ["500k", 500_000],
    ["500 nghìn", 500_000],
  ])("VND %s → %i", (raw, expected) => {
    expect(vnd(raw)).toBe(expected);
  });

  test.each([
    ["$45", 4_500],
    ["45.50", 4_550],
  ])("USD %s → %i cents", (raw, expected) => {
    expect(usd(raw)).toBe(expected);
  });

  test("EUR 45,50 € → 4550 cents", () => {
    expect(eur("45,50 €")).toBe(4_550);
  });
});

describe("parseAmount — more Vietnamese forms", () => {
  test.each([
    ["1tr25", 1_250_000],
    ["2k5", 2_500],
    ["1 triệu", 1_000_000],
    ["2 củ", 2_000_000],
    ["1,5tr", 1_500_000],
    ["500 ngàn", 500_000],
    ["1 tỷ", 1_000_000_000],
    ["50.000đ", 50_000],
    ["50.000 VND", 50_000],
    ["50000 đồng", 50_000],
    ["1 200 000", 1_200_000],
    ["tầm 500k", 500_000],
    ["dưới 300k", 300_000],
    ["1.200", 1_200],
    ["  500K  ", 500_000],
  ])("VND %s → %i", (raw, expected) => {
    expect(vnd(raw)).toBe(expected);
  });
});

describe("parseAmount — more USD/EUR forms", () => {
  test.each([
    ["50 bucks", 5_000],
    ["under 50 bucks", 5_000],
    ["45 dollars", 4_500],
    ["$1,234.56", 123_456],
    ["1.234,56", 123_456],
    ["$0.99", 99],
    ["45.5", 4_550],
    ["1,200", 120_000],
    ["2k", 200_000],
    ["45.50 USD", 4_550],
    ["45.00", 4_500],
  ])("USD %s → %i", (raw, expected) => {
    expect(usd(raw)).toBe(expected);
  });

  test("EUR word forms", () => {
    expect(eur("45 euros")).toBe(4_500);
    expect(eur("€10")).toBe(1_000);
  });
});

describe("parseAmount — rejects", () => {
  test.each([
    ["negative", "-500k"],
    ["negative dollars", "-$45"],
    ["range", "50-100"],
    ["empty", ""],
    ["spaces", "   "],
    ["words only", "a lot"],
    ["NaN", "NaN"],
    ["zero", "0"],
    ["unknown unit", "5 apples"],
    ["digits after a missing unit", "5 6"],
    ["tail longer than the unit", "1k2345"],
    ["dotted number with unit and tail", "1.5tr2"],
    ["over 10^12", "2000 tỷ"],
    ["sub-đồng precision", "45.5"],
    ["bad thousands groups", "1.20.000"],
    ["two decimal points", "1.2.3,4,5"],
    ["leading separator", ",500"],
    ["trailing separator", "500,"],
    ["mixed separators, bad groups", "12,34.5"],
    ["two decimals in mixed", "1,2.3.4"],
    ["first group longer than 3 digits", "1234.567.890"],
  ])("VND rejects %s (%s)", (_label, raw) => {
    expect(vnd(raw)).toBeNull();
  });

  test("rejects a currency that is not the group's", () => {
    expect(vnd("$45")).toBeNull();
    expect(usd("500k đ")).toBeNull();
    expect(eur("$45")).toBeNull();
  });

  test("rejects two different currencies in one amount", () => {
    expect(usd("$45 €")).toBeNull();
  });

  test("rejects more precision than cents", () => {
    expect(usd("1.234")).toBe(123_400); // thousands separator, not 1.234 dollars
    expect(usd("0.125")).toBeNull();
  });

  test("accepts exactly 10^12 minor units, rejects one more", () => {
    expect(vnd("1000 tỷ")).toBe(MAX_MINOR);
    expect(vnd("1000000000001")).toBeNull();
  });
});

describe("parseAmount — properties", () => {
  test("any whole đồng amount written with dots round-trips", () => {
    void fc.assert(
      fc.property(fc.integer({ min: 1, max: MAX_MINOR }), (n) => {
        const dotted = n.toLocaleString("de-DE"); // 1.200.000
        return vnd(dotted) === n && vnd(String(n)) === n;
      }),
    );
  });

  test("any cent amount written as 0.00 round-trips", () => {
    void fc.assert(
      fc.property(fc.integer({ min: 1, max: 10_000_000 }), (cents) => {
        const text = `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
        return usd(text) === cents;
      }),
    );
  });

  test("never returns a non-integer, negative or out-of-range value", () => {
    void fc.assert(
      fc.property(fc.string({ maxLength: 20 }), (s) => {
        const r = vnd(s);
        return r === null || (Number.isSafeInteger(r) && r > 0 && r <= MAX_MINOR);
      }),
    );
  });
});

describe("formatAmount", () => {
  test("VND has no decimals", () => {
    const s = formatAmount(1_200_000, "VND", "vi");
    expect(s).toMatch(/1\.200\.000/);
    expect(s).toContain("₫");
  });

  test("USD uses cents", () => {
    expect(formatAmount(4_550, "USD", "en")).toBe("$45.50");
  });

  test("EUR in Vietnamese locale", () => {
    expect(formatAmount(4_550, "EUR", "vi")).toMatch(/45,50/);
  });

  test("accepts a full locale tag", () => {
    expect(formatAmount(100, "USD", "en-US")).toBe("$1.00");
  });

  test("refuses a non-integer amount", () => {
    expect(() => formatAmount(1.5, "USD", "en")).toThrow(/integer/);
  });
});
