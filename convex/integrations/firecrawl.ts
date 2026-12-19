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

export const FIRECRAWL_TIMEOUT_MS = 25_000;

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
    });
    if (doc.json === undefined) return { ok: false, source: "firecrawl", reason: "no JSON in the response", configured: true };
    return { ok: true, source: "firecrawl", product: normalizeProduct(doc.json, currency, minorDigits) };
  } catch (err) {
    return { ok: false, source: "firecrawl", reason: message(err), configured: true };
  }
}
