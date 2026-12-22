// Facts about family members (docs/03 §5): sizes, allergies, likes. Pure, no I/O.
// Stored in the local `memories` table and in Supermemory (adapters/supermemory.ts).
// Warnings are written by code from these facts; the model only repeats them.
import { avoidTerms, conflicts } from "./gifts";

export const MAX_FACT_CHARS = 200;
export const MAX_FACTS = 50;

/**
 * One Supermemory namespace per member of a group (docs/03 §5). Convex ids
 * only: never a name, phone number or sender id. Supermemory v5 allows
 * letters, digits, "-", "_" and ":" up to 100 characters.
 */
export function memberNamespace(groupId: string, memberId: string): string {
  return `group:${groupId}:member:${memberId}`;
}

export const NAMESPACE_RE = /^[A-Za-z0-9_:-]{1,100}$/;

/** A fact as stored: one line, trimmed, at most 200 characters. Empty → null. */
export function cleanFact(text: string): string | null {
  const one = text.replace(/\s+/g, " ").trim().replace(/^["“']+|["”']+$/g, "").trim();
  return one ? one.slice(0, MAX_FACT_CHARS) : null;
}

// Accents and case ignored, for "same fact?" checks.
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export const sameFact = (a: string, b: string) => fold(a) === fold(b);

/** Local facts first, then remote ones not already there. */
export function mergeFacts(local: readonly string[], remote: readonly string[]): string[] {
  const out: string[] = [];
  for (const f of [...local, ...remote]) {
    const c = cleanFact(f);
    if (c && !out.some((o) => sameFact(o, c))) out.push(c);
  }
  return out.slice(0, MAX_FACTS);
}

// "size M", "size 40", "cỡ L", "số 38", "wears an M", "mặc size L".
const SIZE_RE = /(?:size|sz|cỡ|số|wears (?:an? )?|mặc)\s*([0-9]{1,3}(?:[.,]5)?|xxs|xs|s|m|l|xl|xxl|xxxl|[2-5]xl)(?![\p{L}\p{N}])/giu;

/** Sizes named in a text, upper-cased: "size M" → ["M"]. */
export function sizesIn(text: string): string[] {
  return [...new Set([...text.matchAll(SIZE_RE)].map((m) => m[1].toUpperCase().replace(",", ".")))];
}

/**
 * Heads-up lines for a new wish (docs/03 §5): the item names something the
 * person must avoid ("allergic to wool" vs "wool sweater"), or the wish says
 * a size different from the one on file. Empty when nothing clashes.
 */
export function wishWarnings(args: { forName: string; title: string; notes?: string; facts: readonly string[] }): string[] {
  const wish = `${args.title} ${args.notes ?? ""}`;
  const out: string[] = [];
  for (const fact of args.facts) {
    if (conflicts(wish, avoidTerms([fact]))) out.push(`${args.forName}: "${fact}"`);
  }
  const wishSizes = sizesIn(wish);
  if (wishSizes.length > 0) {
    for (const fact of args.facts) {
      const known = sizesIn(fact);
      if (known.length > 0 && !known.some((s) => wishSizes.includes(s))) out.push(`${args.forName}: "${fact}"`);
    }
  }
  return [...new Set(out)];
}

/** The tool-result sentence for warnings, or "" when there are none. */
export function warningNote(warnings: readonly string[]): string {
  return warnings.length ? ` Heads-up, mention it: ${warnings.join("; ")}.` : "";
}
