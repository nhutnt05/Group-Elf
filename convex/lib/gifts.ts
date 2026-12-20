// Gift ideas (docs/03 §1.3 suggestGifts). Pure, no I/O: the search and the
// scrapers are passed in, so the whole flow is tested with mocks.
// Rule: every price shown comes from a scraped product page, parsed by
// lib/money; the model never writes a number here.
import { formatAmount } from "./money";
import type { Product, ScrapeResult } from "./product";

export const IDEAS = 3;
export const MAX_SCRAPES = 6; // pages read per request (Firecrawl JSON mode ≈ 5 credits each)
export const MAX_BROWSER = 2; // Anchor fallbacks per request
export const IDEAS_TTL_MS = 24 * 60 * 60 * 1000; // "@elf add 2" works for a day

export type Idea = { title: string; url: string; priceMinor: number; imageUrl?: string; source: "firecrawl" | "anchor" };
export type SearchHit = { url: string; title?: string };

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

// Unicode-aware word edges: `\b` does not see "và" as a word.
const SPLIT = /\s*(?:,|;|\/|(?<![\p{L}])(?:and|or|và|hoặc|với)(?![\p{L}]))\s*/iu;
const STOP = /[.!?()[\]{}"“”]/u;

function after(fact: string, re: RegExp): string[] {
  const out: string[] = [];
  for (const m of fact.matchAll(re)) {
    const rest = (m[1] ?? "").split(STOP)[0];
    for (const part of rest.split(SPLIT)) {
      const term = clean(part).replace(/^(?:the|a|an|đồ|món|các|những)\s+/iu, "");
      if (term.length >= 2 && term.length <= 40) out.push(term.toLowerCase());
    }
  }
  return out;
}

// "allergic to wool", "dị ứng len", "doesn't like perfume", "không thích nước hoa", "hates X", "ghét X", "can't eat nuts".
const AVOID_RE =
  /(?:allergic to|allergy to|allergies to|doesn'?t like|does not like|dislikes?|hates?|can'?t eat|cannot eat|no more|dị ứng(?: với)?|không thích|ghét|không ăn được|kiêng)\s+([^.!?;()]+)/giu;
// "likes jazz", "loves running", "into board games", "thích đọc sách", "mê cà phê". Not "không thích".
const LIKE_RE = /(?<!doesn'?t |does not |không |\p{L})(?:likes?|loves?|is into|enjoys?|thích|mê|đam mê)\s+([^.!?;()]+)/giu;

/** Words a gift must not contain, from facts like "allergic to wool". */
export function avoidTerms(facts: readonly string[]): string[] {
  return [...new Set(facts.flatMap((f) => after(f, AVOID_RE)))];
}

/** What the person likes, to steer the search. */
export function likeTerms(facts: readonly string[]): string[] {
  return [...new Set(facts.flatMap((f) => after(f, LIKE_RE)))];
}

/** True when the product name names something to avoid (whole words, accents ignored). */
export function conflicts(title: string, avoid: readonly string[]): boolean {
  const t = ` ${fold(title).replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  return avoid.some((term) => {
    const w = fold(term).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    return w.length >= 2 && t.includes(` ${w} `);
  });
}

/** Up to 2 shop searches, built in code from the hint and the person's likes. */
export function searchQueries(args: { hint?: string; likes: readonly string[]; locale: "en" | "vi" }): string[] {
  const topics = [args.hint?.trim(), ...args.likes].filter((x): x is string => !!x && x.length >= 2);
  const unique = [...new Set(topics.map((t) => t.toLowerCase()))].slice(0, 2);
  if (unique.length === 0) unique.push(args.locale === "vi" ? "quà tặng" : "gift");
  return unique.map((t) => (args.locale === "vi" ? `mua ${t} quà tặng giá tốt` : `buy ${t} gift`));
}

/**
 * Scrapes search hits until it has enough priced ideas within budget that
 * don't clash with the facts. Firecrawl first; Anchor for up to MAX_BROWSER
 * pages Firecrawl couldn't price.
 */
export async function findIdeas(args: {
  hits: readonly SearchHit[];
  budgetMinor?: number;
  avoid: readonly string[];
  scrape: (url: string) => Promise<ScrapeResult>;
  browser: (url: string) => Promise<ScrapeResult>;
}): Promise<Idea[]> {
  const seen = new Set<string>();
  const hits = args.hits.filter((h) => {
    const key = h.url.replace(/[?#].*$/, "");
    if (seen.has(key) || (h.title && conflicts(h.title, args.avoid))) return false;
    seen.add(key);
    return true;
  });
  const pages = hits.slice(0, MAX_SCRAPES);
  const first = await Promise.all(pages.map((h) => args.scrape(h.url)));

  const fits = (p: Product): p is Product & { priceMinor: number } =>
    p.priceMinor !== undefined &&
    p.priceMinor > 0 &&
    (args.budgetMinor === undefined || p.priceMinor <= args.budgetMinor) &&
    p.inStock !== false &&
    !!p.title &&
    !conflicts(p.title, args.avoid);

  const ideas: Idea[] = [];
  const titles = new Set<string>();
  const take = (url: string, r: ScrapeResult) => {
    if (!r.ok || !fits(r.product) || ideas.length >= IDEAS) return;
    const key = fold(r.product.title!);
    if (titles.has(key)) return;
    titles.add(key);
    ideas.push({ title: clean(r.product.title!).slice(0, 80), url, priceMinor: r.product.priceMinor, imageUrl: r.product.imageUrl, source: r.source });
  };
  pages.forEach((h, i) => take(h.url, first[i]));

  if (ideas.length < IDEAS) {
    // Pages with no price from Firecrawl (JS-heavy shops): try a real browser.
    const retry = pages.filter((_, i) => first[i].ok ? first[i].product.priceMinor === undefined : first[i].configured).slice(0, MAX_BROWSER);
    const second = await Promise.all(retry.map((h) => args.browser(h.url)));
    retry.forEach((h, i) => take(h.url, second[i]));
  }
  return ideas;
}

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** The chat message with the ideas. Prices formatted here, from scraped data. */
export function ideasText(args: {
  forName: string;
  ideas: readonly Idea[];
  currency: string;
  locale: "en" | "vi";
  budgetMinor?: number;
}): string {
  const money = (m: number) => formatAmount(m, args.currency, args.locale);
  const budget = args.budgetMinor !== undefined ? ` (≤ ${money(args.budgetMinor)})` : "";
  const head =
    args.locale === "vi" ? `🎁 Ý tưởng quà cho ${args.forName}${budget}:` : `🎁 Gift ideas for ${args.forName}${budget}:`;
  const lines = args.ideas.map((i, n) => `${n + 1}. ${i.title} — ${money(i.priceMinor)} (${host(i.url)})`);
  const n = args.ideas.length;
  const tail =
    args.locale === "vi"
      ? `Nói “@elf thêm ${n > 1 ? "2" : "1"}” để đưa vào wishlist. Giá lấy từ trang shop lúc này.`
      : `Say “@elf add ${n > 1 ? "2" : "1"}” to put one on the wishlist. Prices read from the shop pages just now.`;
  return [head, ...lines, tail].join("\n");
}
