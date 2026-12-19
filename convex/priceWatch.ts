// Price watcher state (docs/02 §6, docs/03 §4). The scraping runs in Node
// (priceWatchRun.ts); everything that reads or writes the database is here, so
// the watcher logic is tested with mocked scrape results.
import { type Infer, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { logActivity } from "./activity";
import { formatAmount } from "./lib/money";
import { type PriceNotice, shouldNotify } from "./lib/priceRule";
import { enqueue } from "./outbox";

/** Watches checked less than this long ago are skipped by the 6-hourly cron. */
export const RECHECK_AFTER_MS = 6 * 60 * 60 * 1000 - 10 * 60 * 1000;
/** At most this many pages per cron run (credits). */
export const BATCH = 25;
/** docs/03 §4: 3 failed checks in a row → the watch stops. */
export const MAX_FAILURES = 3;
/** docs/03 §9a: 2 Firecrawl checks with no price in a row → Anchor first. */
export const MISSES_FOR_BROWSER = 2;

export const outcomeValidator = v.union(
  v.object({
    ok: v.literal(true),
    source: v.union(v.literal("firecrawl"), v.literal("anchor"), v.literal("simulated")),
    title: v.optional(v.string()),
    priceMinor: v.optional(v.number()),
    inStock: v.optional(v.boolean()),
    imageUrl: v.optional(v.string()),
  }),
  v.object({ ok: v.literal(false), reason: v.string(), configured: v.boolean() }),
);
export type CheckRecord = Infer<typeof outcomeValidator>;

const noticeValidator = v.union(v.literal("drop"), v.literal("back_in_stock"), v.null());
const recordResultValidator = v.object({
  status: v.union(v.literal("recorded"), v.literal("failed"), v.literal("skipped"), v.literal("inactive")),
  notice: noticeValidator,
});

const watchable = (item: Doc<"wishlistItems"> | null) => !!item && (item.status === "open" || item.status === "claimed");

/** Active watches due for a check, oldest first. Demo groups are never scraped by the cron. */
export const due = internalQuery({
  args: { now: v.number() },
  returns: v.array(v.id("priceWatches")),
  handler: async (ctx, { now }) => {
    const active = await ctx.db
      .query("priceWatches")
      .withIndex("by_active", (q) => q.eq("active", true))
      .collect();
    const stale = active
      .filter((w) => (w.lastCheckedAt ?? 0) <= now - RECHECK_AFTER_MS)
      .sort((a, b) => (a.lastCheckedAt ?? 0) - (b.lastCheckedAt ?? 0));
    const ids: Id<"priceWatches">[] = [];
    for (const w of stale) {
      if (ids.length >= BATCH) break;
      const item = await ctx.db.get("wishlistItems", w.itemId);
      const group = item ? await ctx.db.get("groups", item.groupId) : null;
      if (!group?.isDemo) ids.push(w._id);
    }
    return ids;
  },
});

/** What the Node scraper needs for one watch. Null when it should not be checked. */
export const target = internalQuery({
  args: { watchId: v.id("priceWatches") },
  returns: v.union(
    v.null(),
    v.object({
      url: v.string(),
      currency: v.string(),
      minorDigits: v.number(),
      needsBrowser: v.boolean(),
      isDemo: v.boolean(),
    }),
  ),
  handler: async (ctx, { watchId }) => {
    const watch = await ctx.db.get("priceWatches", watchId);
    if (!watch?.active) return null;
    const item = await ctx.db.get("wishlistItems", watch.itemId);
    if (!item) return null;
    const group = await ctx.db.get("groups", item.groupId);
    if (!group) return null;
    return {
      url: watch.url,
      currency: group.currency,
      minorDigits: group.minorDigits,
      needsBrowser: watch.needsBrowser ?? false,
      isDemo: group.isDemo,
    };
  },
});

/** The watch for a wishlist item (demo.forcePriceCheck). */
export const byItem = internalQuery({
  args: { itemId: v.id("wishlistItems") },
  returns: v.union(v.null(), v.id("priceWatches")),
  handler: async (ctx, { itemId }) => {
    const watch = await ctx.db
      .query("priceWatches")
      .withIndex("by_item", (q) => q.eq("itemId", itemId))
      .first();
    return watch?._id ?? null;
  },
});

function alertText(notice: PriceNotice, group: Doc<"groups">, title: string, member: string, price?: number, prev?: number) {
  const fmt = (m: number) => formatAmount(m, group.currency, group.locale);
  const vi = group.locale === "vi";
  if (notice === "back_in_stock") return vi ? `📦 ${title} cho ${member} có hàng lại rồi!` : `📦 ${title} for ${member} is back in stock!`;
  return vi
    ? `📉 ${title} cho ${member} giảm còn ${fmt(price!)} (trước ${fmt(prev!)})`
    : `📉 ${title} for ${member} dropped to ${fmt(price!)} (was ${fmt(prev!)})`;
}

const SIMULATED = " (simulated price drop)";

/**
 * Applies one check to a watch: snapshot, watch + item state, failure
 * counters, and a 📉 / 📦 message to the group when lib/priceRule says so.
 */
export async function recordCheck(
  ctx: MutationCtx,
  watchId: Id<"priceWatches">,
  check: CheckRecord,
  flags: { firecrawlMiss?: boolean; firecrawlHit?: boolean } = {},
): Promise<Infer<typeof recordResultValidator>> {
  const watch = await ctx.db.get("priceWatches", watchId);
  if (!watch) return { status: "skipped", notice: null };
  const item = await ctx.db.get("wishlistItems", watch.itemId);
  const group = item ? await ctx.db.get("groups", item.groupId) : null;
  if (!watch.active) return { status: "inactive", notice: null };
  if (!item || !group || !watchable(item)) {
    // Bought or removed: nothing left to watch.
    await ctx.db.patch("priceWatches", watchId, { active: false });
    return { status: "inactive", notice: null };
  }

  const now = Date.now();
  const misses = flags.firecrawlHit ? 0 : (watch.firecrawlMisses ?? 0) + (flags.firecrawlMiss ? 1 : 0);
  const counters = {
    firecrawlMisses: misses,
    ...(misses >= MISSES_FOR_BROWSER ? { needsBrowser: true } : {}),
  };

  const found = check.ok && (check.priceMinor !== undefined || check.inStock !== undefined);
  if (!found) {
    // A missing API key is not the store's fault: don't count it.
    const counts = check.ok || check.configured;
    const failures = (watch.failures ?? 0) + (counts ? 1 : 0);
    await ctx.db.patch("priceWatches", watchId, {
      ...counters,
      failures,
      lastCheckedAt: now,
      ...(failures >= MAX_FAILURES ? { active: false } : {}),
    });
    if (!check.ok) console.warn(`[price] check failed: ${check.reason}`);
    return { status: "failed", notice: null };
  }

  const next = { priceMinor: check.priceMinor, inStock: check.inStock };
  const snapshotId = await ctx.db.insert("priceSnapshots", { watchId, ...next, checkedAt: now, source: check.source });

  const notice = shouldNotify({ priceMinor: watch.lastPriceMinor, inStock: watch.lastInStock }, next, watch.lastNotifiedPriceMinor);
  const price = check.priceMinor;
  await ctx.db.patch("priceWatches", watchId, {
    ...counters,
    failures: 0,
    lastCheckedAt: now,
    ...(price !== undefined
      ? { lastPriceMinor: price, lowestPriceMinor: Math.min(price, watch.lowestPriceMinor ?? price) }
      : {}),
    ...(check.inStock !== undefined ? { lastInStock: check.inStock } : {}),
    ...(notice === "drop" ? { lastNotifiedPriceMinor: price } : {}),
  });
  await ctx.db.patch("wishlistItems", item._id, {
    ...(price !== undefined ? { priceMinor: price } : {}),
    ...(check.inStock !== undefined ? { inStock: check.inStock } : {}),
    ...(!item.imageUrl && check.imageUrl ? { imageUrl: check.imageUrl } : {}),
  });

  if (notice) {
    const member = (await ctx.db.get("members", item.forMemberId))?.displayName ?? "someone";
    const simulated = check.source === "simulated" ? SIMULATED : "";
    const text = alertText(notice, group, item.title, member, price, watch.lastPriceMinor) + simulated;
    await logActivity(ctx, group._id, notice === "drop" ? "📉" : "📦", text.replace(/^\S+ /u, ""));
    if (!group.paused) {
      await enqueue(ctx, {
        group,
        target: { kind: "space", spaceId: group.photonSpaceId },
        text,
        kind: "proactive",
        dedupeKey: `price:${snapshotId}`, // one alert per snapshot
      });
    }
  }
  return { status: "recorded", notice };
}

export const record = internalMutation({
  args: {
    watchId: v.id("priceWatches"),
    check: outcomeValidator,
    firecrawlMiss: v.optional(v.boolean()),
    firecrawlHit: v.optional(v.boolean()),
  },
  returns: recordResultValidator,
  handler: async (ctx, { watchId, check, firecrawlMiss, firecrawlHit }) =>
    await recordCheck(ctx, watchId, check, { firecrawlMiss, firecrawlHit }),
});
