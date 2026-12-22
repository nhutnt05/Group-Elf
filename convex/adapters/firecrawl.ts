"use node";
// Firecrawl (docs/03 §4): product page → {title, price, currency, inStock,
// imageUrl} with JSON-mode extraction (5 credits a page). The price text is
// parsed by lib/money only. Docs: https://docs.firecrawl.dev/features/llm-extract
import Firecrawl from "@mendable/firecrawl-js";
import { env } from "../_generated/server";
import {
  isHttpUrl,
  normalizeProduct,
  PRODUCT_PROMPT,
  PRODUCT_SCHEMA,
  SCRAPE_MAX_AGE_MS,
  type ScrapeResult,
} from "../lib/product";
import { LISTING_PROMPT, LISTING_SCHEMA, type ListingResult, readListing } from "../lib/gifts";

export const FIRECRAWL_TIMEOUT_MS = 25_000;

/**
 * Read shop pages from the group's own country. Without it Firecrawl's browser
 * can sit anywhere: seen live 2026-12-22, eBay showed every price in yen
 * ("1,047 円") and no USD price could be read. SDK 4.61 ScrapeOptions
 * `location: { country, languages }` (https://docs.firecrawl.dev/features/scrape).
 */
export function locationFor(currency: string): { country: string; languages: string[] } | undefined {
  if (currency === "USD") return { country: "US", languages: ["en-US"] };
  if (currency === "VND") return { country: "VN", languages: ["vi-VN"] };
  return undefined;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);

/**
 * Scrapes one product page. Never throws: failures come back as ok=false.
 * `maxAgeMs` lets Firecrawl answer from its cache (docs/03 §4: 6 h).
 */
export async function scrapeProduct(
  url: string,
  currency: string,
  minorDigits: number,
  opts: { maxAgeMs?: number } = {},
): Promise<ScrapeResult> {
  const apiKey = env.FIRECRAWL_API_KEY;
  if (!apiKey) return { ok: false, source: "firecrawl", reason: "FIRECRAWL_API_KEY is not set", configured: false };
  if (!isHttpUrl(url)) return { ok: false, source: "firecrawl", reason: "not an http(s) link", configured: true };
  try {
    const firecrawl = new Firecrawl({ apiKey });
    const doc = await firecrawl.scrape(url, {
      formats: [{ type: "json", schema: PRODUCT_SCHEMA as unknown as Record<string, unknown>, prompt: PRODUCT_PROMPT }],
      onlyMainContent: true,
      timeout: FIRECRAWL_TIMEOUT_MS,
      maxAge: opts.maxAgeMs ?? SCRAPE_MAX_AGE_MS,
      location: locationFor(currency),
    });
    if (doc.json === undefined) return { ok: false, source: "firecrawl", reason: "no JSON in the response", configured: true };
    return { ok: true, source: "firecrawl", product: normalizeProduct(doc.json, currency, minorDigits) };
  } catch (err) {
    return { ok: false, source: "firecrawl", reason: message(err), configured: true };
  }
}

/** A shop search page can take 30–60 s to render (seen live: Tiki ~30 s). */
export const LISTING_TIMEOUT_MS = 50_000;

/**
 * A shop's own search results page → products with prices (gift ideas). Same
 * JSON-mode extraction as scrapeProduct, with a list schema. Never throws.
 */
export async function scrapeListing(url: string, shopHost: string, currency: string, minorDigits: number): Promise<ListingResult> {
  const apiKey = env.FIRECRAWL_API_KEY;
  if (!apiKey) return { ok: false, reason: "FIRECRAWL_API_KEY is not set", configured: false };
  try {
    const firecrawl = new Firecrawl({ apiKey });
    const doc = await firecrawl.scrape(url, {
      formats: [{ type: "json", schema: LISTING_SCHEMA as unknown as Record<string, unknown>, prompt: LISTING_PROMPT }],
      onlyMainContent: true,
      timeout: LISTING_TIMEOUT_MS,
      maxAge: SCRAPE_MAX_AGE_MS,
      location: locationFor(currency),
    });
    if (doc.json === undefined) return { ok: false, reason: "no JSON in the response", configured: true };
    return { ok: true, source: "firecrawl", items: readListing(doc.json, shopHost, currency, minorDigits, "firecrawl") };
  } catch (err) {
    return { ok: false, reason: message(err), configured: true };
  }
}

export type ShopHit = { url: string; title?: string };

/**
 * Web search for shop pages (docs/03 §1.3 suggestGifts). Search only, no
 * scrape here: 2 credits per 10 results. Each hit is then read with
 * scrapeProduct (JSON mode), whose price parsing is already proven.
 * Docs: https://docs.firecrawl.dev/features/search
 *   `firecrawl.search('firecrawl', { limit: 3, ... })`; "access web results with `result.web`";
 *   API reference: `country` "ISO country code for geo-targeting search results".
 * Never throws.
 */
export async function searchShops(
  query: string,
  opts: { limit: number; country?: string; excludeDomains?: string[]; includeDomains?: string[] },
): Promise<{ ok: true; hits: ShopHit[] } | { ok: false; reason: string; configured: boolean }> {
  const apiKey = env.FIRECRAWL_API_KEY;
  if (!apiKey) return { ok: false, reason: "FIRECRAWL_API_KEY is not set", configured: false };
  try {
    const firecrawl = new Firecrawl({ apiKey });
    const res = await firecrawl.search(query, {
      limit: opts.limit,
      country: opts.country,
      excludeDomains: opts.includeDomains ? undefined : opts.excludeDomains,
      includeDomains: opts.includeDomains,
      timeout: FIRECRAWL_TIMEOUT_MS,
    });
    const hits: ShopHit[] = [];
    for (const r of res.web ?? []) {
      const url = "url" in r && typeof r.url === "string" ? r.url : "metadata" in r ? r.metadata?.sourceURL : undefined;
      const title = "title" in r && typeof r.title === "string" ? r.title : undefined;
      if (url && isHttpUrl(url)) hits.push({ url, title });
    }
    return { ok: true, hits };
  } catch (err) {
    return { ok: false, reason: message(err), configured: true };
  }
}
