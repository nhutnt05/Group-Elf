// When to tell the group about a price change (docs/02 §2). Pure, no I/O.

export type PriceState = {
  priceMinor?: number;
  inStock?: boolean;
};

export type PriceNotice = "drop" | "back_in_stock";

/** A drop must be at least 5% of the previous price. */
export const DROP_PERCENT = 5;
/** ...and at least this many minor units (so 1 đồng moves never count). */
export const MIN_DROP_MINOR = 1;

/**
 * "back_in_stock" when stock goes false → true; otherwise "drop" when the price
 * fell by ≥ 5% and ≥ 1 minor unit; otherwise null.
 * Pass `lastNotifiedPriceMinor` (the price in the last drop alert) to never
 * alert twice for the same price: a drop must also go below that price.
 */
export function shouldNotify(
  prev: PriceState,
  next: PriceState,
  lastNotifiedPriceMinor?: number,
): PriceNotice | null {
  if (prev.inStock === false && next.inStock === true) return "back_in_stock";

  const before = prev.priceMinor;
  const after = next.priceMinor;
  if (before === undefined || after === undefined || before <= 0 || after < 0) return null;
  if (next.inStock === false) return null; // a cheaper item you can't buy is no news

  const drop = before - after;
  if (drop < MIN_DROP_MINOR) return null;
  if (drop * 100 < DROP_PERCENT * before) return null; // integer math: drop/before ≥ 5%
  if (lastNotifiedPriceMinor !== undefined && after >= lastNotifiedPriceMinor) return null;
  return "drop";
}
