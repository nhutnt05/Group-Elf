// Demo helpers (docs/02 §7): internal only, for the live demo and judges.
// Run: npx convex run demo:forcePriceCheck '{"itemId":"...","fakePriceMinor":990000}'
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation } from "./_generated/server";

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

const DEMO_TOKEN = "demo";
const DAY = 24 * 60 * 60 * 1000;

/**
 * Creates the "Nguyen Family 🎄" demo group behind /g/demo (docs/02 §7):
 * 5 members, 4 wishes (one with a price history), 3 expenses, 1 event.
 * Idempotent: an existing demo group is left as it is.
 * Run: npx convex run demo:seed
 */
export const seed = internalMutation({
  args: {},
  returns: v.object({ shareToken: v.string(), created: v.boolean() }),
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("groups")
      .withIndex("by_share", (q) => q.eq("shareToken", DEMO_TOKEN))
      .first();
    if (existing) return { shareToken: DEMO_TOKEN, created: false };

    const now = Date.now();
    const groupId = await ctx.db.insert("groups", {
      photonSpaceId: "demo",
      name: "Nguyen Family 🎄",
      currency: "VND",
      minorDigits: 0,
      shareToken: DEMO_TOKEN,
      locale: "vi",
      channel: "web",
      timezone: "Asia/Ho_Chi_Minh",
      paused: false,
      quietStartHour: 22,
      quietEndHour: 8,
      isDemo: true,
      createdAt: now,
    });
    const names: Array<[string, string[]]> = [["Linh", []], ["Minh", []], ["Mẹ", ["mom"]], ["Bố", ["dad"]], ["Bà ngoại", ["grandma"]]];
    const ids: Id<"members">[] = [];
    for (const [i, [displayName, aliases]] of names.entries()) {
      ids.push(
        await ctx.db.insert("members", {
          groupId,
          // Demo people have no phone behind them; grandma isn't in the chat.
          senderHash: i === 4 ? `offline:demo-${i}` : `demo:${i}`,
          displayName,
          aliases,
          isBot: false,
          joinedAt: now - (10 - i) * DAY,
        }),
      );
    }
    const [linh, minh, me, bo, ba] = ids;
    const wish = (forMemberId: Id<"members">, title: string, extra: Partial<Doc<"wishlistItems">> = {}) =>
      ctx.db.insert("wishlistItems", { groupId, forMemberId, addedByMemberId: linh, title, status: "open", createdAt: now - 3 * DAY, ...extra });

    const scarf = await wish(me, "Khăn len đỏ", { notes: "màu đỏ đô", budgetMinor: 500_000, url: "https://example.com/khan-len-do", priceMinor: 459_000, inStock: true });
    await wish(me, "Nồi chiên không dầu", { status: "claimed", claimedByMemberId: minh, budgetMinor: 1_500_000 });
    await wish(bo, "Sách “Nhà giả kim”", { addedByMemberId: minh, notes: "bìa cứng" });
    await wish(ba, "Máy massage cổ", { budgetMinor: 800_000 });

    const watchId = await ctx.db.insert("priceWatches", {
      itemId: scarf,
      url: "https://example.com/khan-len-do",
      lastPriceMinor: 459_000,
      lowestPriceMinor: 459_000,
      lastCheckedAt: now - DAY,
      lastInStock: true,
      active: true, // the cron skips demo groups; demo.forcePriceCheck simulates drops
    });
    for (const [daysAgo, priceMinor] of [[3, 560_000], [2, 560_000], [1.5, 520_000], [1, 459_000]] as const) {
      await ctx.db.insert("priceSnapshots", { watchId, priceMinor, inStock: true, checkedAt: now - daysAgo * DAY, source: "simulated" });
    }

    const spend = (paidByMemberId: Id<"members">, amountMinor: number, description: string, daysAgo: number) =>
      ctx.db.insert("expenses", { groupId, paidByMemberId, amountMinor, description, splitAmong: [linh, minh, me, bo], deleted: false, createdAt: now - daysAgo * DAY });
    await spend(linh, 1_200_000, "Cây thông Noel", 4);
    await spend(minh, 340_000, "Đèn trang trí", 3);
    await spend(bo, 2_000_000, "Đặt bàn nhà hàng", 1);

    await ctx.db.insert("events", { groupId, title: "Tiệc Giáng sinh nhà Bà ngoại", startsAt: now + 4 * DAY, location: "Nhà Bà ngoại", createdAt: now - DAY });

    const feed: Array<[string, string, number]> = [
      ["🎁", "Linh added “Khăn len đỏ” to Mẹ's wishlist", 3],
      ["💸", "Linh paid 1.200.000 ₫ for Cây thông Noel", 4],
      ["🤫", "A gift was claimed", 2],
      ["📉", "Khăn len đỏ for Mẹ dropped to 459.000 ₫ (was 520.000 ₫) (simulated price drop)", 1],
      ["📅", "Tiệc Giáng sinh nhà Bà ngoại added", 1],
    ];
    for (const [icon, text, daysAgo] of feed) await ctx.db.insert("activity", { groupId, icon, text, createdAt: now - daysAgo * DAY });
    return { shareToken: DEMO_TOKEN, created: true };
  },
});
