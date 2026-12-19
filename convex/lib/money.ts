// Money parsing and formatting (docs/02 §2). Pure, no I/O.
//
// Money is always an integer number of minor units (VND minor = 1 đồng,
// USD minor = 1 cent). The LLM passes amount TEXT; only this file turns text
// into numbers. Parsing is exact (string + BigInt), never float math.

export const MAX_MINOR = 1_000_000_000_000; // 10^12

// Words that multiply the number before or around them.
// "1tr2" = 1.2 million, "2k5" = 2,500, "500 nghìn" = 500,000.
const MULTIPLIERS: Array<[RegExp, number]> = [
  [/^(?:tỷ|tỉ|ty)$/u, 9],
  [/^(?:tr|triệu|trieu|củ|cu|m)$/u, 6],
  [/^(?:k|nghìn|ngàn|nghin|ngan)$/u, 3],
];

// Explicit currency markers. A marker that disagrees with the group's
// currency makes the amount ambiguous, so parseAmount returns null.
const CURRENCY_MARKERS: Array<[string, RegExp]> = [
  ["USD", /\$|(?<![\p{L}])(?:usd|dollars?|bucks?)(?![\p{L}])/gu],
  ["EUR", /€|(?<![\p{L}])(?:eur|euros?)(?![\p{L}])/gu],
  ["VND", /₫|(?<![\p{L}])(?:vnd|vnđ|đồng|dong|đ)(?![\p{L}])/gu],
];

// Filler words people put around a budget ("under 50 bucks", "tầm 500k").
const FILLER = /(?<![\p{L}])(?:under|about|around|max|dưới|khoảng|tầm|tối đa)(?![\p{L}])|[~≈]/gu;

function multiplierZeros(word: string): number | null {
  for (const [re, zeros] of MULTIPLIERS) if (re.test(word)) return zeros;
  return null;
}

function validGroups(groups: string[]): boolean {
  if (groups[0].length < 1 || groups[0].length > 3) return false;
  return groups.slice(1).every((g) => g.length === 3);
}

// Splits "1.200.000" / "45,50" / "1,234.56" into integer and fraction digits.
function splitNumber(num: string, hasMultiplier: boolean): { int: string; frac: string } | null {
  const dots = (num.match(/\./g) ?? []).length;
  const commas = (num.match(/,/g) ?? []).length;
  if (dots === 0 && commas === 0) return { int: num, frac: "" };

  if (dots > 0 && commas > 0) {
    // The last separator is the decimal one, the other groups thousands.
    const decimal = num.lastIndexOf(".") > num.lastIndexOf(",") ? "." : ",";
    const thousands = decimal === "." ? "," : ".";
    const [intPart, frac, ...rest] = num.split(decimal);
    if (rest.length > 0) return null;
    const groups = intPart.split(thousands);
    if (!validGroups(groups)) return null;
    return { int: groups.join(""), frac };
  }

  const sep = dots > 0 ? "." : ",";
  const parts = num.split(sep);
  if (parts.length > 2) {
    return validGroups(parts) ? { int: parts.join(""), frac: "" } : null;
  }
  const [intPart, after] = parts;
  if (intPart === "" || after === "") return null;
  // One separator followed by exactly three digits is a thousands separator
  // ("1.200", "1,200"), unless a multiplier makes it a decimal ("1.200k").
  if (!hasMultiplier && after.length === 3 && intPart !== "0" && intPart.length <= 3) {
    return { int: intPart + after, frac: "" };
  }
  return { int: intPart, frac: after };
}

/**
 * Parses amount text into integer minor units of `currency`.
 * Returns null when the text is not a clear, positive amount ≤ 10^12 minor
 * units, has more precision than the currency allows, or names a different
 * currency. Callers ask the user instead of guessing.
 */
export function parseAmount(raw: string, currency: string, minorDigits: number): number | null {
  let s = raw.normalize("NFC").toLowerCase().trim();
  if (!s) return null;

  const named = new Set<string>();
  for (const [code, re] of CURRENCY_MARKERS) {
    if (s.match(re)) {
      named.add(code);
      s = s.replace(re, " ");
    }
  }
  if (named.size > 1) return null;
  if (named.size === 1 && !named.has(currency.toUpperCase())) return null;

  s = s.replace(FILLER, " ").trim();
  if (/[-−–]/.test(s)) return null; // negatives and ranges ("50-100") are not amounts
  // "1 200 000" -> "1200000" (space as thousands separator)
  s = s.replace(/(\d)\s+(?=\d{3}(?!\d))/g, "$1");

  const m = /^(\d[\d.,]*)\s*(\p{L}+)?\s*(\d+)?$/u.exec(s);
  if (!m) return null;
  const [, numText, word, tail] = m;

  let zeros = 0;
  if (word !== undefined) {
    const z = multiplierZeros(word);
    if (z === null) return null;
    zeros = z;
  }
  if (tail !== undefined && word === undefined) return null;

  let int: string;
  let frac: string;
  if (tail !== undefined) {
    // "1tr2": the digits after the word are the next decimal places.
    if (!/^\d+$/.test(numText) || tail.length > zeros) return null;
    int = numText;
    frac = tail;
  } else {
    const parts = splitNumber(numText, word !== undefined);
    if (!parts || !/^\d+$/.test(parts.int) || !/^\d*$/.test(parts.frac)) return null;
    ({ int, frac } = parts);
  }

  const scale = zeros + minorDigits;
  frac = frac.replace(/0+$/, "");
  if (frac.length > scale) return null; // e.g. "45.5" đồng, "1.234" dollars
  const minor = BigInt(int + frac.padEnd(scale, "0"));
  if (minor <= 0n || minor > BigInt(MAX_MINOR)) return null;
  return Number(minor);
}

const LOCALES: Record<string, string> = { en: "en-US", vi: "vi-VN" };

/** Display only. Formats integer minor units with Intl for the group's locale. */
export function formatAmount(minor: number, currency: string, locale: string): string {
  if (!Number.isInteger(minor)) throw new Error(`amount must be integer minor units, got ${minor}`);
  const fmt = new Intl.NumberFormat(LOCALES[locale] ?? locale, { style: "currency", currency });
  // Always set for style "currency" (VND 0, USD 2).
  const digits = fmt.resolvedOptions().maximumFractionDigits!;
  return fmt.format(minor / 10 ** digits);
}
