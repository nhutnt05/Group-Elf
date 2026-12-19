// Product pages → wishlist price data (docs/03 §4, §9a). Pure, no I/O: the
// scrapers (Firecrawl, Anchor) are passed in, so the watcher logic is tested
// with mocks.
import { formatAmount, parseAmount } from "./money";

/** The structured output both scrapers are asked for (same schema, docs/03 §9a). */
export const PRODUCT_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "Product name" },
    price: {
      type: "string",
      description: 'Current selling price exactly as shown, with its currency symbol, e.g. "1.290.000₫" or "$45.99". One price, not a range.',
    },
    currency: { type: "string", description: "ISO 4217 code of that price, e.g. VND, USD" },
    inStock: { type: "boolean", description: "true if it can be bought now" },
    imageUrl: { type: "string", description: "Main product image URL" },
  },
  required: ["title"],
} as const;

export const PRODUCT_PROMPT =
  "Extract the main product on this page: its name, the current selling price (after discount) as shown, the currency, whether it is in stock, and the main image URL.";

/** Firecrawl results may be served from its cache this old (docs/03 §4: cache 6 h). */
export const SCRAPE_MAX_AGE_MS = 6 * 60 * 60 * 1000;

export type ScrapeSource = "firecrawl" | "anchor";

/** What we keep from a product page. `priceMinor` is set only when money.ts could parse it. */
export type Product = {
  title?: string;
  priceMinor?: number;
  inStock?: boolean;
  imageUrl?: string;
};

export type ScrapeResult =
  | { ok: true; source: ScrapeSource; product: Product }
  // configured=false: the API key is not set. Not the store's fault, so it
  // never counts as a failed check.
  | { ok: false; source: ScrapeSource; reason: string; configured: boolean };

export type Scraper = (url: string) => Promise<ScrapeResult>;

const str = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : undefined);

/** Only http(s) links are scraped or stored. */
export function isHttpUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Turns a scraper's JSON into a Product. The price text goes through
 * lib/money.parseAmount only; a price in another currency than the group's is
 * dropped (no conversions), as is anything money.ts can't read.
 */
export function normalizeProduct(raw: unknown, currency: string, minorDigits: number): Product {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const product: Product = {};

  const title = str(r.title);
  if (title) product.title = title.slice(0, 200);

  const priceText = str(r.price);
  const code = str(r.currency)?.toUpperCase();
  if (priceText && (!code || code === currency.toUpperCase())) {
    const minor = parseAmount(priceText, currency, minorDigits);
    if (minor !== null) product.priceMinor = minor;
  }

  if (typeof r.inStock === "boolean") product.inStock = r.inStock;

  const image = str(r.imageUrl);
  if (image && isHttpUrl(image)) product.imageUrl = image.slice(0, 1000);
  return product;
}

/** Parses the agent result Anchor returns: an object, or a JSON string of one. */
export function parseJsonResult(result: unknown): unknown {
  if (typeof result !== "string") return result;
  try {
    return JSON.parse(result);
  } catch {
    return undefined;
  }
}

export type CheckOutcome = {
  result: ScrapeResult;
  /** Firecrawl was tried (with a key) and gave no price. Two in a row → needsBrowser. */
  firecrawlMiss: boolean;
  /** Firecrawl was tried and found a price. Resets the miss counter. */
  firecrawlHit: boolean;
};

const hasPrice = (r: ScrapeResult) => r.ok && r.product.priceMinor !== undefined;

/**
 * docs/03 §9a: Firecrawl first; Anchor only as a fallback when Firecrawl
 * returns no price, or straight away for stores marked needsBrowser.
 */
export async function scrapeWithFallback(
  url: string,
  scrapers: { firecrawl: Scraper; anchor: Scraper },
  opts: { needsBrowser?: boolean } = {},
): Promise<CheckOutcome> {
  let first: ScrapeResult | undefined;
  let firecrawlMiss = false;
  if (!opts.needsBrowser) {
    first = await scrapers.firecrawl(url);
    if (hasPrice(first)) return { result: first, firecrawlMiss: false, firecrawlHit: true };
    firecrawlMiss = first.ok || first.configured;
  }
  const second = await scrapers.anchor(url);
  if (hasPrice(second) || !first) return { result: second, firecrawlMiss, firecrawlHit: false };
  // Neither found a price: keep what Firecrawl had (title, stock), else Anchor's answer.
  if (first.ok) return { result: first, firecrawlMiss, firecrawlHit: false };
  if (second.ok) return { result: second, firecrawlMiss, firecrawlHit: false };
  const result: ScrapeResult = {
    ok: false,
    source: "anchor",
    reason: `firecrawl: ${first.reason}; anchor: ${second.reason}`,
    configured: first.configured || second.configured,
  };
  return { result, firecrawlMiss, firecrawlHit: false };
}

/** One line for the agent prompt. Numbers are formatted here, never by the model. */
export function describeProduct(p: Product, currency: string, locale: string): string {
  const parts = [
    p.title ? `"${p.title.replace(/"/g, "'")}"` : "(no name found)",
    p.priceMinor !== undefined ? `price ${formatAmount(p.priceMinor, currency, locale)}` : "price unknown",
  ];
  if (p.inStock !== undefined) parts.push(p.inStock ? "in stock" : "out of stock");
  return parts.join(", ");
}

/** A ScrapeResult in the shape priceWatch.record stores (Convex validator). */
export function toCheckRecord(r: ScrapeResult) {
  return r.ok
    ? { ok: true as const, source: r.source, ...r.product }
    : { ok: false as const, reason: r.reason, configured: r.configured };
}
