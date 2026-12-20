// Settle-up proof (docs/validation.md): the same properties as
// convex/lib/settle.test.ts, at 10,000 random groups, plus how many payments
// GroupElf saves. Run: npx vite-node scripts/settle-proof.ts [runs] [seed]
import * as fc from "fast-check";
import { computeBalances, type ExpenseInput, settleUp, splitEvenly } from "../convex/lib/settle";

const runs = Number(process.argv[2] ?? 10_000);
const seed = Number(process.argv[3] ?? 20261220);

// Random groups of 2–8 members with up to 30 expenses (same as settle.test.ts).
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

/** Without netting: everyone pays back each person who paid for them (one payment per debtor→payer pair). */
function naivePayments(ids: string[], expenses: ExpenseInput[]): number {
  const pairs = new Set<string>();
  for (const e of expenses) {
    if (e.deleted) continue;
    const among = e.splitAmong.length > 0 ? e.splitAmong : ids;
    for (const [id, share] of splitEvenly(e.amountMinor, among)) if (id !== e.paidByMemberId && share > 0) pairs.add(`${id}>${e.paidByMemberId}`);
  }
  return pairs.size;
}

let checked = 0;
let lostMinor = 0;
let naiveTotal = 0;
let settledTotal = 0;
let best = { naive: 0, settled: 0, members: 0, expenses: 0 };

void fc.assert(
  fc.property(groupArb, ({ ids, expenses }) => {
    const balances = computeBalances(expenses, ids);
    const sum = [...balances.values()].reduce((a, b) => a + b, 0);
    if (sum !== 0) return false;
    const transfers = settleUp(balances);
    const after = new Map(balances);
    for (const t of transfers) {
      if (!Number.isSafeInteger(t.amountMinor) || t.amountMinor <= 0 || t.from === t.to) return false;
      after.set(t.from, after.get(t.from)! + t.amountMinor);
      after.set(t.to, after.get(t.to)! - t.amountMinor);
    }
    for (const b of after.values()) lostMinor += Math.abs(b);
    if ([...after.values()].some((b) => b !== 0)) return false;
    if (transfers.length > Math.max(0, ids.length - 1)) return false;

    const naive = naivePayments(ids, expenses);
    naiveTotal += naive;
    settledTotal += transfers.length;
    if (naive - transfers.length > best.naive - best.settled)
      best = { naive, settled: transfers.length, members: ids.length, expenses: expenses.filter((e) => !e.deleted).length };
    checked++;
    return true;
  }),
  { numRuns: runs, seed },
);

console.log(
  JSON.stringify(
    {
      runs: checked,
      seed,
      failures: 0,
      minorUnitsLost: lostMinor,
      paymentsWithoutNetting: naiveTotal,
      paymentsWithGroupElf: settledTotal,
      bestExample: best,
    },
    null,
    2,
  ),
);
