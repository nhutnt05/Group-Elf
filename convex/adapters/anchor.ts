"use node";
// Anchor Browser (docs/03 §9a): FALLBACK only — a real cloud browser for store
// pages Firecrawl can't price (JS-heavy, bot walls). Same JSON schema as
// Firecrawl, via the perform-web-task tool. A task leaves its browser session
// open, so we create the session ourselves and always delete it in `finally`.
// Docs: https://docs.anchorbrowser.io/skill.md
import { client, Sessions, Tools } from "anchorbrowser";
import { env } from "../_generated/server";
import { LISTING_PROMPT, LISTING_SCHEMA, type ListingResult, readListing } from "../lib/gifts";
import { isHttpUrl, normalizeProduct, parseJsonResult, PRODUCT_PROMPT, PRODUCT_SCHEMA, type ScrapeResult } from "../lib/product";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);
const fail = (reason: string, configured = true): ScrapeResult => ({ ok: false, source: "anchor", reason, configured });

type TaskResult = { ok: true; raw: unknown } | { ok: false; reason: string; configured: boolean };

/** One perform-web-task in its own session, always deleted. Never throws. */
async function runWebTask(url: string, prompt: string, schema: Record<string, unknown>): Promise<TaskResult> {
  const apiKey = env.ANCHORBROWSER_API_KEY;
  if (!apiKey) return { ok: false, reason: "ANCHORBROWSER_API_KEY is not set", configured: false };
  if (!isHttpUrl(url)) return { ok: false, reason: "not an http(s) link", configured: true };
  client.setConfig({ auth: () => apiKey });

  let sessionId: string | undefined;
  try {
    const session = await Sessions.createSession({ body: {} });
    sessionId = session.data?.id;
    if (!sessionId) return { ok: false, reason: "no session id returned", configured: true };

    const response = await Tools.performWebTask({ body: { url, prompt, output_schema: schema }, query: { sessionId } });
    const data: Record<string, unknown> = response.data ?? {};
    // docs/03 §9a: use the result only when the task succeeded.
    if (typeof data.status === "string" && data.status !== "success") return { ok: false, reason: `task status ${data.status}`, configured: true };
    const raw = parseJsonResult(data.result);
    if (raw === undefined) return { ok: false, reason: "no result", configured: true };
    return { ok: true, raw };
  } catch (err) {
    return { ok: false, reason: message(err), configured: true };
  } finally {
    if (sessionId) {
      await Sessions.deleteSession({ path: { session_id: sessionId } }).catch((err: unknown) => {
        console.warn(`[anchor] session delete failed: ${message(err)}`);
      });
    }
  }
}

/** Scrapes one product page with an AI browser agent. Never throws. */
export async function scrapeProductWithBrowser(url: string, currency: string, minorDigits: number): Promise<ScrapeResult> {
  const r = await runWebTask(url, PRODUCT_PROMPT, { ...PRODUCT_SCHEMA });
  if (!r.ok) return fail(r.reason, r.configured);
  return { ok: true, source: "anchor", product: normalizeProduct(r.raw, currency, minorDigits) };
}

/** A shop's search page in a real browser (gift ideas fallback). Never throws. */
export async function scrapeListingWithBrowser(url: string, shopHost: string, currency: string, minorDigits: number): Promise<ListingResult> {
  const r = await runWebTask(url, LISTING_PROMPT, { ...LISTING_SCHEMA });
  if (!r.ok) return r;
  return { ok: true, source: "anchor", items: readListing(r.raw, shopHost, currency, minorDigits, "anchor") };
}
