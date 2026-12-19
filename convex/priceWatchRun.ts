"use node";
// priceWatch.run (docs/02 §6): every 6 h, re-scrape watched product links —
// Firecrawl first, Anchor Browser as the fallback (docs/03 §4, §9a) — and hand
// each result to priceWatch.record, which writes the snapshot and the alert.
import { type Infer, v } from "convex/values";
import { internal } from "./_generated/api";
import { type ActionCtx, internalAction } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { scrapeProductWithBrowser } from "./integrations/anchor";
import { scrapeProduct } from "./integrations/firecrawl";
import { captureError } from "./integrations/sentry";
import { scrapeWithFallback, toCheckRecord } from "./lib/product";

const checkResult = v.object({
  status: v.union(v.literal("recorded"), v.literal("failed"), v.literal("skipped"), v.literal("inactive")),
  notice: v.union(v.literal("drop"), v.literal("back_in_stock"), v.null()),
});

type CheckResult = Infer<typeof checkResult>;

async function check(
  ctx: ActionCtx,
  watchId: Id<"priceWatches">,
  opts: { fakePriceMinor?: number; skipFirecrawl?: boolean },
): Promise<CheckResult> {
  const t = await ctx.runQuery(internal.priceWatch.target, { watchId });
  if (!t) return { status: "skipped" as const, notice: null };

  if (opts.fakePriceMinor !== undefined) {
    // Demo only: a simulated price, labelled "simulated" everywhere it shows.
    if (!t.isDemo) throw new Error("fakePriceMinor is only allowed in demo groups");
    if (!Number.isInteger(opts.fakePriceMinor) || opts.fakePriceMinor <= 0) throw new Error("fakePriceMinor must be a positive integer");
    return await ctx.runMutation(internal.priceWatch.record, {
      watchId,
      check: { ok: true, source: "simulated", priceMinor: opts.fakePriceMinor, inStock: true },
    });
  }

  const outcome = await scrapeWithFallback(
    t.url,
    {
      firecrawl: (url) => scrapeProduct(url, t.currency, t.minorDigits),
      anchor: (url) => scrapeProductWithBrowser(url, t.currency, t.minorDigits),
    },
    { needsBrowser: t.needsBrowser || opts.skipFirecrawl },
  );
  return await ctx.runMutation(internal.priceWatch.record, {
    watchId,
    check: toCheckRecord(outcome.result),
    firecrawlMiss: outcome.firecrawlMiss,
    firecrawlHit: outcome.firecrawlHit,
  });
}

/** One watch. `skipFirecrawl`: Firecrawl just missed on this link (new wish), go to Anchor. */
export const checkWatch = internalAction({
  args: {
    watchId: v.id("priceWatches"),
    fakePriceMinor: v.optional(v.number()),
    skipFirecrawl: v.optional(v.boolean()),
  },
  returns: checkResult,
  handler: async (ctx, { watchId, fakePriceMinor, skipFirecrawl }): Promise<CheckResult> => await check(ctx, watchId, { fakePriceMinor, skipFirecrawl }),
});

/** The 6-hourly cron: every due watch, one at a time (credits, rate limits). */
export const runAll = internalAction({
  args: {},
  returns: v.object({ checked: v.number(), alerts: v.number() }),
  handler: async (ctx): Promise<{ checked: number; alerts: number }> => {
    const ids: Id<"priceWatches">[] = await ctx.runQuery(internal.priceWatch.due, { now: Date.now() });
    let alerts = 0;
    for (const watchId of ids) {
      try {
        const r = await check(ctx, watchId, {});
        if (r.notice) alerts++;
      } catch (err) {
        console.error(`[price] watch check crashed: ${err instanceof Error ? err.message : String(err)}`);
        await captureError(err, { where: "priceWatch.run", watchId });
      }
    }
    console.log(`[price] checked ${ids.length}, alerts ${alerts}`);
    return { checked: ids.length, alerts };
  },
});
