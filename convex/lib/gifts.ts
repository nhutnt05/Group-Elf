// Gift ideas (docs/03 §1.3 suggestGifts). Pure, no I/O: the search and the
// scrapers are passed in, so the whole flow is tested with mocks.
// Rule: every price shown comes from a scraped product page, parsed by
// lib/money; the model never writes a number here.
import { formatAmount } from "./money";
import { isHttpUrl, normalizeProduct, type Product, type ScrapeResult, type ScrapeSource } from "./product";

export const IDEAS = 3;
export const MAX_SCRAPES = 6; // pages read per request (Firecrawl JSON mode ≈ 5 credits each)
export const MAX_BROWSER = 2; // Anchor fallbacks per request
export const IDEAS_TTL_MS = 24 * 60 * 60 * 1000; // "@elf add 2" works for a day

/**
 * Sites a scraper can't price (login walls, app-only prices, social media).
 * Seen live 2026-12-20: Shopee pages gave no price, Facebook is refused.
 */
export const SKIP_DOMAINS = [
  "shopee.vn",
  "shopee.com",
  "lazada.vn",
  "tiktok.com",
  "facebook.com",
  "instagram.com",
  "youtube.com",
  "pinterest.com",
  "reddit.com",
];

export function skipped(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return SKIP_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return true;
  }
}

// Articles and gift guides list products but aren't one (seen live: zingnews, newsroom posts).
const ARTICLE = /(?:^|[/._-])(?:news|newsroom|blog|blogs|post|posts|tin-tuc|bai-viet|guide|guides|review|reviews|top-\d+|\d+-mon)(?:[/._-]|$)/i;

/**
 * How much a link looks like one product page: 0 = skip (home page, Google
 * redirect, article), higher = better. Pages are read best first.
 */
export function productScore(url: string): number {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 0;
  }
  const path = decodeURIComponent(u.pathname).toLowerCase();
  if (/(^|\.)google\./.test(u.hostname) || path === "/" || path === "") return 0;
  if (ARTICLE.test(path)) return 0;
  let score = 1;
  if (/\.html?$/.test(path) || /\/(?:p|dp|product|products|san-pham|sp)\//.test(path)) score += 2;
  const slug = path.split("/").filter(Boolean).pop() ?? "";
  if ((slug.match(/-/g) ?? []).length >= 3) score += 1; // "but-ky-picasso-903-rg"
  if (/(?:^|\/)(?:category|danh-muc|collections?|tag|search)(?:\/|$)/.test(path)) score -= 1; // listing pages
  return Math.max(score, 0.5);
}

/**
 * A shop's own search page lists many products with their prices: one scrape
 * gives real candidates (seen live 2026-12-20: Tiki search → 8 products with
 * price and product link in ~30 s). Only VND has a shop wired so far.
 */
export const SHOP_SEARCH: Record<string, { host: string; url: (q: string, budgetMinor?: number) => string }> = {
  VND: { host: "tiki.vn", url: (q) => `https://tiki.vn/search?q=${encodeURIComponent(q)}` },
  // New items, fixed price ("Buy It Now"): a price on the page is a price you can pay.
  // `_udhi` = eBay's max price (whole dollars), so the page lists things within the
  // budget. Seen live 2026-12-22 (read from the US): "gift" without it → 6 priced
  // products, none under $40; with `_udhi=40` → 7, all under $40.
  USD: {
    host: "ebay.com",
    url: (q, budgetMinor) =>
      `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(/gift/i.test(q) ? q : `${q} gift`)}&LH_BIN=1&LH_ItemCondition=1000` +
      (budgetMinor !== undefined && budgetMinor >= 100 ? `&_udhi=${Math.floor(budgetMinor / 100)}` : ""),
  },
};

export const LISTING_SCHEMA = {
  type: "object",
  properties: {
    products: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string", description: "Product name" },
          price: { type: "string", description: 'Current selling price exactly as shown, with its currency symbol, e.g. "359.000 ₫".' },
          url: { type: "string", description: "Link to this product's own page" },
          imageUrl: { type: "string", description: "Product image URL" },
        },
        required: ["title", "price", "url"],
      },
    },
  },
  required: ["products"],
} as const;

export const LISTING_PROMPT =
  "List the products shown in the search results, in order: name, current selling price as shown, link to the product page, image.";

export type Candidate = { title: string; url: string; priceMinor?: number; imageUrl?: string; inStock?: boolean; source: ScrapeSource };
export type ListingResult = { ok: true; source: ScrapeSource; items: Candidate[] } | { ok: false; reason: string; configured: boolean };

