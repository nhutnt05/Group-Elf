// Balances and settle-up (docs/02 §2). Pure, no I/O, integer minor units only.
// Ids are plain strings so Convex `Id<"members">` values work unchanged.

export type ExpenseInput<Id extends string = string> = {
  paidByMemberId: Id;
  amountMinor: number;
  /** Who shares the cost. Empty = every id in `memberIds`. */
  splitAmong: readonly Id[];
  deleted?: boolean;
};

export type Transfer<Id extends string = string> = {
  from: Id;
  to: Id;
  amountMinor: number;
};

// Ids compared here are always distinct (Map keys / de-duplicated lists).
const byId = (a: string, b: string) => (a < b ? -1 : 1);

function assertMinor(amount: number, what: string) {
  if (!Number.isSafeInteger(amount)) throw new Error(`${what} must be an integer number of minor units, got ${amount}`);
}

/**
 * Splits `amountMinor` over `ids` so the shares sum to it exactly.
 * Largest remainder: everyone gets floor(amount / n); the leftover units go
 * one each to the first ids in sorted order, so the result is deterministic.
 */
export function splitEvenly<Id extends string>(amountMinor: number, ids: readonly Id[]): Map<Id, number> {
  assertMinor(amountMinor, "amount");
  const unique = [...new Set(ids)].sort(byId);
  if (unique.length === 0) throw new Error("cannot split among nobody");
  const base = Math.floor(amountMinor / unique.length);
  let remainder = amountMinor - base * unique.length;
  const shares = new Map<Id, number>();
  for (const id of unique) {
    shares.set(id, base + (remainder > 0 ? 1 : 0));
    if (remainder > 0) remainder--;
  }
  return shares;
}

/**
 * Net balance per member: positive = the group owes them, negative = they owe.
 * Balances always sum to exactly 0. Deleted expenses are ignored.
 */
export function computeBalances<Id extends string>(
  expenses: readonly ExpenseInput<Id>[],
  memberIds: readonly Id[],
): Map<Id, number> {
  const balances = new Map<Id, number>();
  for (const id of memberIds) balances.set(id, 0);
  const add = (id: Id, delta: number) => balances.set(id, (balances.get(id) ?? 0) + delta);

  for (const e of expenses) {
    if (e.deleted) continue;
    assertMinor(e.amountMinor, "expense amount");
    if (e.amountMinor <= 0) throw new Error(`expense amount must be positive, got ${e.amountMinor}`);
    const among = e.splitAmong.length > 0 ? e.splitAmong : memberIds;
    add(e.paidByMemberId, e.amountMinor);
    for (const [id, share] of splitEvenly(e.amountMinor, among)) add(id, -share);
  }
  return balances;
}

/**
 * Who pays whom so every balance reaches 0. Greedy: the largest creditor is
 * paid by the largest debtor, ties broken by id, so the output is stable.
 * Produces at most n - 1 transfers and clears all balances exactly.
 */
export function settleUp<Id extends string>(balances: ReadonlyMap<Id, number>): Transfer<Id>[] {
  let total = 0;
  for (const [id, b] of balances) {
    assertMinor(b, `balance of ${id}`);
    total += b;
  }
  if (total !== 0) throw new Error(`balances must sum to 0, got ${total}`);

  const open = new Map([...balances].filter(([, b]) => b !== 0));
  const transfers: Transfer<Id>[] = [];
  const pick = (sign: 1 | -1): Id | undefined => {
    let best: Id | undefined;
    for (const [id, b] of open) {
      if (Math.sign(b) !== sign) continue;
      const bestB = best === undefined ? 0 : open.get(best)! * sign;
      if (best === undefined || b * sign > bestB || (b * sign === bestB && byId(id, best) < 0)) best = id;
    }
    return best;
  };

  for (;;) {
    const to = pick(1);
    const from = pick(-1);
    if (to === undefined || from === undefined) break;
    const amountMinor = Math.min(open.get(to)!, -open.get(from)!);
    transfers.push({ from, to, amountMinor });
    const toLeft = open.get(to)! - amountMinor;
    const fromLeft = open.get(from)! + amountMinor;
    if (toLeft === 0) open.delete(to);
    else open.set(to, toLeft);
    if (fromLeft === 0) open.delete(from);
    else open.set(from, fromLeft);
  }
  return transfers;
}
