// Demo helpers (docs/02 §7): internal only, for the live demo and judges.
// Run: npx convex run demo:forcePriceCheck '{"itemId":"...","fakePriceMinor":990000}'
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";

type CheckStatus = "recorded" | "failed" | "skipped" | "inactive";

/**
 * Runs the price watcher for one wishlist item now. With `fakePriceMinor`
 * (demo groups only) it records a SIMULATED price instead of scraping: the
 * snapshot source is "simulated" and the alert says "(simulated price drop)".
 */
export const forcePriceCheck = internalAction({
  args: { itemId: v.id("wishlistItems"), fakePriceMinor: v.optional(v.number()) },
  returns: v.object({
    status: v.union(v.literal("recorded"), v.literal("failed"), v.literal("skipped"), v.literal("inactive"), v.literal("no_watch")),
    notice: v.union(v.literal("drop"), v.literal("back_in_stock"), v.null()),
  }),
  handler: async (ctx, { itemId, fakePriceMinor }): Promise<{ status: CheckStatus | "no_watch"; notice: "drop" | "back_in_stock" | null }> => {
    const watchId: Id<"priceWatches"> | null = await ctx.runQuery(internal.priceWatch.byItem, { itemId });
    if (!watchId) return { status: "no_watch" as const, notice: null };
    return await ctx.runAction(internal.priceWatchRun.checkWatch, { watchId, fakePriceMinor });
  },
});