/**
 * Turns a scraped search page into candidates. Each price goes through
 * lib/money (via normalizeProduct); a link is kept only if it points to the
 * shop itself, so an extraction mistake can't send people elsewhere.
 */
export function readListing(raw: unknown, shopHost: string, currency: string, minorDigits: number, source: ScrapeSource): Candidate[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { products?: unknown }).products) ? (raw as { products: unknown[] }).products : [];
  const out: Candidate[] = [];
  for (const row of list.slice(0, 40)) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const product: Product = normalizeProduct(r, currency, minorDigits);
    let url: string | undefined;
    try {
      url = typeof r.url === "string" ? new URL(r.url, `https://${shopHost}/`).toString() : undefined;
    } catch {
      url = undefined;
    }
    if (!url || !isHttpUrl(url) || !product.title) continue;
    const host = new URL(url).hostname.toLowerCase();
    if (host !== shopHost && !host.endsWith(`.${shopHost}`)) continue;
    out.push({ title: product.title, url, priceMinor: product.priceMinor, imageUrl: product.imageUrl, source });
  }
  return out;
}

/** Round-robin over the lists (one per search), so 3 ideas aren't 3 of the same thing. */
export function interleave<T>(lists: readonly T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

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

/** Up to 2 shop searches, built in code from the hint, the likes and the budget words. */
export function searchQueries(args: { hint?: string; likes: readonly string[]; locale: "en" | "vi"; budgetText?: string }): string[] {
  const topics = [args.hint?.trim(), ...args.likes].filter((x): x is string => !!x && x.length >= 2);
  const unique = [...new Set(topics.map((t) => t.toLowerCase()))].slice(0, 2);
  if (unique.length === 0) unique.push(args.locale === "vi" ? "quà tặng" : "gift");
  // The person's own budget words ("500k", "$40"), so shops answer with things that fit.
  const budget = args.budgetText?.trim().replace(/^(?:dưới|under|below|tầm|khoảng|about|around)\s+/iu, "");
  return unique.map((t) =>
    args.locale === "vi" ? `${t}${budget ? ` giá dưới ${budget}` : ""}` : `${t}${/gift/i.test(t) ? "" : " gift"}${budget ? ` under ${budget}` : ""}`,
  );
}

/** Up to 3 ideas: priced, within budget, in stock, no avoided word, no duplicate names. */
export function pickIdeas(candidates: readonly Candidate[], budgetMinor: number | undefined, avoid: readonly string[]): Idea[] {
  const ideas: Idea[] = [];
  const titles = new Set<string>();
  const urls = new Set<string>();
  for (const c of candidates) {
    if (ideas.length >= IDEAS) break;
    const price = c.priceMinor;
    if (price === undefined || price <= 0 || (budgetMinor !== undefined && price > budgetMinor)) continue;
    if (c.inStock === false || conflicts(c.title, avoid)) continue;
    const key = fold(c.title);
    const link = c.url.replace(/[?#].*$/, "");
    if (titles.has(key) || urls.has(link)) continue;
    titles.add(key);
    urls.add(link);
    ideas.push({ title: clean(c.title).slice(0, 80), url: c.url, priceMinor: price, imageUrl: c.imageUrl, source: c.source });
  }
  return ideas;
}

/** Shop search pages first (Firecrawl), the same page in a real browser (Anchor) if that fails. */
export async function findIdeasInShops(args: {
  urls: readonly string[];
  budgetMinor?: number;
  avoid: readonly string[];
  read: (url: string) => Promise<ListingResult>;
  readWithBrowser: (url: string) => Promise<ListingResult>;
}): Promise<{ ideas: Idea[]; configured: boolean }> {
  const lists = await Promise.all(
    args.urls.map(async (url) => {
      const first = await args.read(url);
      if (first.ok && first.items.some((c) => c.priceMinor !== undefined)) return { items: first.items, configured: true };
      const second = await args.readWithBrowser(url);
      if (second.ok) return { items: second.items, configured: true };
      return { items: first.ok ? first.items : [], configured: first.ok || first.configured || second.configured };
    }),
  );
  return {
    ideas: pickIdeas(interleave(lists.map((l) => l.items)), args.budgetMinor, args.avoid),
    configured: lists.some((l) => l.configured),
  };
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
    if (seen.has(key) || skipped(h.url) || (h.title && conflicts(h.title, args.avoid))) return false;
    seen.add(key);
    return true;
  });
  const pages = hits
    .map((h, i) => ({ h, i, score: productScore(h.url) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i) // best first; search order breaks ties
    .slice(0, MAX_SCRAPES)
    .map((x) => x.h);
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
