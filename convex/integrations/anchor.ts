"use node";
// Anchor Browser (docs/03 §9a): FALLBACK only — a real cloud browser for store
// pages Firecrawl can't price (JS-heavy, bot walls). Same JSON schema as
// Firecrawl, via the perform-web-task tool. A task leaves its browser session
// open, so we create the session ourselves and always delete it in `finally`.
// Docs: https://docs.anchorbrowser.io/skill.md
import { client, Sessions, Tools } from "anchorbrowser";
import { env } from "../_generated/server";
import { isHttpUrl, normalizeProduct, parseJsonResult, PRODUCT_PROMPT, PRODUCT_SCHEMA, type ScrapeResult } from "../lib/product";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);
const fail = (reason: string, configured = true): ScrapeResult => ({ ok: false, source: "anchor", reason, configured });

/** Scrapes one product page with an AI browser agent. Never throws. */
export async function scrapeProductWithBrowser(url: string, currency: string, minorDigits: number): Promise<ScrapeResult> {
  const apiKey = env.ANCHORBROWSER_API_KEY;
  if (!apiKey) return fail("ANCHORBROWSER_API_KEY is not set", false);
  if (!isHttpUrl(url)) return fail("not an http(s) link");
  client.setConfig({ auth: () => apiKey });

  let sessionId: string | undefined;
  try {
    const session = await Sessions.createSession({ body: {} });
    sessionId = session.data?.id;
    if (!sessionId) return fail("no session id returned");

    const response = await Tools.performWebTask({
      body: { url, prompt: PRODUCT_PROMPT, output_schema: { ...PRODUCT_SCHEMA } },
      query: { sessionId },
    });
    const data: Record<string, unknown> = response.data ?? {};
    // docs/03 §9a: use the result only when the task succeeded.
    if (typeof data.status === "string" && data.status !== "success") return fail(`task status ${data.status}`);
    const raw = parseJsonResult(data.result);
    if (raw === undefined) return fail("no result");
    return { ok: true, source: "anchor", product: normalizeProduct(raw, currency, minorDigits) };
  } catch (err) {
    return fail(message(err));
  } finally {
    if (sessionId) {
      await Sessions.deleteSession({ path: { session_id: sessionId } }).catch((err: unknown) => {
        console.warn(`[anchor] session delete failed: ${message(err)}`);
      });
    }
  }
}
