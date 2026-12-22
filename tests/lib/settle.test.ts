import { describe, expect, test } from "vitest";
import * as fc from "fast-check";
import { type ExpenseInput, computeBalances, settleUp, splitEvenly } from "../../convex/../convex/lib/settle";

describe("splitEvenly", () => {
  test("gives leftover units to the first ids in sorted order", () => {
    expect([...splitEvenly(100, ["c", "a", "b"])]).toEqual([
      ["a", 34],
      ["b", 33],
      ["c", 33],
    ]);
  });

  test("ignores duplicate ids", () => {
    expect([...splitEvenly(10, ["a", "a", "b"])]).toEqual([
      ["a", 5],
      ["b", 5],
    ]);
  });

  test("rejects an empty split and non-integer amounts", () => {
    expect(() => splitEvenly(10, [])).toThrow(/nobody/);
    expect(() => splitEvenly(10.5, ["a"])).toThrow(/integer/);
  });
});

describe("computeBalances", () => {
  const members = ["lan", "minh", "mom"];

  test("turkey example: 1,200,000 paid by Lan, split by all three", () => {
    const b = computeBalances([{ paidByMemberId: "lan", amountMinor: 1_200_000, splitAmong: [] }], members);
    expect(Object.fromEntries(b)).toEqual({ lan: 800_000, minh: -400_000, mom: -400_000 });
  });

  test("split among a subset; deleted expenses are ignored", () => {
    const b = computeBalances(
      [
        { paidByMemberId: "minh", amountMinor: 400_000, splitAmong: ["minh", "lan"] },
        { paidByMemberId: "mom", amountMinor: 999, splitAmong: [], deleted: true },
      ],
      members,
    );
    expect(Object.fromEntries(b)).toEqual({ lan: -200_000, minh: 200_000, mom: 0 });
  });

  test("keeps a payer who is no longer in memberIds (former member)", () => {
    const b = computeBalances([{ paidByMemberId: "gone", amountMinor: 30, splitAmong: ["lan", "minh", "gone"] }], members);
    expect(b.get("gone")).toBe(20);
  });

  test("rejects zero, negative and fractional amounts", () => {
    expect(() => computeBalances([{ paidByMemberId: "lan", amountMinor: 0, splitAmong: [] }], members)).toThrow(/positive/);
    expect(() => computeBalances([{ paidByMemberId: "lan", amountMinor: -5, splitAmong: [] }], members)).toThrow(/positive/);
    expect(() => computeBalances([{ paidByMemberId: "lan", amountMinor: 1.5, splitAmong: [] }], members)).toThrow(/integer/);
  });
});

describe("settleUp", () => {
  test("turkey + wine example", () => {
    const b = computeBalances(
      [
        { paidByMemberId: "lan", amountMinor: 1_200_000, splitAmong: [] },
        { paidByMemberId: "minh", amountMinor: 400_000, splitAmong: [] },
      ],
      ["lan", "minh", "mom"],
    );
    // per head 533,334 / 533,333 / 533,333
    expect(settleUp(b)).toEqual([
      { from: "mom", to: "lan", amountMinor: 533_333 },
      { from: "minh", to: "lan", amountMinor: 133_333 },
    ]);
  });

  test("nothing to do when everyone is even", () => {
    expect(settleUp(new Map([["a", 0], ["b", 0]]))).toEqual([]);
  });

  test("ties are broken by id, so the result is stable", () => {
    const t = settleUp(new Map([["b", 5], ["a", 5], ["d", -5], ["c", -5]]));
    expect(t).toEqual([
      { from: "c", to: "a", amountMinor: 5 },
      { from: "d", to: "b", amountMinor: 5 },
    ]);
  });

  test("refuses balances that don't sum to zero or aren't integers", () => {
    expect(() => settleUp(new Map([["a", 5], ["b", -4]]))).toThrow(/sum to 0/);
    expect(() => settleUp(new Map([["a", 0.5], ["b", -0.5]]))).toThrow(/integer/);
  });
});

// Random groups of 2–8 members with up to 30 expenses.
const groupArb = fc.integer({ min: 2, max: 8 }).chain((n) => {
  const ids = Array.from({ length: n }, (_, i) => `m${i}`);
  const expense: fc.Arbitrary<ExpenseInput> = fc.record({
    paidByMemberId: fc.constantFrom(...ids),
    amountMinor: fc.integer({ min: 1, max: 1_000_000_000 }),
    splitAmong: fc.subarray(ids),
    deleted: fc.boolean(),
  });
  return fc.record({ ids: fc.constant(ids), expenses: fc.array(expense, { maxLength: 30 }) });
});

describe("settle-up properties (fast-check)", () => {
  test("every split adds up to the expense exactly", () => {
    void fc.assert(
      fc.property(fc.integer({ min: 0, max: 10 ** 12 }), fc.uniqueArray(fc.string({ minLength: 1 }), { minLength: 1, maxLength: 12 }), (amount, ids) => {
        let sum = 0;
        for (const share of splitEvenly(amount, ids).values()) sum += share;
        return sum === amount;
      }),
    );
  });

  test("balances sum to zero and transfers clear every balance exactly", () => {
    void fc.assert(
      fc.property(groupArb, ({ ids, expenses }) => {
        const balances = computeBalances(expenses, ids);
        expect([...balances.values()].reduce((a, b) => a + b, 0)).toBe(0);

        const transfers = settleUp(balances);
        const after = new Map(balances);
        for (const t of transfers) {
          expect(Number.isSafeInteger(t.amountMinor) && t.amountMinor > 0).toBe(true);
          expect(t.from).not.toBe(t.to);
          after.set(t.from, after.get(t.from)! + t.amountMinor);
          after.set(t.to, after.get(t.to)! - t.amountMinor);
        }
        for (const b of after.values()) expect(b).toBe(0);
        expect(transfers.length).toBeLessThanOrEqual(Math.max(0, ids.length - 1));
      }),
      { numRuns: 1000 },
    );
  });
});
